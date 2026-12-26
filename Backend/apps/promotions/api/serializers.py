import json

from rest_framework import serializers
from apps.promotions.models import (
    DiscountedPromotions, 
    PromotionProduct, 
    PromotionCombo, 
    ProductCombo
)


class PromotionProductSerializer(serializers.ModelSerializer):
    product_name = serializers.ReadOnlyField(source='product.product_name')
    original_price = serializers.ReadOnlyField(source='product.price')
    product_image = serializers.SerializerMethodField()
    promotional_price = serializers.ReadOnlyField()

    class Meta:
        model = PromotionProduct
        fields = ['id', 'product', 'product_name', 'original_price', 'product_image', 'promotional_price']

    def get_product_image(self, obj):
        if obj.product and obj.product.product_image:
            return obj.product.product_image.url
        return None


class DiscountedPromotionsSerializer(serializers.ModelSerializer):
    """
    Serializer para las promociones con descuento.
    Soporta creación y actualización asociando productos mediante PromotionProduct.
    """
    is_active = serializers.BooleanField(read_only=True)
    promotion_products = PromotionProductSerializer(many=True, read_only=True)

    class Meta:
        model = DiscountedPromotions
        fields = [
            'id', 'name', 'description', 'discounted_type', 'discounted_value',
            'start_date', 'end_date', 'is_active', 'image', 'promotion_products'
        ]
        read_only_fields = ['id', 'is_active']

    def validate(self, attrs):
        name = (attrs.get('name') or getattr(self.instance, 'name', '')).strip()
        start = attrs.get('start_date') or getattr(self.instance, 'start_date', None)
        end = attrs.get('end_date') or getattr(self.instance, 'end_date', None)
        if name and start and end:
            duplicate = DiscountedPromotions.objects.filter(
                is_deleted=False,
                name__iexact=name,
                start_date__lte=end,
                end_date__gte=start,
            )
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError({'name': 'Ya existe una promoción activa con este nombre en el periodo seleccionado.'})
        return attrs

    def create(self, validated_data):
        raw_products = self.initial_data.get('products') or self.initial_data.get('product_ids')
        if not raw_products and self.initial_data.get('product_id'):
            raw_products = [self.initial_data.get('product_id')]

        promo = super().create(validated_data)
        if raw_products and isinstance(raw_products, list):
            for prod_id in raw_products:
                pid = prod_id.get('id') if isinstance(prod_id, dict) else prod_id
                if pid:
                    PromotionProduct.objects.get_or_create(discounted_promotions=promo, product_id=pid)

        if not promo.image:
            linked = promo.promotion_products.select_related('product').first()
            if linked and linked.product.product_image:
                promo.image = linked.product.product_image.name
                promo.save(update_fields=['image'])
        return promo

    def update(self, instance, validated_data):
        promo = super().update(instance, validated_data)
        raw_products = self.initial_data.get('products') or self.initial_data.get('product_ids')
        if not raw_products and self.initial_data.get('product_id'):
            raw_products = [self.initial_data.get('product_id')]

        if raw_products is not None and isinstance(raw_products, list):
            kept_ids = []
            for prod_id in raw_products:
                pid = prod_id.get('id') if isinstance(prod_id, dict) else prod_id
                if pid:
                    PromotionProduct.all_objects.update_or_create(
                        discounted_promotions=promo,
                        product_id=pid,
                        defaults={'is_deleted': False, 'deleted_at': None},
                    )
                    kept_ids.append(pid)
            PromotionProduct.objects.filter(discounted_promotions=promo).exclude(product_id__in=kept_ids).delete()
        return promo


class ProductComboSerializer(serializers.ModelSerializer):
    product_name = serializers.ReadOnlyField(source='product.product_name')
    product_price = serializers.ReadOnlyField(source='product.price')
    product_image = serializers.SerializerMethodField()
    subtotal = serializers.ReadOnlyField()

    class Meta:
        model = ProductCombo
        fields = ['id', 'product', 'product_name', 'product_price', 'product_image', 'quantity', 'subtotal']

    def get_product_image(self, obj):
        if obj.product and obj.product.product_image:
            return obj.product.product_image.url
        return None


class PromotionComboSerializer(serializers.ModelSerializer):
    """
    Serializer para combos promocionales.
    Soporta creación y actualización con lista de items anidados.
    """
    is_active = serializers.BooleanField(read_only=True)
    combo_products = ProductComboSerializer(many=True, read_only=True)
    original_total_price = serializers.ReadOnlyField()
    savings = serializers.ReadOnlyField()
    savings_percentage = serializers.ReadOnlyField()

    class Meta:
        model = PromotionCombo
        fields = [
            'id', 'name', 'description', 'price', 'start_date', 'end_date',
            'is_active', 'image', 'combo_products', 'original_total_price',
            'savings', 'savings_percentage'
        ]
        read_only_fields = ['id', 'is_active', 'original_total_price', 'savings', 'savings_percentage']

    def _get_raw_items(self):
        raw_items = self.initial_data.get('items') or self.initial_data.get('combo_products') or []
        if isinstance(raw_items, str):
            try:
                raw_items = json.loads(raw_items)
            except json.JSONDecodeError:
                raw_items = []
        return raw_items if isinstance(raw_items, list) else []

    def validate(self, attrs):
        if self.instance is None and not bool(self.initial_data.get('image')):
            raise serializers.ValidationError({'image': 'Debe adjuntar una imagen para crear el combo.'})

        raw_items = self._get_raw_items()
        if not raw_items and self.instance:
            raw_items = [
                {'product_id': item.product_id, 'quantity': item.quantity}
                for item in self.instance.combo_products.all()
            ]
        unique_ids = set()
        for item in raw_items:
            pid = item.get('product_id') or item.get('product') if isinstance(item, dict) else None
            if isinstance(pid, dict):
                pid = pid.get('id')
            if pid:
                unique_ids.add(str(pid))
        if len(unique_ids) < 2:
            raise serializers.ValidationError({'items': 'El combo debe incluir al menos dos productos diferentes. Repetir cantidad del mismo producto no es válido.'})

        name = (attrs.get('name') or getattr(self.instance, 'name', '')).strip()
        start = attrs.get('start_date') or getattr(self.instance, 'start_date', None)
        end = attrs.get('end_date') or getattr(self.instance, 'end_date', None)
        if name and start:
            duplicate = PromotionCombo.objects.filter(is_deleted=False, name__iexact=name)
            if end:
                duplicate = duplicate.filter(start_date__lte=end, end_date__gte=start)
            else:
                duplicate = duplicate.filter(end_date__isnull=True)
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError({'name': 'Ya existe un combo activo con este nombre en el periodo seleccionado.'})
        return attrs

    def create(self, validated_data):
        raw_items = self._get_raw_items()
        combo = super().create(validated_data)
        if raw_items and isinstance(raw_items, list):
            for item in raw_items:
                pid = item.get('product_id') or item.get('product')
                if isinstance(pid, dict):
                    pid = pid.get('id')
                qty = int(item.get('quantity', 1))
                if pid:
                    ProductCombo.objects.get_or_create(combo=combo, product_id=pid, defaults={'quantity': qty})
        return combo

    def update(self, instance, validated_data):
        combo = super().update(instance, validated_data)
        raw_items = self._get_raw_items()
        if not raw_items:
            raw_items = [
                {'product_id': item.product_id, 'quantity': item.quantity}
                for item in instance.combo_products.all()
            ]
        if raw_items is not None and isinstance(raw_items, list):
            kept_ids = []
            for item in raw_items:
                pid = item.get('product_id') or item.get('product')
                if isinstance(pid, dict):
                    pid = pid.get('id')
                qty = max(1, int(item.get('quantity', 1)))
                if pid:
                    ProductCombo.all_objects.update_or_create(
                        combo=combo,
                        product_id=pid,
                        defaults={'quantity': qty, 'is_deleted': False, 'deleted_at': None},
                    )
                    kept_ids.append(pid)
            ProductCombo.objects.filter(combo=combo).exclude(product_id__in=kept_ids).delete()
        return combo


class PromotionImageSerializer(serializers.Serializer):
    """
    Serializer unificado para el listado de imágenes de promociones y combos.
    """
    id = serializers.IntegerField()
    name = serializers.CharField()
    image_url = serializers.CharField()
    type = serializers.CharField()
    is_active = serializers.BooleanField()
    
    def to_representation(self, instance):
        data = {
            'id': instance.id,
            'name': instance.name,
            'is_active': instance.is_active,
        }
        
        if isinstance(instance, DiscountedPromotions):
            data['type'] = 'discounted'
        elif isinstance(instance, PromotionCombo):
            data['type'] = 'combo'
        else:
            data['type'] = 'unknown'
        
        if instance.image:
            request = self.context.get('request')
            if request:
                data['image_url'] = request.build_absolute_uri(instance.image.url)
            else:
                data['image_url'] = instance.image.url
        else:
            data['image_url'] = None
            
        return data
