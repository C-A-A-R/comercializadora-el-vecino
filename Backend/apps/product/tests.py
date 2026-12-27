from django.test import TestCase
from django.contrib.admin.sites import AdminSite
from apps.product.models import Product, ProductAngleImage, ProductColorImage, ProductReview, ProductViewLog
from apps.product.admin import ProductAngleImageInline, ProductColorImageInline
from apps.product.api.serializers import ProductSerializer
from apps.product.services.sentiment import classify_comment
from apps.product.services.scoring import recalculate_product_metrics
from rest_framework.test import APIClient
from django.db.models import F
import concurrent.futures


class ProductInlineSoftDeleteTest(TestCase):
    def setUp(self):
        self.product = Product.objects.create(
            product_name="Producto Test",
            price=100.00
        )
        self.angle1 = ProductAngleImage.objects.create(product=self.product, angle="Izquierdo")
        self.angle2 = ProductAngleImage.objects.create(product=self.product, angle="Frente")
        self.color1 = ProductColorImage.objects.create(product=self.product, color_name="Rojo", color_hex="#FF0000")

    def test_inline_get_queryset_excludes_soft_deleted(self):
        """Verifica que el inline de Django Admin excluya los ángulos borrados lógicamente."""
        from django.test import RequestFactory
        from django.contrib.auth.models import User

        factory = RequestFactory()
        request = factory.get('/admin/')
        request.user = User(is_superuser=True, is_staff=True)

        admin_site = AdminSite()
        inline = ProductAngleImageInline(ProductAngleImage, admin_site)

        # 1. Eliminar lógicamente angle2
        self.angle2.delete()
        self.assertTrue(ProductAngleImage.all_objects.get(id=self.angle2.id).is_deleted)

        # 2. Consultar el queryset del Inline
        queryset = inline.get_queryset(request)
        angles_in_queryset = list(queryset.filter(product=self.product))

        # 3. Solo debe estar angle1
        self.assertEqual(len(angles_in_queryset), 1)
        self.assertEqual(angles_in_queryset[0].id, self.angle1.id)

    def test_serializer_excludes_soft_deleted_angles_and_colors(self):
        """Verifica que el serializador de la API excluya ángulos y colores borrados lógicamente."""
        self.angle2.delete()
        self.color1.delete()

        serializer = ProductSerializer(self.product)
        data = serializer.data

        angle_ids = [a['id'] for a in data['angle_images']]
        color_ids = [c['id'] for c in data['color_images']]

        self.assertIn(self.angle1.id, angle_ids)
        self.assertNotIn(self.angle2.id, angle_ids)
        self.assertNotIn(self.color1.id, color_ids)


# ══════════════════════════════════════════════════════════════════════════════
# Tests de Analíticas
# ══════════════════════════════════════════════════════════════════════════════


class SentimentClassificationTest(TestCase):
    """Verifica que el clasificador léxico de sentimiento funcione correctamente en español."""

    def test_positive_comment(self):
        """Frases claramente positivas deben clasificarse como 'positive'."""
        result = classify_comment("Excelente producto, muy buena calidad")
        self.assertEqual(result['label'], 'positive')
        self.assertGreater(result['score'], 0.5)

    def test_negative_comment(self):
        """Frases claramente negativas deben clasificarse como 'negative'."""
        result = classify_comment("Pésimo producto, llegó roto y defectuoso")
        self.assertEqual(result['label'], 'negative')
        self.assertGreater(result['score'], 0.5)

    def test_neutral_comment(self):
        """Frases sin carga sentimental evidente deben ser 'neutral'."""
        result = classify_comment("El paquete llegó el martes por la tarde")
        self.assertEqual(result['label'], 'neutral')

    def test_negation_handling(self):
        """La negación debe invertir la polaridad."""
        result = classify_comment("No es bueno este producto")
        self.assertIn(result['label'], ['negative', 'neutral'])

    def test_intensifier_handling(self):
        """Los intensificadores deben aumentar la confianza."""
        result_base = classify_comment("Bueno")
        result_intensified = classify_comment("Muy bueno")
        # El intensificador debería dar un score igual o mayor
        self.assertGreaterEqual(result_intensified['score'], result_base['score'])

    def test_empty_comment(self):
        """Comentarios vacíos deben devolver neutral."""
        result = classify_comment("")
        self.assertEqual(result['label'], 'neutral')
        result2 = classify_comment("   ")
        self.assertEqual(result2['label'], 'neutral')

    def test_mixed_sentiment(self):
        """Comentarios con sentimiento mixto deben clasificarse razonablemente."""
        result = classify_comment("Buen producto pero es muy caro")
        self.assertIn(result['label'], ['positive', 'neutral', 'negative'])
        # Solo verificamos que retorne un resultado válido
        self.assertIn(result['label'], ['positive', 'neutral', 'negative'])
        self.assertGreaterEqual(result['score'], 0.0)
        self.assertLessEqual(result['score'], 1.0)

    def test_multiple_positive_words(self):
        """Múltiples palabras positivas deben resultar en clasificación positiva con alta confianza."""
        result = classify_comment("Excelente calidad, perfecto, increíble, maravilloso producto recomendado")
        self.assertEqual(result['label'], 'positive')
        self.assertGreater(result['score'], 0.7)

    def test_multiple_negative_words(self):
        """Múltiples palabras negativas deben resultar en clasificación negativa con alta confianza."""
        result = classify_comment("Horrible, terrible, pésimo, defectuoso, basura total")
        self.assertEqual(result['label'], 'negative')
        self.assertGreater(result['score'], 0.7)


class ReviewFilteringTest(TestCase):
    """Verifica que el endpoint GET /api/products/<id>/reviews/ filtre solo reseñas positivas."""

    def setUp(self):
        self.client = APIClient()
        self.product = Product.objects.create(
            product_name="Producto Filtro Test",
            price=50.00
        )

    def test_all_non_deleted_reviews_returned(self):
        """Las reseñas no eliminadas deben aparecer públicamente, sin filtrar por sentimiento."""
        # Crear reseñas directamente
        ProductReview.objects.create(
            product=self.product,
            comment="Excelente producto",
            sentiment_label='positive',
            sentiment_confidence=0.85
        )
        ProductReview.objects.create(
            product=self.product,
            comment="Terrible producto",
            sentiment_label='negative',
            sentiment_confidence=0.90
        )
        ProductReview.objects.create(
            product=self.product,
            comment="Normal, nada especial",
            sentiment_label='neutral',
            sentiment_confidence=0.60
        )

        response = self.client.get(f'/api/products/{self.product.id}/reviews/')
        self.assertEqual(response.status_code, 200)

        # Puede estar paginado o no
        data = response.data
        if isinstance(data, dict) and 'results' in data:
            reviews = data['results']
        else:
            reviews = data

        # Solo debe haber 1 reseña positiva
        self.assertEqual(len(reviews), 3)
        sentiments = {review['sentiment_label'] for review in reviews}
        self.assertEqual(sentiments, {'positive', 'neutral', 'negative'})

    def test_soft_deleted_reviews_excluded(self):
        """Las reseñas borradas lógicamente no deben aparecer."""
        review = ProductReview.objects.create(
            product=self.product,
            comment="Buen producto",
            sentiment_label='positive',
            sentiment_confidence=0.80
        )
        review.delete()  # Borrado lógico

        response = self.client.get(f'/api/products/{self.product.id}/reviews/')
        self.assertEqual(response.status_code, 200)

        data = response.data
        if isinstance(data, dict) and 'results' in data:
            reviews = data['results']
        else:
            reviews = data

        self.assertEqual(len(reviews), 0)

    def test_nonsense_reviews_are_hidden(self):
        for comment in ('1234567890', 'jjjjjjjjjj', '!!!!!!!!!'):
            response = self.client.post(
                f'/api/products/{self.product.id}/reviews/',
                {'comment': comment, 'customer_name': 'Prueba'},
                format='json'
            )
            self.assertEqual(response.status_code, 201)
            self.assertFalse(response.data['is_visible'])

        public_response = self.client.get(f'/api/products/{self.product.id}/reviews/')
        public_data = public_response.data
        if isinstance(public_data, dict) and 'results' in public_data:
            public_reviews = public_data['results']
        else:
            public_reviews = public_data
        self.assertEqual(public_reviews, [])

    def test_create_review_via_api(self):
        """POST /api/products/<id>/reviews/ debe crear reseña con sentimiento clasificado."""
        response = self.client.post(
            f'/api/products/{self.product.id}/reviews/',
            {'comment': 'Excelente producto, muy recomendado'},
            format='json'
        )
        self.assertEqual(response.status_code, 201)
        self.assertIn('sentiment_label', response.data)
        self.assertIn('sentiment_confidence', response.data)
        self.assertEqual(response.data['sentiment_label'], 'positive')


class ViewCountAtomicTest(TestCase):
    """Verifica que el incremento de vistas sea atómico y consistente."""

    def setUp(self):
        self.client = APIClient()
        self.product = Product.objects.create(
            product_name="Producto Vistas Test",
            price=75.00
        )

    def test_single_view_increment(self):
        """Una llamada a POST /view/ debe incrementar total_views en 1."""
        self.assertEqual(self.product.total_views, 0)

        response = self.client.post(f'/api/products/{self.product.id}/view/')
        self.assertEqual(response.status_code, 200)

        self.product.refresh_from_db()
        self.assertEqual(self.product.total_views, 1)
        self.assertEqual(response.data['total_views'], 1)

    def test_multiple_view_increments(self):
        """Múltiples llamadas secuenciales deben incrementar total_views correctamente."""
        for i in range(5):
            response = self.client.post(f'/api/products/{self.product.id}/view/')
            self.assertEqual(response.status_code, 200)

        self.product.refresh_from_db()
        self.assertEqual(self.product.total_views, 5)

    def test_view_creates_log_entry(self):
        """Cada vista debe crear un ProductViewLog."""
        self.client.post(f'/api/products/{self.product.id}/view/')
        self.client.post(f'/api/products/{self.product.id}/view/')

        logs = ProductViewLog.objects.filter(product=self.product, is_deleted=False)
        self.assertEqual(logs.count(), 2)

    def test_concurrent_view_increments(self):
        """Llamadas concurrentes deben incrementar total_views correctamente gracias a F()."""
        from django.db import connection

        if connection.vendor == 'sqlite':
            for _ in range(10):
                resp = self.client.post(f'/api/products/{self.product.id}/view/')
                self.assertEqual(resp.status_code, 200)
            self.product.refresh_from_db()
            self.assertEqual(self.product.total_views, 10)
            return

        num_concurrent = 10

        def post_view():
            client = APIClient()
            return client.post(f'/api/products/{self.product.id}/view/')

        with concurrent.futures.ThreadPoolExecutor(max_workers=num_concurrent) as executor:
            futures = [executor.submit(post_view) for _ in range(num_concurrent)]
            results = [f.result() for f in concurrent.futures.as_completed(futures)]

        for result in results:
            self.assertEqual(result.status_code, 200)

        self.product.refresh_from_db()
        self.assertEqual(self.product.total_views, num_concurrent)


class RankingCalculationTest(TestCase):
    """Verifica que el cálculo de ranking pondere correctamente vistas y sentimiento."""

    def setUp(self):
        self.product_a = Product.objects.create(
            product_name="Producto Popular",
            price=100.00,
            total_views=100
        )
        self.product_b = Product.objects.create(
            product_name="Producto Impopular",
            price=100.00,
            total_views=2
        )

    def test_more_views_and_better_sentiment_higher_ranking(self):
        """Un producto con más vistas y mejores reseñas debe tener ranking superior."""
        # Producto A: muchas vistas + reseñas positivas
        for _ in range(5):
            ProductReview.objects.create(
                product=self.product_a,
                comment="Excelente",
                sentiment_label='positive',
                sentiment_confidence=0.9
            )

        # Producto B: pocas vistas + reseñas negativas
        for _ in range(5):
            ProductReview.objects.create(
                product=self.product_b,
                comment="Terrible",
                sentiment_label='negative',
                sentiment_confidence=0.9
            )

        recalculate_product_metrics(self.product_a.id)
        recalculate_product_metrics(self.product_b.id)

        self.product_a.refresh_from_db()
        self.product_b.refresh_from_db()

        self.assertGreater(self.product_a.ranking_score, self.product_b.ranking_score)

    def test_sentiment_score_range(self):
        """El sentiment_score debe estar en el rango [0, 1]."""
        ProductReview.objects.create(
            product=self.product_a,
            comment="Bueno",
            sentiment_label='positive',
            sentiment_confidence=0.8
        )
        recalculate_product_metrics(self.product_a.id)
        self.product_a.refresh_from_db()

        self.assertGreaterEqual(self.product_a.sentiment_score, 0.0)
        self.assertLessEqual(self.product_a.sentiment_score, 1.0)

    def test_ranking_score_range(self):
        """El ranking_score debe estar en el rango [0, 1]."""
        recalculate_product_metrics(self.product_a.id)
        self.product_a.refresh_from_db()

        self.assertGreaterEqual(self.product_a.ranking_score, 0.0)
        self.assertLessEqual(self.product_a.ranking_score, 1.0)

    def test_no_reviews_neutral_sentiment(self):
        """Sin reseñas, el sentiment_score debe ser 0.5 (neutral)."""
        recalculate_product_metrics(self.product_a.id)
        self.product_a.refresh_from_db()

        self.assertAlmostEqual(self.product_a.sentiment_score, 0.5, places=2)

    def test_product_ordering_by_ranking(self):
        """GET /api/products/?ordering=-ranking_score debe ordenar correctamente."""
        # Configurar rankings diferentes
        self.product_a.ranking_score = 0.9
        self.product_a.save(update_fields=['ranking_score'])
        self.product_b.ranking_score = 0.3
        self.product_b.save(update_fields=['ranking_score'])

        client = APIClient()
        response = client.get('/api/products/?ordering=-ranking_score')
        self.assertEqual(response.status_code, 200)

        data = response.data
        if isinstance(data, dict) and 'results' in data:
            products = data['results']
        else:
            products = data

        # El primer producto debe tener ranking mayor
        if len(products) >= 2:
            self.assertGreaterEqual(products[0]['ranking_score'], products[1]['ranking_score'])


class ProductAndPromotionReportExportTest(TestCase):
    """Prueba exportaciones Excel administrativas de productos y promociones."""

    def setUp(self):
        from apps.user.models import User
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="report-admin",
            email="report-admin@example.com",
            password="ReportPassword123!",
        )
        self.client.force_authenticate(self.admin)

    def test_product_excel_report_contains_full_taxonomy(self):
        from apps.product.models import Category, SubCategory, Product

        category = Category.objects.create(category_name="Electrodomésticos")
        subcategory = SubCategory.objects.create(
            category=category,
            sub_category_name="Cocina",
        )
        product = Product.objects.create(
            product_name="Licua Premium",
            brand="El Vecino",
            price=250.00,
        )
        product.sub_categories.add(subcategory)

        response = self.client.get(
            "/api/reports/productos/",
            {"tipo": "excel"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ))
        self.assertIn(".xlsx", response["Content-Disposition"])
        self.assertTrue(response.content.startswith(b"PK"))

    def test_category_subcategory_excel_report_is_admin_only(self):
        response = self.client.get(
            "/api/reports/categorias-subcategorias/",
            {"tipo": "excel"},
        )
        self.assertEqual(response.status_code, 200)

        self.client.force_authenticate(None)
        anonymous = self.client.get(
            "/api/reports/categorias-subcategorias/",
            {"tipo": "excel"},
        )
        self.assertIn(anonymous.status_code, (401, 403))

    def test_promotion_excel_report(self):
        from django.utils import timezone
        from apps.promotions.models import DiscountedPromotions
        from datetime import timedelta

        DiscountedPromotions.objects.create(
            name="Promoción prueba",
            description="Prueba de reporte",
            discounted_type=DiscountedPromotions.PERCENTAGE,
            discounted_value=10,
            start_date=timezone.now(),
            end_date=timezone.now() + timedelta(days=5),
        )

        response = self.client.get(
            "/api/promotions/reports/promociones/",
            {"tipo": "excel"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b"PK"))


class CatalogPDFExportTest(TestCase):
    """Pruebas automatizadas para el endpoint de exportación de catálogo en PDF."""

    def setUp(self):
        self.client = APIClient()

    def test_export_pdf_status_and_headers(self):
        """Verifica que el endpoint retorne HTTP 200, Content-Type application/pdf y Content-Disposition."""
        Product.objects.create(
            product_name="Producto PDF 1",
            price=120.00,
            ranking_score=0.85
        )

        response = self.client.get('/api/catalog/export-pdf/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/pdf')
        self.assertIn('attachment', response['Content-Disposition'])
        self.assertIn('catalogo_el_vecino.pdf', response['Content-Disposition'])

    def test_export_pdf_starts_with_magic_bytes(self):
        """Verifica que el binario resultante sea un PDF válido comenzando con %PDF."""
        Product.objects.create(
            product_name="Producto Magico",
            price=50.00
        )

        response = self.client.get('/api/catalog/export-pdf/')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b'%PDF'))

    def test_export_pdf_page_count_structure(self):
        """
        Verifica portada, índice predeterminado y agrupación de productos sin categoría.
        Con 6 productos (3 por página): 1 + 1 + 2 = 4 páginas.
        """
        from pypdf import PdfReader
        import io

        for i in range(6):
            Product.objects.create(
                product_name=f"Producto Cuadrícula {i+1}",
                price=10.0 * (i + 1),
                ranking_score=0.1 * (i + 1)
            )

        response = self.client.get('/api/catalog/export-pdf/')
        self.assertEqual(response.status_code, 200)

        reader = PdfReader(io.BytesIO(response.content))
        # 1 portada + 1 índice + 2 páginas de productos (3 por página) = 4
        self.assertEqual(len(reader.pages), 4)

    def test_export_pdf_uses_master_cover_without_overlay_text(self):
        """La portada es la página 2 del maestro y conserva su diseño original."""
        import io
        from pypdf import PdfReader
        from apps.product.services.catalog_pdf import DEFAULT_MASTER_PATH

        self.assertTrue(DEFAULT_MASTER_PATH.is_file())
        response = self.client.get('/api/catalog/export-pdf/?include_index=false')
        self.assertEqual(response.status_code, 200)

        reader = PdfReader(io.BytesIO(response.content))
        cover = reader.pages[0]
        cover_text = cover.extract_text() or ''
        self.assertIn("PRODUCTOS", cover_text)
        self.assertNotIn("CATÁLOGO DE PRODUCTOS", cover_text)
        self.assertGreater(len(cover.images), 0)

    def test_export_pdf_with_filters(self):
        """Verifica que los filtros de URL (min_price, min_score, etc.) reduzcan los productos exportados."""
        from pypdf import PdfReader
        import io

        # 5 productos económicos
        for i in range(5):
            Product.objects.create(
                product_name=f"Barato {i}",
                price=20.00,
                ranking_score=0.2
            )
        # 1 producto premium
        Product.objects.create(
            product_name="Premium 1",
            price=500.00,
            ranking_score=0.95
        )

        # Un producto sin categoría produce portada, índice y una página de productos.
        response = self.client.get('/api/catalog/export-pdf/?min_price=100')
        self.assertEqual(response.status_code, 200)

        reader = PdfReader(io.BytesIO(response.content))
        self.assertEqual(len(reader.pages), 3)

    def test_export_pdf_empty_catalog(self):
        """Un catálogo vacío conserva la portada y la página de índice predeterminada."""
        from pypdf import PdfReader
        import io

        response = self.client.get('/api/catalog/export-pdf/')
        self.assertEqual(response.status_code, 200)

        reader = PdfReader(io.BytesIO(response.content))
        self.assertEqual(len(reader.pages), 2)

    def test_export_pdf_category_sections_and_options(self):
        """Incluye índice/abridor por defecto y permite exportar productos/precios específicos."""
        import io
        from pypdf import PdfReader
        from apps.product.models import Category, SubCategory, ProductFeature

        category = Category.objects.create(category_name="Refrigeración")
        sub_category = SubCategory.objects.create(
            category=category,
            sub_category_name="Neveras"
        )
        selected_product = Product.objects.create(
            product_name="Nevera elegida",
            price=123.45
        )
        selected_product.sub_categories.add(sub_category)
        ProductFeature.objects.create(
            product=selected_product,
            feature_name="Capacidad",
            feature_value="300 litros"
        )
        excluded_product = Product.objects.create(
            product_name="Producto no seleccionado",
            price=99.00
        )
        excluded_product.sub_categories.add(sub_category)
        other_category = Category.objects.create(category_name="Cocina")
        other_sub_category = SubCategory.objects.create(
            category=other_category,
            sub_category_name="Freidoras"
        )
        other_product = Product.objects.create(
            product_name="Producto de cocina",
            price=75.00
        )
        other_product.sub_categories.add(other_sub_category)

        response = self.client.get(
            f'/api/catalog/export-pdf/?category_ids={category.id}'
            f'&product_ids={selected_product.id}'
        )
        self.assertEqual(response.status_code, 200)
        reader = PdfReader(io.BytesIO(response.content))
        self.assertEqual(len(reader.pages), 4)  # portada + índice + abridor + productos
        text = "\n".join(page.extract_text() or "" for page in reader.pages)
        self.assertIn("Refrigeración", text)
        self.assertIn("Nevera elegida", text)
        self.assertIn("300 litros", text)
        self.assertNotIn("123.45", text)
        self.assertNotIn("Producto no seleccionado", text)
        index_text = reader.pages[1].extract_text() or ""
        header_text = reader.pages[2].extract_text() or ""
        products_text = reader.pages[3].extract_text() or ""
        self.assertIn("Guía de Productos", index_text)
        self.assertIn("Refrigeración", index_text)
        self.assertIn("Pag. 3", index_text)
        self.assertIn("....", index_text)
        self.assertNotIn("Nevera elegida", index_text)
        self.assertIn("Refrigeración", header_text)
        self.assertNotIn("Nevera elegida", header_text)
        self.assertGreater(len(reader.pages[2].images), 0)
        self.assertIn("Nevera elegida", products_text)
        self.assertNotIn("ÍNDICE DE CATEGORÍAS", products_text)
        self.assertNotIn("Refrigeración", products_text)
        self.assertGreater(len(reader.pages[3].images), 0)

        response_excluding_category = self.client.get(
            f'/api/catalog/export-pdf/?exclude_category_ids={category.id}'
        )
        text_excluding_category = "\n".join(
            page.extract_text() or "" for page in PdfReader(io.BytesIO(response_excluding_category.content)).pages
        )
        self.assertIn("Producto de cocina", text_excluding_category)
        self.assertNotIn("Nevera elegida", text_excluding_category)

        response_with_prices = self.client.get(
            f'/api/catalog/export-pdf/?product_ids={selected_product.id}'
            '&include_prices=true&include_index=false&include_category_headers=false'
        )
        reader_with_prices = PdfReader(io.BytesIO(response_with_prices.content))
        self.assertEqual(len(reader_with_prices.pages), 2)
        text_with_prices = "\n".join(page.extract_text() or "" for page in reader_with_prices.pages)
        self.assertIn("123.45", text_with_prices)
        self.assertNotIn("ÍNDICE DE CATEGORÍAS", text_with_prices)
        self.assertNotIn("Refrigeración", text_with_prices)

    def test_export_pdf_rejects_invalid_catalog_options(self):
        response = self.client.get('/api/catalog/export-pdf/?include_prices=maybe')
        self.assertEqual(response.status_code, 400)

    def test_export_pdf_subcategory_headers_use_category_template(self):
        """La opción crea encabezados por subcategoría sobre el fondo de su categoría."""
        import io
        from pypdf import PdfReader
        from apps.product.models import Category, SubCategory

        category = Category.objects.create(category_name="Electrodomésticos")
        neveras = SubCategory.objects.create(
            category=category,
            sub_category_name="Neveras"
        )
        licuadoras = SubCategory.objects.create(
            category=category,
            sub_category_name="Licuadoras"
        )
        nevera = Product.objects.create(product_name="Nevera Inteligente", price=100)
        nevera.sub_categories.add(neveras)
        licuadora = Product.objects.create(product_name="Licuadora Digital", price=50)
        licuadora.sub_categories.add(licuadoras)

        response = self.client.get(
            '/api/catalog/export-pdf/?include_subcategory_headers=true'
            f'&category_ids={category.id}'
        )
        self.assertEqual(response.status_code, 200)
        reader = PdfReader(io.BytesIO(response.content))
        self.assertGreaterEqual(len(reader.pages), 6)

        page_text = [page.extract_text() or "" for page in reader.pages]
        combined_text = "\n".join(page_text)
        self.assertIn("Neveras", combined_text)
        self.assertIn("Licuadoras", combined_text)
        self.assertIn("Nevera Inteligente", combined_text)
        self.assertIn("Licuadora Digital", combined_text)

        subcategory_header_pages = [
            index for index, text in enumerate(page_text)
            if "Neveras" in text or "Licuadoras" in text
        ]
        self.assertGreaterEqual(len(subcategory_header_pages), 2)

    def test_export_pdf_cycles_header_templates_for_more_than_six_categories(self):
        """Más de 6 categorías deben rotar entre las plantillas de abridor sin IndexError."""
        import io
        from pypdf import PdfReader
        from apps.product.models import Category, SubCategory

        for idx in range(8):
            category = Category.objects.create(category_name=f"Categoría {idx + 1}")
            sub_category = SubCategory.objects.create(
                category=category,
                sub_category_name=f"SubCategoría {idx + 1}"
            )
            product = Product.objects.create(
                product_name=f"Producto {idx + 1}",
                price=100 + idx
            )
            product.sub_categories.add(sub_category)

        response = self.client.get('/api/catalog/export-pdf/')
        self.assertEqual(response.status_code, 200)
        reader = PdfReader(io.BytesIO(response.content))
        # 1 portada + 1 índice + 8 abridores de categoría + 8 páginas de productos = 18
        self.assertEqual(len(reader.pages), 18)

        response_subs = self.client.get('/api/catalog/export-pdf/?include_subcategory_headers=true')
        self.assertEqual(response_subs.status_code, 200)
        reader_subs = PdfReader(io.BytesIO(response_subs.content))
        # 1 portada + 1 índice + 8 abridores categoría + 8 abridores subcategoría + 8 productos = 26
        self.assertEqual(len(reader_subs.pages), 26)

    def test_export_pdf_with_image_rendering(self):
        """Verifica que productos con imágenes no provoquen errores durante el renderizado ReportLab."""
        import io
        from PIL import Image
        from django.core.files.uploadedfile import SimpleUploadedFile

        img_buffer = io.BytesIO()
        img = Image.new('RGB', (200, 200), color='blue')
        img.save(img_buffer, format='JPEG')
        img_buffer.seek(0)
        uploaded = SimpleUploadedFile("test_img.jpg", img_buffer.getvalue(), content_type="image/jpeg")

        Product.objects.create(
            product_name="Producto Con Imagen",
            price=99.99,
            ranking_score=0.88,
            product_image=uploaded
        )

        response = self.client.get('/api/catalog/export-pdf/')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b'%PDF'))


class ImportConfigSeedCommandTest(TestCase):
    """Prueba unitaria para verificar la correcta importación de datos con import_config_seed."""

    def test_import_config_seed_creates_objects(self):
        from django.core.management import call_command
        from apps.product.models import Category, Product, ProductFeature
        from apps.promotions.models import PromotionCombo

        call_command('import_config_seed')

        # Verificar categorías creadas
        self.assertGreaterEqual(Category.objects.count(), 5)
        self.assertTrue(Category.objects.filter(category_name='Refrigeración').exists())
        self.assertTrue(Category.objects.filter(category_name='Smart TVs & Audio').exists())

        # Verificar productos creados
        self.assertGreaterEqual(Product.objects.count(), 2)
        samsung = Product.objects.get(product_name__icontains='Samsung SpaceMax')
        self.assertTrue(samsung.is_feature_product)
        self.assertEqual(samsung.price, 5299000)

        # Verificar especificaciones creadas
        features = ProductFeature.objects.filter(product=samsung)
        self.assertGreaterEqual(features.count(), 4)

        # Verificar combo promocional creado
        self.assertTrue(PromotionCombo.objects.filter(name__icontains='Combo Dúo Cocina Chef').exists())


class DashboardSummaryAPITest(TestCase):
    """Pruebas unitarias para el endpoint de analíticas del Dashboard."""

    def setUp(self):
        self.client = APIClient()
        self.p1 = Product.objects.create(
            product_name="Producto Top",
            price=150.00,
            total_views=100,
            sentiment_score=0.95,
            ranking_score=0.92,
            is_feature_product=True
        )
        self.p2 = Product.objects.create(
            product_name="Producto Con Reclamos",
            price=80.00,
            total_views=40,
            sentiment_score=0.30,
            ranking_score=0.35,
            is_feature_product=False
        )
        # Reseña positiva para p1
        ProductReview.objects.create(
            product=self.p1,
            comment="Excelente producto",
            sentiment_label="positive",
            sentiment_confidence=0.9
        )
        # Reseña negativa para p2 (Alerta de reclamo)
        ProductReview.objects.create(
            product=self.p2,
            comment="Llegó dañado y no funciona",
            sentiment_label="negative",
            sentiment_confidence=0.85
        )
        # Registros de vistas
        ProductViewLog.objects.create(product=self.p1, ip_address="192.168.1.1")
        ProductViewLog.objects.create(product=self.p2, ip_address="192.168.1.2")

    def test_dashboard_summary_endpoint(self):
        response = self.client.get('/api/dashboard/summary/')
        self.assertEqual(response.status_code, 200)
        data = response.json()

        # Validar métricas globales
        self.assertEqual(data['total_productos'], 2)
        self.assertEqual(data['total_views_catalog'], 140)
        self.assertIn('satisfaction_index', data)
        self.assertEqual(data['satisfaction_index']['total_reviews'], 2)
        self.assertEqual(data['satisfaction_index']['positive_reviews'], 1)
        self.assertEqual(data['satisfaction_index']['negative_reviews'], 1)

        # Validar producto más amado
        self.assertIsNotNone(data['most_loved_product'])
        self.assertEqual(data['most_loved_product']['id'], self.p1.id)
        self.assertEqual(data['most_loved_product']['name'], "Producto Top")

        # Validar top 5 y alertas
        self.assertGreaterEqual(len(data['top_5_featured']), 1)
        self.assertEqual(data['top_5_featured'][0]['id'], self.p1.id)

        self.assertGreaterEqual(len(data['complaint_alerts']), 1)
        self.assertEqual(data['complaint_alerts'][0]['id'], self.p2.id)
        self.assertEqual(data['complaint_alerts'][0]['negative_reviews_count'], 1)

    def test_product_serializer_includes_review_analytics(self):
        response = self.client.get('/api/products/')
        self.assertEqual(response.status_code, 200)
        results = response.json().get('results', [])
        self.assertEqual(len(results), 2)

        prod_top = next(p for p in results if p['id'] == self.p1.id)
        prod_neg = next(p for p in results if p['id'] == self.p2.id)

        # p1 es top y no tiene quejas
        self.assertTrue(prod_top['is_top_ranked'])
        self.assertFalse(prod_top['has_complaints'])
        self.assertEqual(prod_top['total_views'], 100)

        # p2 tiene reclamos
        self.assertTrue(prod_neg['has_complaints'])
        self.assertEqual(prod_neg['negative_reviews_count'], 1)


class SubCategoryAPITest(TestCase):
    """Pruebas CRUD, filtrado, borrado lógico, restauración y rutas para SubCategory."""

    def setUp(self):
        from apps.product.models import Category, SubCategory
        from apps.user.models import User

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='subcategory-admin',
            email='subcategory-admin@example.com',
            password='test-password',
        )
        self.client.force_authenticate(self.admin)
        self.cat_fridge = Category.objects.create(category_name="Refrigeración")
        self.cat_tv = Category.objects.create(category_name="Televisores")
        self.subcat = SubCategory.objects.create(
            sub_category_name="Side by Side",
            description="Neveras de doble puerta",
            category=self.cat_fridge,
        )

    def test_list_and_filter_subcategories(self):
        from apps.product.models import SubCategory

        sub_tv = SubCategory.objects.create(
            sub_category_name="OLED 4K",
            description="Pantallas OLED",
            category=self.cat_tv,
        )

        res = self.client.get('/api/subcategories/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['total_items'], 2)
        self.assertEqual(len(data['results']), 2)

        # Filtro por ?category=
        res_filtered = self.client.get(f'/api/subcategories/?category={self.cat_fridge.id}')
        self.assertEqual(res_filtered.status_code, 200)
        self.assertEqual(res_filtered.json()['total_items'], 1)
        self.assertEqual(res_filtered.json()['results'][0]['sub_category_name'], 'Side by Side')
        self.assertEqual(res_filtered.json()['results'][0]['categories_detail'][0]['id'], self.cat_fridge.id)

        # Ruta alias /api/sub-categories/ y búsqueda ?search=
        res_alias = self.client.get('/api/sub-categories/?search=OLED')
        self.assertEqual(res_alias.status_code, 200)
        self.assertEqual(res_alias.json()['total_items'], 1)
        self.assertEqual(res_alias.json()['results'][0]['sub_category_name'], 'OLED 4K')

    def test_create_update_soft_delete_and_restore_subcategory(self):
        from apps.product.models import SubCategory

        # Crear
        create_res = self.client.post(
            '/api/subcategories/',
            {
                'sub_category_name': 'Inverter',
                'description': 'Equipos de bajo consumo',
                'categories': [self.cat_fridge.id],
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, 201)
        created_id = create_res.json()['id']
        self.assertEqual(create_res.json()['categories'], [self.cat_fridge.id])

        # Actualizar
        patch_res = self.client.patch(
            f'/api/subcategories/{created_id}/',
            {'categories': [self.cat_fridge.id, self.cat_tv.id]},
            format='json',
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(set(patch_res.json()['categories']), {self.cat_fridge.id, self.cat_tv.id})

        # Borrado lógico
        del_res = self.client.delete(f'/api/subcategories/{created_id}/')
        self.assertEqual(del_res.status_code, 204)
        self.assertFalse(SubCategory.objects.filter(pk=created_id).exists())
        self.assertTrue(SubCategory.all_objects.get(pk=created_id).is_deleted)

        # Recreación restaura el registro y actualiza categorías M2M
        restore_res = self.client.post(
            '/api/subcategories/',
            {
                'sub_category_name': 'Inverter',
                'description': 'Restaurada con nueva categoría',
                'categories': [self.cat_tv.id],
            },
            format='json',
        )
        self.assertEqual(restore_res.status_code, 201)
        self.assertEqual(restore_res.json()['id'], created_id)
        self.assertEqual(restore_res.json()['categories'], [self.cat_tv.id])
        self.assertEqual(restore_res.json()['description'], 'Restaurada con nueva categoría')

    def test_swagger_schema_includes_subcategories(self):
        from django.urls import include, path
        from drf_yasg import openapi
        from drf_yasg.generators import OpenAPISchemaGenerator

        product_urlconf = [path('api/', include('apps.product.api.routers'))]
        generator = OpenAPISchemaGenerator(
            info=openapi.Info(title='Product Test API', default_version='v1'),
            patterns=product_urlconf,
        )
        schema = generator.get_schema(public=True)
        paths = list(schema.paths.keys())
        self.assertIn('/subcategories/', paths)
        self.assertIn('/sub-categories/', paths)


class ProductMissingEndpointsAndSearchTest(TestCase):
    """Pruebas para la corrección de búsqueda en ProductViewSet y endpoints faltantes."""

    def setUp(self):
        from apps.product.models import Category, SubCategory
        from apps.user.models import User

        self.client = APIClient()
        self.admin = User.objects.create_user(
            username='product-admin',
            email='product-admin@example.com',
            password='test-password',
        )
        self.client.force_authenticate(self.admin)
        self.category = Category.objects.create(category_name='Cocina', description='Electrodomésticos')
        self.subcategory = SubCategory.objects.create(
            sub_category_name='Freidoras',
            description='Sin aceite',
            category=self.category,
        )
        self.product = Product.objects.create(
            product_name='Fritura de Aire Black+Decker HF4004B 4.5L',
            brand='Black+Decker',
            capacity='4.5L',
            weight_type='kg',
            price=140.00,
        )
        self.product.categories.add(self.category)
        self.product.sub_categories.add(self.subcategory)

    def _make_test_image(self, filename='sample.png'):
        import io
        from PIL import Image
        from django.core.files.uploadedfile import SimpleUploadedFile

        buffer = io.BytesIO()
        Image.new('RGB', (4, 4), color=(255, 0, 0)).save(buffer, format='PNG')
        return SimpleUploadedFile(filename, buffer.getvalue(), content_type='image/png')

    def test_public_catalog_actions_and_admin_mutations(self):
        self.client.force_authenticate(None)

        list_response = self.client.get('/api/products/')
        self.assertEqual(list_response.status_code, 200)

        view_response = self.client.post(f'/api/products/{self.product.id}/view/')
        self.assertEqual(view_response.status_code, 200)

        comment_response = self.client.post(
            f'/api/products/{self.product.id}/reviews/',
            {'comment': 'Muy buen producto'},
            format='json',
        )
        self.assertEqual(comment_response.status_code, 201)

        standalone_review = self.client.post(
            '/api/product-reviews/',
            {'product': self.product.id, 'comment': 'Producto recomendado'},
            format='json',
        )
        self.assertEqual(standalone_review.status_code, 201)

        anonymous_mutation = self.client.post(
            '/api/categories/',
            {'category_name': 'Sin permiso'},
            format='json',
        )
        self.assertEqual(anonymous_mutation.status_code, 403)

        update_review = self.client.patch(
            f"/api/product-reviews/{standalone_review.json()['id']}/",
            {'comment': 'Comentario editado'},
            format='json',
        )
        self.assertEqual(update_review.status_code, 403)

    def test_product_search_regression_and_subcategory_filter(self):
        """GET /api/products/?search=... no debe fallar por el campo eliminado 'security'."""
        res = self.client.get('/api/products/?search=Fritura%20de%20Aire%20Black%2BDecker%20HF4004B%204.5L')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['total_items'], 1)
        self.assertEqual(data['results'][0]['id'], self.product.id)

        res_sub = self.client.get('/api/products/?search=Freidoras')
        self.assertEqual(res_sub.status_code, 200)
        self.assertEqual(res_sub.json()['total_items'], 1)

        res_filter = self.client.get(f'/api/products/?sub_categories={self.subcategory.id}')
        self.assertEqual(res_filter.status_code, 200)
        self.assertEqual(res_filter.json()['total_items'], 1)

    def test_product_features_crud_and_filter(self):
        from apps.product.models import ProductFeature

        other_product = Product.objects.create(product_name='Licuadora Test', price=60.00)
        ProductFeature.objects.create(product=other_product, feature_name='Vasos', feature_value='Vidrio')

        create_res = self.client.post(
            '/api/product-features/',
            {'product': self.product.id, 'feature_name': 'Capacidad', 'feature_value': '4.5 Litros'},
            format='json',
        )
        self.assertEqual(create_res.status_code, 201)
        feature_id = create_res.json()['id']
        self.assertEqual(create_res.json()['product'], self.product.id)

        list_res = self.client.get(f'/api/product-features/?product={self.product.id}')
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.json()['total_items'], 1)
        self.assertEqual(list_res.json()['results'][0]['feature_name'], 'Capacidad')

        patch_res = self.client.patch(
            f'/api/product-features/{feature_id}/',
            {'feature_value': '4.5L Digital'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()['feature_value'], '4.5L Digital')

        del_res = self.client.delete(f'/api/product-features/{feature_id}/')
        self.assertEqual(del_res.status_code, 204)
        self.assertEqual(self.client.get(f'/api/product-features/?product={self.product.id}').json()['total_items'], 0)
        self.assertTrue(ProductFeature.all_objects.get(pk=feature_id).is_deleted)

    def test_product_color_and_angle_images_crud(self):
        import tempfile
        from django.test import override_settings
        from apps.product.models import ProductColorImage, ProductAngleImage

        with tempfile.TemporaryDirectory() as tmpdir, override_settings(MEDIA_ROOT=tmpdir):
            color_res = self.client.post(
                '/api/product-color-images/',
                {
                    'product': self.product.id,
                    'color_image': self._make_test_image('black.png'),
                    'color_hex': '#000000',
                    'color_name': 'Negro Matte',
                },
                format='multipart',
            )
            self.assertEqual(color_res.status_code, 201)
            color_id = color_res.json()['id']

            color_list = self.client.get(f'/api/product-color-images/?product={self.product.id}')
            self.assertEqual(color_list.status_code, 200)
            self.assertEqual(color_list.json()['total_items'], 1)
            self.assertEqual(color_list.json()['results'][0]['color_name'], 'Negro Matte')

            color_del = self.client.delete(f'/api/product-color-images/{color_id}/')
            self.assertEqual(color_del.status_code, 204)
            self.assertTrue(ProductColorImage.all_objects.get(pk=color_id).is_deleted)

            angle_res = self.client.post(
                '/api/product-angle-images/',
                {
                    'product': self.product.id,
                    'image': self._make_test_image('front.png'),
                    'angle': 'Frontal',
                },
                format='multipart',
            )
            self.assertEqual(angle_res.status_code, 201)
            angle_id = angle_res.json()['id']

            angle_list = self.client.get(f'/api/product-angle-images/?product={self.product.id}')
            self.assertEqual(angle_list.status_code, 200)
            self.assertEqual(angle_list.json()['total_items'], 1)
            self.assertEqual(angle_list.json()['results'][0]['angle'], 'Frontal')

            angle_del = self.client.delete(f'/api/product-angle-images/{angle_id}/')
            self.assertEqual(angle_del.status_code, 204)
            self.assertTrue(ProductAngleImage.all_objects.get(pk=angle_id).is_deleted)

    def test_product_reviews_standalone_crud_and_sentiment(self):
        create_res = self.client.post(
            '/api/product-reviews/',
            {'product': self.product.id, 'comment': 'Excelente producto, muy recomendado'},
            format='json',
        )
        self.assertEqual(create_res.status_code, 201)
        review_id = create_res.json()['id']
        self.assertEqual(create_res.json()['sentiment_label'], 'positive')

        list_res = self.client.get(f'/api/product-reviews/?product={self.product.id}&sentiment_label=positive')
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.json()['total_items'], 1)

        patch_res = self.client.patch(
            f'/api/product-reviews/{review_id}/',
            {'comment': 'Terrible, pésimo y defectuoso'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.json()['sentiment_label'], 'negative')

        del_res = self.client.delete(f'/api/product-reviews/{review_id}/')
        self.assertEqual(del_res.status_code, 204)
        self.product.refresh_from_db()
        self.assertAlmostEqual(self.product.sentiment_score, 0.5, places=2)

    def test_product_view_logs_read_only_endpoint(self):
        self.client.post(f'/api/products/{self.product.id}/view/')
        self.client.post(f'/api/products/{self.product.id}/view/')

        list_res = self.client.get(f'/api/product-view-logs/?product={self.product.id}')
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.json()['total_items'], 2)

        post_res = self.client.post(
            '/api/product-view-logs/',
            {'product': self.product.id, 'ip_address': '127.0.0.1'},
            format='json',
        )
        self.assertEqual(post_res.status_code, 405)

    def test_swagger_schema_includes_all_product_model_routes(self):
        from django.urls import include, path
        from drf_yasg import openapi
        from drf_yasg.generators import OpenAPISchemaGenerator

        product_urlconf = [path('api/', include('apps.product.api.routers'))]
        generator = OpenAPISchemaGenerator(
            info=openapi.Info(title='Product Test API', default_version='v1'),
            patterns=product_urlconf,
        )
        schema = generator.get_schema(public=True)
        paths = list(schema.paths.keys())
        for expected_path in [
            '/categories/',
            '/subcategories/',
            '/sub-categories/',
            '/products/',
            '/product-features/',
            '/product-color-images/',
            '/product-angle-images/',
            '/product-reviews/',
            '/product-view-logs/',
        ]:
            self.assertIn(expected_path, paths)


class CatalogPaginationSearchAndMetadataTest(TestCase):
    """Verifica paginación de catálogo, búsqueda global en backend y endpoint filters-metadata."""

    def setUp(self):
        from apps.product.models import Category, SubCategory

        self.client = APIClient()
        self.cat_electro = Category.objects.create(category_name='Electrodomésticos')
        self.cat_audio = Category.objects.create(category_name='Audio')
        self.sub_freidoras = SubCategory.objects.create(
            sub_category_name='Freidoras',
            category=self.cat_electro,
        )
        self.sub_barras = SubCategory.objects.create(
            sub_category_name='Barras de Sonido',
            category=self.cat_audio,
        )

        for idx in range(14):
            prod = Product.objects.create(
                product_name=f'Equipo Catálogo {idx + 1}',
                brand='Hamilton Beach' if idx % 2 == 0 else 'LG',
                price=100 + idx,
            )
            prod.categories.add(self.cat_electro)
            prod.sub_categories.add(self.sub_freidoras)

        self.target_product = Product.objects.create(
            product_name='Barra de Sonido Samsung Q990C Única',
            brand='Samsung',
            price=2500,
        )
        self.target_product.categories.add(self.cat_audio)
        self.target_product.sub_categories.add(self.sub_barras)

    def test_pagination_across_all_products(self):
        page1 = self.client.get('/api/products/?page=1&page_size=12')
        self.assertEqual(page1.status_code, 200)
        d1 = page1.json()
        self.assertEqual(d1['total_items'], 15)
        self.assertEqual(d1['total_pages'], 2)
        self.assertEqual(d1['current_page'], 1)
        self.assertEqual(len(d1['results']), 12)
        self.assertIn('sub_categories', d1['results'][0])
        self.assertIn('sub_categories_detail', d1['results'][0])

        page2 = self.client.get('/api/products/?page=2&page_size=12')
        self.assertEqual(page2.status_code, 200)
        d2 = page2.json()
        self.assertEqual(d2['total_items'], 15)
        self.assertEqual(d2['current_page'], 2)
        self.assertEqual(len(d2['results']), 3)

    def test_search_and_name_filters_search_entire_database(self):
        search_res = self.client.get('/api/products/?search=Q990C')
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(search_res.json()['total_items'], 1)
        self.assertEqual(search_res.json()['results'][0]['id'], self.target_product.id)

        subcat_name_res = self.client.get('/api/products/?subcat=Barras%20de%20Sonido')
        self.assertEqual(subcat_name_res.status_code, 200)
        self.assertEqual(subcat_name_res.json()['total_items'], 1)
        self.assertEqual(subcat_name_res.json()['results'][0]['id'], self.target_product.id)

        cat_name_res = self.client.get('/api/products/?cat=Audio')
        self.assertEqual(cat_name_res.status_code, 200)
        self.assertEqual(cat_name_res.json()['total_items'], 1)

    def test_filters_metadata_returns_global_and_scoped_counts(self):
        res = self.client.get('/api/products/filters-metadata/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['total_products'], 15)
        self.assertEqual(data['filtered_products_count'], 15)
        cats_by_name = {c['category_name']: c['products_count'] for c in data['categories']}
        self.assertEqual(cats_by_name['Electrodomésticos'], 14)
        self.assertEqual(cats_by_name['Audio'], 1)
        brands_by_name = {b['name']: b['products_count'] for b in data['brands']}
        self.assertEqual(brands_by_name['Hamilton Beach'], 7)
        self.assertEqual(brands_by_name['LG'], 7)
        self.assertEqual(brands_by_name['Samsung'], 1)

        scoped = self.client.get(f'/api/products/filters-metadata/?category={self.cat_audio.id}')
        self.assertEqual(scoped.status_code, 200)
        sdata = scoped.json()
        self.assertEqual(sdata['total_products'], 15)
        self.assertEqual(sdata['filtered_products_count'], 1)
        self.assertEqual(len(sdata['subcategories']), 1)
        self.assertEqual(sdata['subcategories'][0]['sub_category_name'], 'Barras de Sonido')
        self.assertEqual(sdata['subcategories'][0]['products_count'], 1)
        self.assertEqual(sdata['brands'], [{'name': 'Samsung', 'value': 'Samsung', 'products_count': 1}])

