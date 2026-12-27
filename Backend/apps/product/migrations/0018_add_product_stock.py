# Generated for inventory support

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('product', '0017_historicalproductreview_customer_name_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='product',
            name='stock',
            field=models.PositiveIntegerField(default=0, verbose_name='Stock Disponible'),
        ),
        migrations.AddField(
            model_name='historicalproduct',
            name='stock',
            field=models.PositiveIntegerField(default=0, verbose_name='Stock Disponible'),
        ),
    ]
