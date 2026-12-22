import io
import os
import shutil
import tempfile
from PIL import Image
from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.exceptions import ValidationError
from apps.product.models import Category, Product

TEMP_MEDIA_ROOT = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=TEMP_MEDIA_ROOT)
class ImageCompressionTest(TestCase):
    def tearDown(self):
        if os.path.exists(TEMP_MEDIA_ROOT):
            shutil.rmtree(TEMP_MEDIA_ROOT, ignore_errors=True)

    def create_dummy_image(self, width=2500, height=2500, format='JPEG'):
        buffer = io.BytesIO()
        image = Image.new('RGB', (width, height), color='red')
        image.save(buffer, format=format)
        buffer.seek(0)
        return buffer.getvalue()

    def test_single_compressed_file_saved(self):
        """Verifica que solo se guarde una versión comprimida y ligera de la imagen y no la original pesada."""
        raw_bytes = self.create_dummy_image()
        uploaded_file = SimpleUploadedFile("test_large_image.jpg", raw_bytes, content_type="image/jpeg")

        category = Category.objects.create(
            category_name="Categoría Test",
            category_image=uploaded_file
        )

        self.assertTrue(bool(category.category_image.name))

        saved_file_path = category.category_image.path
        self.assertTrue(os.path.exists(saved_file_path))

        # Verificar que solo exista 1 archivo en la carpeta de categorías
        category_dir = os.path.dirname(saved_file_path)
        files_in_dir = [f for f in os.listdir(category_dir) if os.path.isfile(os.path.join(category_dir, f))]
        self.assertEqual(len(files_in_dir), 1, f"Se esperaba 1 solo archivo pero hay {len(files_in_dir)}: {files_in_dir}")

        # Verificar que el peso guardado sea menor que el original
        saved_size = os.path.getsize(saved_file_path)
        original_size = len(raw_bytes)
        self.assertLess(saved_size, original_size)

        # Verificar que la imagen guardada sea de formato WEBP y dimensiones <= 1920x1920
        with Image.open(saved_file_path) as img:
            self.assertEqual(img.format, 'WEBP')
            self.assertLessEqual(img.width, 1920)
            self.assertLessEqual(img.height, 1920)

    def test_product_compressed_image_saved(self):
        """Verifica que para un Producto sólo se almacene y sirva la imagen comprimida."""
        raw_bytes = self.create_dummy_image()
        uploaded_file = SimpleUploadedFile("product_photo.jpg", raw_bytes, content_type="image/jpeg")

        product = Product.objects.create(
            product_name="Producto Test",
            price=100.00,
            product_image=uploaded_file
        )

        saved_file_path = product.product_image.path
        self.assertTrue(os.path.exists(saved_file_path))

        product_dir = os.path.dirname(saved_file_path)
        files_in_dir = [f for f in os.listdir(product_dir) if os.path.isfile(os.path.join(product_dir, f))]
        self.assertEqual(len(files_in_dir), 1)

        saved_size = os.path.getsize(saved_file_path)
        self.assertLess(saved_size, len(raw_bytes))

        with Image.open(saved_file_path) as img:
            self.assertEqual(img.format, 'WEBP')

    def test_update_model_does_not_create_duplicate_files(self):
        """Verifica que actualizar otros campos del modelo no genere duplicados u otros archivos huérfanos."""
        raw_bytes = self.create_dummy_image()
        uploaded_file = SimpleUploadedFile("test_large_image.jpg", raw_bytes, content_type="image/jpeg")

        category = Category.objects.create(
            category_name="Categoría Test Duplicate",
            category_image=uploaded_file
        )

        saved_file_path = category.category_image.path
        category_dir = os.path.dirname(saved_file_path)

        # Actualizar un campo no relacionado con la imagen
        category.category_name = "Categoría Test Actualizada"
        category.save()

        # Debe permanecer exactamente 1 archivo en el directorio
        files_in_dir = [f for f in os.listdir(category_dir) if os.path.isfile(os.path.join(category_dir, f))]
        self.assertEqual(len(files_in_dir), 1)


class SoftDeleteRestoreTest(TestCase):
    def test_restore_soft_deleted_category_on_recreation(self):
        # 1. Crear y eliminar lógicamente una categoría
        cat1 = Category.objects.create(category_name="Electrónica", description="Descripción antigua")
        cat1_id = cat1.id
        cat1.delete()

        # Verificar que ya no aparece en queries normales pero sí con with_deleted
        self.assertFalse(Category.objects.filter(id=cat1_id).exists())
        self.assertTrue(Category.all_objects.get(id=cat1_id).is_deleted)

        # 2. Intentar crear una nueva categoría con el mismo nombre único
        new_cat = Category(category_name="Electrónica", description="Descripción nueva")
        new_cat.full_clean()
        new_cat.save()

        # 3. Verificar que se restauró el registro original (mismo ID) y se actualizaron los campos
        restored = Category.objects.get(id=cat1_id)
        self.assertFalse(restored.is_deleted)
        self.assertIsNone(restored.deleted_at)
        self.assertEqual(restored.description, "Descripción nueva")

        # 4. Verificar que no se creó un registro duplicado
        self.assertEqual(Category.all_objects.filter(category_name="Electrónica").count(), 1)

    def test_active_duplicate_raises_validation_error(self):
        """Verifica que si existe un registro ACTIVO con el mismo valor único, se rechaza la creación."""
        Category.objects.create(category_name="Hogar", description="Artículos del hogar")

        duplicate_cat = Category(category_name="Hogar", description="Otro intento")
        with self.assertRaises(ValidationError):
            duplicate_cat.full_clean()

    def test_restore_via_admin_form(self):
        """Verifica la restauración y actualización de un registro borrado a través del Django Admin."""
        from django.contrib.admin.sites import AdminSite
        from apps.product.admin import CategoryAdmin

        cat = Category.objects.create(category_name="Muebles", description="Vieja descripción")
        cat_id = cat.id
        cat.delete()

        admin_site = AdminSite()
        category_admin = CategoryAdmin(Category, admin_site)

        # Obtener el formulario del admin para crear una nueva categoría
        FormClass = category_admin.get_form(None)
        form = FormClass(data={'category_name': 'Muebles', 'description': 'Descripción desde Admin'})

        self.assertTrue(form.is_valid(), f"Errores en el formulario de Admin: {form.errors}")
        saved_obj = form.save()

        self.assertEqual(saved_obj.id, cat_id)
        restored = Category.objects.get(id=cat_id)
        self.assertFalse(restored.is_deleted)
        self.assertEqual(restored.description, "Descripción desde Admin")
        self.assertEqual(Category.all_objects.filter(category_name="Muebles").count(), 1)

    def test_restore_via_drf_api(self):
        """Verifica la restauración y actualización de un registro borrado a través del endpoint de la API REST."""
        from rest_framework.test import APIClient
        from apps.user.models import User
        client = APIClient()
        admin = User.objects.create_user(
            username='base-api-admin',
            email='base-api-admin@example.com',
            password='test-password',
        )
        client.force_authenticate(admin)

        cat = Category.objects.create(category_name="Herramientas", description="Sin descripción")
        cat_id = cat.id
        cat.delete()

        response = client.post('/api/categories/', {'category_name': 'Herramientas', 'description': 'Herramientas de construcción'}, format='json')
        self.assertEqual(response.status_code, 201, f"Error API: {response.data}")

        restored = Category.objects.get(id=cat_id)
        self.assertFalse(restored.is_deleted)
        self.assertEqual(restored.description, "Herramientas de construcción")
        self.assertEqual(Category.all_objects.filter(category_name="Herramientas").count(), 1)

    def test_active_duplicate_rejected_via_drf_api(self):
        """Verifica que intentar registrar un duplicado activo en la API REST devuelve error 400."""
        from rest_framework.test import APIClient
        from apps.user.models import User
        client = APIClient()
        admin = User.objects.create_user(
            username='base-api-admin-duplicate',
            email='base-api-admin-duplicate@example.com',
            password='test-password',
        )
        client.force_authenticate(admin)

        Category.objects.create(category_name="Deportes", description="Ropa deportiva")

        response = client.post('/api/categories/', {'category_name': 'Deportes', 'description': 'Equipamiento'}, format='json')
        self.assertEqual(response.status_code, 400)
