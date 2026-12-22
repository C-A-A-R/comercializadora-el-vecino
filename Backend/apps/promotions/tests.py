from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.product.models import Product
from apps.promotions.models import PromotionCombo, ProductCombo


class PromotionValidationTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.product = Product.objects.create(product_name='Producto de prueba', price=100)

    def test_combo_requires_two_unique_products(self):
        now = timezone.now()
        response = self.client.post('/api/promotions/combos/', {
            'name': 'Combo inválido',
            'description': 'Debe rechazarse',
            'price': 50,
            'start_date': now.isoformat(),
            'end_date': (now + timezone.timedelta(days=30)).isoformat(),
            'items': [
                {'product_id': self.product.id, 'quantity': 2}
            ]
        }, format='json')
        self.assertEqual(response.status_code, 400)

    def test_patch_existing_combo_keeps_items_when_items_omitted(self):
        second_product = Product.objects.create(product_name='Producto dos', price=80)
        now = timezone.now()
        combo = PromotionCombo.objects.create(
            name='Combo editable',
            description='Original',
            price=100,
            start_date=now,
            end_date=now + timezone.timedelta(days=30)
        )
        ProductCombo.objects.create(combo=combo, product=self.product, quantity=1)
        ProductCombo.objects.create(combo=combo, product=second_product, quantity=1)

        response = self.client.patch(f'/api/promotions/combos/{combo.id}/', {
            'name': 'Combo editable actualizado',
            'description': 'Actualizado',
            'price': 90,
        }, format='json')
        self.assertEqual(response.status_code, 200)
        combo.refresh_from_db()
        self.assertEqual(combo.combo_products.count(), 2)

    def test_duplicate_active_combo_name_is_rejected(self):
        now = timezone.now()
        PromotionCombo.objects.create(
            name='Combo Cocina',
            description='Original',
            price=100,
            start_date=now,
            end_date=now + timezone.timedelta(days=30)
        )
        second_product = Product.objects.create(product_name='Segundo producto', price=80)
        response = self.client.post('/api/promotions/combos/', {
            'name': 'combo cocina',
            'description': 'Duplicado',
            'price': 90,
            'start_date': now.isoformat(),
            'end_date': (now + timezone.timedelta(days=20)).isoformat(),
            'items': [
                {'product_id': self.product.id, 'quantity': 1},
                {'product_id': second_product.id, 'quantity': 2}
            ]
        }, format='json')
        self.assertEqual(response.status_code, 400)
