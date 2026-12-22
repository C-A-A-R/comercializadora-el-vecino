"""Generación del catálogo PDF usando las páginas de la plantilla maestra."""

import io
import json
import logging
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from PIL import Image
from django.conf import settings
from pypdf import PdfReader, PdfWriter
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont, TTFError
from reportlab.pdfgen import canvas

logger = logging.getLogger(__name__)

CATALOG_TEMPLATE_DIR = Path(settings.BASE_DIR).parent / 'apps' / 'product' / 'templates' / 'catalogs'
DEFAULT_CONFIG_PATH = CATALOG_TEMPLATE_DIR / 'catalog_layout.json'
DEFAULT_MASTER_PATH = CATALOG_TEMPLATE_DIR / 'catalog_master.pdf'


def _default_layout_config() -> Dict[str, Any]:
    return {
        "page_size": "A4",
        "items_per_page": 3,
        "pages_config": {
            "index_page_index": 0,
            "cover_page_index": 1,
            "category_header_page_indices": [2, 3, 4, 5, 6, 7],
            "product_page_index": 0
        },
        "fonts": {
            "name_font": "CatalogSans-Bold",
            "price_font": "CatalogSans-Bold",
            "specification_font": "CatalogSans"
        },
        "colors": {
            "name_rgb": [0.08, 0.08, 0.08],
            "price_rgb": [0.15, 0.55, 0.2],
            "specification_rgb": [0.2, 0.2, 0.2],
            "index_rgb": [0.4745, 0.1569, 0.7922]
        },
        "cards": {
            "name_gradient": ["#5865F2", "#A855D9", "#EC54BD"],
            "name_text_rgb": [1.0, 1.0, 1.0],
            "specification_gradient": ["#F28BD8", "#9553A8"],
            "price_gradient": ["#6268F4", "#8652DB", "#00B77A"],
            "name_height": 30,
            "name_radius": 12,
            "name_horizontal_padding": 12,
            "specification_padding_x": 10,
            "specification_padding_y": 12,
            "specification_radius": 15,
            "price_width": 100,
            "price_height": 28,
            "price_gap": 5,
            "price_radius": 10
        },
        "text_limits": {
            "name_max_chars": 80,
            "specifications_max_lines": 8
        },
        "index": {
            "title_x": 297,
            "title_y": 690,
            "title_font_size": 30,
            "rows_x": 75,
            "rows_y": 630,
            "rows_width": 445,
            "rows_per_page": 20,
            "row_height": 30,
            "font_size": 16,
            "leader_gap": 8
        },
        "category_header": {
            "image_x": 147,
            "image_y": 300,
            "image_w": 300,
            "image_h": 300,
            "name_x": 297,
            "name_y": 112,
            "name_font_size": 34,
            "name_max_chars": 60
        },
        "slots": [
            {"name_x": 38, "name_y": 700, "name_width": 510, "name_font_size": 18, "img_x": 38, "img_y": 500, "img_w": 220, "img_h": 220, "spec_x": 255, "spec_y": 600, "spec_width": 300, "spec_font_size": 11, "spec_line_height": 16, "spec_box_x": 245, "spec_box_y": 470, "spec_box_width": 320, "spec_box_height": 155, "price_x": 555, "price_font_size": 17},
            {"name_x": 38, "name_y": 488, "name_width": 510, "name_font_size": 18, "img_x": 38, "img_y": 285, "img_w": 220, "img_h": 220, "spec_x": 255, "spec_y": 385, "spec_width": 300, "spec_font_size": 11, "spec_line_height": 16, "spec_box_x": 245, "spec_box_y": 255, "spec_box_width": 320, "spec_box_height": 155, "price_x": 555, "price_font_size": 17},
            {"name_x": 38, "name_y": 273, "name_width": 510, "name_font_size": 18, "img_x": 38, "img_y": 55, "img_w": 220, "img_h": 220, "spec_x": 255, "spec_y": 205, "spec_width": 300, "spec_font_size": 11, "spec_line_height": 16, "spec_box_x": 245, "spec_box_y": 75, "spec_box_width": 320, "spec_box_height": 155, "price_x": 555, "price_font_size": 17}
        ]
    }


def load_layout_config(config_path: Optional[Path] = None) -> Dict[str, Any]:
    """Carga las coordenadas del catálogo; conserva un diseño utilizable si falta el JSON."""
    path = config_path or DEFAULT_CONFIG_PATH
    if not path.exists():
        return _default_layout_config()

    try:
        with open(path, 'r', encoding='utf-8') as config_file:
            config = json.load(config_file)
    except (OSError, json.JSONDecodeError) as exc:
        logger.error("No se pudo cargar el layout del catálogo (%s): %s", path, exc)
        return _default_layout_config()

    defaults = _default_layout_config()
    for key in ("pages_config", "fonts", "colors", "text_limits", "index", "category_header"):
        config.setdefault(key, defaults[key])
    config.setdefault("cards", defaults["cards"])
    config.setdefault("items_per_page", defaults["items_per_page"])
    config.setdefault("slots", defaults["slots"])
    return config


def _register_catalog_fonts(config: Dict[str, Any]) -> None:
    """Registra Poppins si existe; de lo contrario usa una sans moderna del sistema."""
    font_candidates = {
        "CatalogSans": [
            CATALOG_TEMPLATE_DIR / "fonts" / "Poppins" / "Poppins-Regular.ttf",
            Path("C:/Windows/Fonts/Poppins-Regular.ttf"),
            Path("C:/Windows/Fonts/segoeui.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf")
        ],
        "CatalogSans-Bold": [
            CATALOG_TEMPLATE_DIR / "fonts" / "Poppins" / "Poppins-Bold.ttf",
            Path("C:/Windows/Fonts/Poppins-Bold.ttf"),
            Path("C:/Windows/Fonts/segoeuib.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
            Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf")
        ]
    }

    fonts = config.setdefault("fonts", {})
    fallbacks = {"CatalogSans": "Helvetica", "CatalogSans-Bold": "Helvetica-Bold"}
    for font_name, candidates in font_candidates.items():
        if font_name in pdfmetrics.getRegisteredFontNames():
            continue
        font_path = next((candidate for candidate in candidates if candidate.is_file()), None)
        if font_path is None:
            logger.warning("No se encontró %s ni una fuente sans compatible; se usará Helvetica.", font_name)
            for key, configured_name in tuple(fonts.items()):
                if configured_name == font_name:
                    fonts[key] = fallbacks[font_name]
            continue
        try:
            pdfmetrics.registerFont(TTFont(font_name, str(font_path)))
        except (OSError, TTFError) as exc:
            logger.warning("No se pudo registrar la fuente %s (%s): %s", font_name, font_path, exc)
            for key, configured_name in tuple(fonts.items()):
                if configured_name == font_name:
                    fonts[key] = fallbacks[font_name]


def _resolve_image_reader(image_field, owner_type: str, owner_id: Any) -> Optional[ImageReader]:
    if not image_field:
        return None

    image_bytes = None
    try:
        try:
            image_field.open()
            image_bytes = image_field.read()
            image_field.close()
        except Exception:
            if hasattr(image_field, 'close'):
                image_field.close()
        if not image_bytes and hasattr(image_field, 'path') and Path(image_field.path).exists():
            with open(image_field.path, 'rb') as image_file:
                image_bytes = image_file.read()
        if not image_bytes:
            return None

        with Image.open(io.BytesIO(image_bytes)) as source_image:
            has_alpha = source_image.mode in ('RGBA', 'LA') or (
                source_image.mode == 'P' and 'transparency' in source_image.info
            )
            converted_image = source_image.convert('RGBA' if has_alpha else 'RGB')
            output_format = 'PNG' if has_alpha else 'JPEG'
            buffer = io.BytesIO()
            converted_image.save(buffer, format=output_format)
        buffer.seek(0)
        return ImageReader(buffer)
    except Exception as exc:
        logger.warning("No se pudo procesar la imagen de %s ID=%s: %s", owner_type, owner_id, exc)
        return None


def _resolve_product_image_reader(product) -> Optional[ImageReader]:
    return _resolve_image_reader(
        getattr(product, 'product_image', None),
        'producto',
        getattr(product, 'id', None)
    )


def draw_product_image(pdf_canvas: canvas.Canvas, product, slot_config: Dict[str, Any]) -> bool:
    """Dibuja la imagen del producto dentro del área configurada en el slot."""
    image_reader = _resolve_product_image_reader(product)
    if not image_reader:
        return False

    try:
        pdf_canvas.drawImage(
            image_reader,
            slot_config["img_x"],
            slot_config["img_y"],
            width=slot_config["img_w"],
            height=slot_config["img_h"],
            preserveAspectRatio=True,
            anchor='c',
            mask='auto'
        )
        return True
    except Exception as exc:
        logger.warning("No se pudo dibujar la imagen del producto ID=%s: %s", getattr(product, 'id', None), exc)
        return False


def _draw_wrapped_text(
    pdf_canvas: canvas.Canvas,
    text: str,
    x: float,
    y: float,
    width: float,
    font: str,
    font_size: float,
    line_height: float,
    max_lines: Optional[int] = None,
    fill_rgb: Optional[Sequence[float]] = None
) -> int:
    lines = simpleSplit(text, font, font_size, width)
    if max_lines is not None:
        lines = lines[:max_lines]
    pdf_canvas.setFont(font, font_size)
    if fill_rgb is not None:
        pdf_canvas.setFillColorRGB(*fill_rgb)
    for line in lines:
        pdf_canvas.drawString(x, y, line)
        y -= line_height
    return len(lines)


def _draw_gradient_round_rect(
    pdf_canvas: canvas.Canvas,
    x: float,
    y: float,
    width: float,
    height: float,
    radius: float,
    gradient_colors: Sequence[str]
) -> None:
    """Dibuja un gradiente vectorial recortado al contorno redondeado."""
    path = pdf_canvas.beginPath()
    path.roundRect(x, y, width, height, radius)
    pdf_canvas.saveState()
    pdf_canvas.clipPath(path, stroke=0, fill=0)
    pdf_canvas.linearGradient(
        x,
        y,
        x + width,
        y,
        [HexColor(color) for color in gradient_colors]
    )
    pdf_canvas.restoreState()


def _product_specifications(product) -> List[Tuple[str, str]]:
    specifications = []
    for field_name, label in (
        ('brand', 'Marca'),
        ('capacity', 'Capacidad'),
        ('voltage', 'Voltaje'),
        ('weight', 'Peso')
    ):
        value = getattr(product, field_name, None)
        if value not in (None, '') and value != 0:
            if field_name == 'weight':
                weight_type = getattr(product, 'weight_type', None)
                value = f"{value} kg" + (f" ({weight_type})" if weight_type else '')
            specifications.append((label, str(value)))

    product_features = getattr(product, 'features', [])
    if hasattr(product_features, 'all'):
        product_features = product_features.all()
    for feature in product_features:
        name = getattr(feature, 'feature_name', '')
        value = getattr(feature, 'feature_value', '')
        if name and value:
            specifications.append((str(name), str(value)))
    return specifications


def draw_product_text(
    pdf_canvas: canvas.Canvas,
    product,
    slot_config: Dict[str, Any],
    full_config: Dict[str, Any],
    include_prices: bool = False
) -> None:
    """Dibuja título, especificaciones y precio opcional para un producto."""
    fonts = full_config.get("fonts", {})
    colors = full_config.get("colors", {})
    limits = full_config.get("text_limits", {})
    cards = full_config.get("cards", {})

    # El nombre se ubica sobre la imagen; el tamaño y los márgenes vienen del slot JSON.
    product_name = getattr(product, 'product_name', '') or ''
    max_name_chars = limits.get("name_max_chars", 80)
    if len(product_name) > max_name_chars:
        product_name = product_name[:max_name_chars - 3] + '...'
    name_font = fonts.get("name_font", "Helvetica-Bold")
    name_size = slot_config.get("name_font_size", 14)
    name_width = slot_config.get(
        "name_width",
        slot_config.get("spec_width", 340) + slot_config.get("img_w", 150) + 25
    )
    name_height = cards.get("name_height", 30)
    name_padding = cards.get("name_horizontal_padding", 12)
    measured_name_width = pdfmetrics.stringWidth(product_name, name_font, name_size)
    name_box_width = min(name_width, measured_name_width + name_padding * 2)
    name_box_y = slot_config["name_y"] - (name_height - name_size) / 2
    _draw_gradient_round_rect(
        pdf_canvas,
        slot_config["name_x"],
        name_box_y,
        name_box_width,
        name_height,
        cards.get("name_radius", 12),
        cards.get("name_gradient", ["#5865F2", "#A855D9", "#EC54BD"])
    )
    pdf_canvas.setFont(name_font, name_size)
    pdf_canvas.setFillColorRGB(*cards.get("name_text_rgb", [1.0, 1.0, 1.0]))
    _draw_wrapped_text(
        pdf_canvas, product_name, slot_config["name_x"] + name_padding, slot_config["name_y"],
        max(1, name_width - name_padding * 2),
        name_font, name_size, name_size + 2, max_lines=1,
        fill_rgb=cards.get("name_text_rgb", [1.0, 1.0, 1.0])
    )

    # La ficha técnica queda dentro de una tarjeta redondeada de dos tonos.
    specification_font = fonts.get("specification_font", "Helvetica")
    specification_size = slot_config.get("spec_font_size", 10)
    line_height = slot_config.get("spec_line_height", 17)
    max_lines = limits.get("specifications_max_lines", 8)
    spec_box_x = slot_config.get("spec_box_x", slot_config["spec_x"] - 10)
    spec_box_y = slot_config.get("spec_box_y", slot_config.get("spec_y", 0) - 140)
    spec_box_width = slot_config.get("spec_box_width", slot_config.get("spec_width", 340) + 20)
    spec_box_height = slot_config.get("spec_box_height", 155)
    _draw_gradient_round_rect(
        pdf_canvas,
        spec_box_x,
        spec_box_y,
        spec_box_width,
        spec_box_height,
        cards.get("specification_radius", 15),
        cards.get("specification_gradient", ["#F28BD8", "#9553A8"])
    )
    current_y = slot_config.get(
        "spec_y",
        spec_box_y + spec_box_height - cards.get("specification_padding_y", 12) - specification_size
    )
    text_x = slot_config["spec_x"]
    text_width = slot_config.get("spec_width", 340)
    rendered_lines = 0
    for label, value in _product_specifications(product):
        remaining_lines = max_lines - rendered_lines
        if remaining_lines <= 0:
            break
        lines = simpleSplit(f"{label}: {value}", specification_font, specification_size, text_width)
        lines = lines[:remaining_lines]
        pdf_canvas.setFont(specification_font, specification_size)
        pdf_canvas.setFillColorRGB(0, 0, 0)
        for line in lines:
            pdf_canvas.drawString(text_x, current_y, line)
            current_y -= line_height
            rendered_lines += 1

    if include_prices:
        price = getattr(product, 'price', 0)
        price_text = f"${price:,.2f}"
        price_font = fonts.get("price_font", "Helvetica-Bold")
        price_size = slot_config.get("price_font_size", 13)
        price_width = max(
            cards.get("price_width", 100),
            pdfmetrics.stringWidth(price_text, price_font, price_size)
            + cards.get("price_horizontal_padding", 20)
        )
        price_height = cards.get("price_height", 28)
        price_x = spec_box_x + spec_box_width - price_width
        price_y = spec_box_y - slot_config.get("price_gap", cards.get("price_gap", 5)) - price_height
        _draw_gradient_round_rect(
            pdf_canvas,
            price_x,
            price_y,
            price_width,
            price_height,
            cards.get("price_radius", 10),
            cards.get("price_gradient", ["#6268F4", "#8652DB", "#00B77A"])
        )
        pdf_canvas.setFont(price_font, price_size)
        pdf_canvas.setFillColorRGB(1, 1, 1)
        pdf_canvas.drawCentredString(
            price_x + price_width / 2,
            price_y + (price_height - price_size) / 2 + 2,
            price_text
        )

    pdf_canvas.setFillColorRGB(0, 0, 0)


def _page_size_for(page) -> Tuple[float, float]:
    return float(page.mediabox.width), float(page.mediabox.height)


def _create_overlay_page_stream(page_size: Tuple[float, float], draw_page) -> io.BytesIO:
    packet = io.BytesIO()
    pdf_canvas = canvas.Canvas(packet, pagesize=page_size)
    draw_page(pdf_canvas)
    pdf_canvas.save()
    packet.seek(0)
    return packet


def create_overlay_page_stream(
    products_chunk: List[Any],
    layout_config: Dict[str, Any],
    page_size: Tuple[float, float] = A4
) -> io.BytesIO:
    """Genera una página transparente con hasta tres productos según los slots del JSON."""
    slots = layout_config.get('slots', [])

    def draw_page(pdf_canvas):
        for product, slot in zip(products_chunk, slots):
            draw_product_image(pdf_canvas, product, slot)
            draw_product_text(pdf_canvas, product, slot, layout_config)

    return _create_overlay_page_stream(page_size, draw_page)


def create_fallback_master_pdf(num_pages: int = 8) -> io.BytesIO:
    """Crea una plantilla mínima de respaldo con índices de página compatibles."""
    buffer = io.BytesIO()
    pdf_canvas = canvas.Canvas(buffer, pagesize=A4)
    for page_index in range(num_pages):
        if page_index == 1:
            pdf_canvas.setFont("Helvetica-Bold", 26)
            pdf_canvas.drawCentredString(297, 450, "CATÁLOGO DE PRODUCTOS")
        elif page_index > 1:
            pdf_canvas.setFont("Helvetica-Bold", 14)
            pdf_canvas.drawString(40, 800, f"Catálogo El Vecino - Sección {page_index - 1}")
        pdf_canvas.showPage()
    pdf_canvas.save()
    buffer.seek(0)
    return buffer


def _template_page(reader: PdfReader, requested_index: int):
    if not reader.pages:
        raise ValueError("El PDF maestro no contiene páginas.")
    if 0 <= requested_index < len(reader.pages):
        return reader.pages[requested_index]
    raise IndexError(
        f"La plantilla solicita la página {requested_index + 1}, "
        f"pero el PDF maestro solo contiene {len(reader.pages)} páginas."
    )


def _add_overlay_page(writer: PdfWriter, template_page, draw_page) -> None:
    overlay_stream = _create_overlay_page_stream(_page_size_for(template_page), draw_page)
    overlay_page = PdfReader(overlay_stream).pages[0]
    # pypdf reutiliza la traducción de una página fuente ya clonada. Resetearla
    # evita que overlays posteriores contaminen otras páginas con la misma plantilla.
    writer.reset_translation(template_page.pdf)
    output_page = writer.add_page(template_page)
    output_page.merge_page(overlay_page)


def _category_groups(products: Sequence[Any]) -> Tuple[List[Dict[str, Any]], List[Any]]:
    grouped_products: Dict[int, Dict[str, Any]] = {}
    unassigned_products = []
    for product in products:
        sub_categories = getattr(product, 'sub_categories', [])
        if hasattr(sub_categories, 'all'):
            sub_categories = sub_categories.all()
        category_ids = set()
        for sub_category in sub_categories:
            category = getattr(sub_category, 'category', None)
            if not category or getattr(category, 'is_deleted', False):
                continue
            if category.id in category_ids:
                continue
            category_ids.add(category.id)
            if category.id not in grouped_products:
                grouped_products[category.id] = {"category": category, "products": []}
            grouped_products[category.id]["products"].append(product)
        if not category_ids:
            unassigned_products.append(product)

    groups = sorted(
        grouped_products.values(),
        key=lambda group: (group["category"].category_name or '').casefold()
    )
    return groups, unassigned_products


def _subcategory_sections(
    products: Sequence[Any],
    include_subcategory_headers: bool
) -> Tuple[List[Dict[str, Any]], List[Any]]:
    """
    Construye secciones eficientes por categoría/subcategoría.
    Si include_subcategory_headers=False conserva el comportamiento de secciones por categoría.
    """
    if not include_subcategory_headers:
        category_groups, unassigned = _category_groups(products)
        return [
            {
                "category": group["category"],
                "subcategory": None,
                "name": group["category"].category_name,
                "products": group["products"],
            }
            for group in category_groups
        ], unassigned

    category_sections: Dict[int, Dict[str, Any]] = {}
    unassigned_products = []

    for product in products:
        sub_categories = getattr(product, 'sub_categories', [])
        if hasattr(sub_categories, 'all'):
            sub_categories = sub_categories.all()
        found_section = False

        for sub_category in sub_categories:
            if getattr(sub_category, 'is_deleted', False):
                continue
            category = getattr(sub_category, 'category', None)
            if not category or getattr(category, 'is_deleted', False):
                continue

            found_section = True
            category_key = category.id
            if category_key not in category_sections:
                category_sections[category_key] = {
                    "category": category,
                    "subcategories": {},
                }

            subcategory_key = sub_category.id
            subcategories = category_sections[category_key]["subcategories"]
            if subcategory_key not in subcategories:
                subcategories[subcategory_key] = {
                    "category": category,
                    "subcategory": sub_category,
                    "name": sub_category.sub_category_name,
                    "products": [],
                }
            subcategories[subcategory_key]["products"].append(product)

        if not found_section:
            unassigned_products.append(product)

    sections = []
    for category_section in sorted(
        category_sections.values(),
        key=lambda section: (section["category"].category_name or '').casefold()
    ):
        subcategory_sections = sorted(
            category_section["subcategories"].values(),
            key=lambda section: (section["name"] or '').casefold()
        )
        sections.extend(subcategory_sections)
    return sections, unassigned_products


def _draw_index_page(pdf_canvas: canvas.Canvas, entries, index_config, colors, fonts) -> None:
    title_size = index_config.get("title_font_size", 22)
    pdf_canvas.setFont(fonts.get("name_font", "Helvetica-Bold"), title_size)
    pdf_canvas.setFillColorRGB(*colors.get("index_rgb", [0.08, 0.08, 0.08]))
    pdf_canvas.drawCentredString(
        index_config.get("title_x", 297),
        index_config.get("title_y", 740),
        "Guía de Productos"
    )

    first_row_y = index_config.get("rows_y", 675)
    row_height = index_config.get("row_height", 25)
    font_size = index_config.get("font_size", 12)
    rows_x = index_config.get("rows_x", 75)
    rows_width = index_config.get("rows_width", 445)
    row_font = fonts.get("specification_font", "Helvetica")
    leader_gap = index_config.get("leader_gap", 8)
    pdf_canvas.setFont(row_font, font_size)
    pdf_canvas.setFillColorRGB(0, 0, 0)
    for offset, (category_name, catalog_page) in enumerate(entries):
        y = first_row_y - offset * row_height
        page_label = f"Pag. {catalog_page}"
        page_width = pdfmetrics.stringWidth(page_label, row_font, font_size)
        page_x = rows_x + rows_width
        category_max_width = max(0, rows_width - page_width - leader_gap * 3)
        display_name = category_name
        while display_name and pdfmetrics.stringWidth(display_name, row_font, font_size) > category_max_width:
            display_name = display_name[:-4] + "..." if len(display_name) > 4 else display_name[:-1]

        pdf_canvas.drawString(rows_x, y, display_name)
        dots_start = rows_x + pdfmetrics.stringWidth(display_name, row_font, font_size) + leader_gap
        page_label = f"Pag. {catalog_page}"
        page_width = pdfmetrics.stringWidth(page_label, row_font, font_size)
        dots_end = page_x - page_width - leader_gap
        dot_width = pdfmetrics.stringWidth(".", row_font, font_size)
        dot_count = max(0, int((dots_end - dots_start) / dot_width))
        if dot_count:
            pdf_canvas.drawString(dots_start, y, "." * dot_count)
        pdf_canvas.setFillColorRGB(*colors.get("index_rgb", [0.4745, 0.1569, 0.7922]))
        pdf_canvas.drawRightString(page_x, y, page_label)
        pdf_canvas.setFillColorRGB(0, 0, 0)
    pdf_canvas.setFillColorRGB(0, 0, 0)


def _draw_category_header(
    pdf_canvas: canvas.Canvas,
    category,
    config: Dict[str, Any],
    subcategory=None
) -> None:
    header_config = config.get("category_header", {})

    # Las subcategorías usan el fondo visual de su categoría; pueden usar su
    # propia imagen y muestran su nombre como encabezado de sección.
    image_field = getattr(subcategory, 'sub_category_image', None) if subcategory else None
    if not image_field:
        image_field = getattr(category, 'category_image', None)
    image_reader = _resolve_image_reader(
        image_field,
        'subcategoría' if subcategory else 'categoría',
        getattr(subcategory if subcategory else category, 'id', None)
    )
    if image_reader:
        pdf_canvas.drawImage(
            image_reader,
            header_config.get("image_x", 147),
            header_config.get("image_y", 300),
            width=header_config.get("image_w", 300),
            height=header_config.get("image_h", 300),
            preserveAspectRatio=True,
            anchor='c',
            mask='auto'
        )

    name = getattr(subcategory, 'sub_category_name', '') if subcategory else ''
    if not name:
        name = getattr(category, 'category_name', '') or ''
    max_chars = header_config.get("name_max_chars", 60)
    if len(name) > max_chars:
        name = name[:max_chars - 3] + '...'
    pdf_canvas.setFont(
        config.get("fonts", {}).get("name_font", "Helvetica-Bold"),
        header_config.get("name_font_size", 25)
    )
    pdf_canvas.setFillColorRGB(*config.get("colors", {}).get("name_rgb", [0.08, 0.08, 0.08]))
    pdf_canvas.drawCentredString(
        header_config.get("name_x", 297),
        header_config.get("name_y", 82),
        name
    )
    pdf_canvas.setFillColorRGB(0, 0, 0)


def build_filtered_catalog_pdf(
    products_queryset,
    master_pdf_path: Optional[Path] = None,
    config_path: Optional[Path] = None,
    include_prices: bool = False,
    include_index: bool = True,
    include_category_headers: bool = True,
    include_subcategory_headers: bool = False
) -> bytes:
    """Compone portada, índice opcional y secciones por categoría/subcategoría."""
    layout_config = load_layout_config(config_path)
    _register_catalog_fonts(layout_config)
    pages_config = layout_config.get("pages_config", {})
    master_file = master_pdf_path or DEFAULT_MASTER_PATH
    if not master_file.is_file():
        raise FileNotFoundError(f"No se encontró el PDF maestro del catálogo: {master_file}")
    reader = PdfReader(str(master_file))

    index_template_index = pages_config.get("index_page_index", 0)
    cover_template_index = pages_config.get("cover_page_index", 1)
    product_template_index = pages_config.get("product_page_index", 0)
    header_template_indices = pages_config.get("category_header_page_indices", [2, 3, 4, 5, 6, 7])
    if not header_template_indices:
        header_template_indices = [product_template_index]

    products = list(products_queryset)
    catalog_sections, unassigned_products = _subcategory_sections(
        products,
        include_subcategory_headers
    )
    slots = layout_config.get("slots", [])
    if not slots:
        raise ValueError("El layout del catálogo debe definir al menos un slot de producto.")
    items_per_page = min(max(1, int(layout_config.get("items_per_page", 3))), len(slots))
    product_page_counts = [
        int(math.ceil(len(section["products"]) / float(items_per_page)))
        for section in catalog_sections
    ]
    index_config = layout_config.get("index", {})
    rows_per_index_page = max(1, int(index_config.get("rows_per_page", 22)))
    index_page_count = (
        max(1, int(math.ceil(len(catalog_sections) / float(rows_per_index_page))))
        if include_index else 0
    )

    # La portada siempre corresponde a la segunda página del PDF maestro.
    writer = PdfWriter()
    writer.add_page(_template_page(reader, cover_template_index))

    # Las páginas del índice reutilizan el fondo de la primera página del maestro.
    if include_index:
        category_first_pages = []
        next_page_number = 2 + index_page_count
        rendered_category_headers = set()
        for section_index, section in enumerate(catalog_sections):
            category = section["category"]
            category_first_pages.append((section["name"], next_page_number))
            if include_category_headers and include_subcategory_headers:
                if category.id not in rendered_category_headers:
                    next_page_number += 1
                    rendered_category_headers.add(category.id)
            if include_subcategory_headers:
                next_page_number += 1
            elif include_category_headers:
                next_page_number += 1
            next_page_number += product_page_counts[section_index]

        index_entries = category_first_pages
        for page_offset in range(index_page_count):
            start = page_offset * rows_per_index_page
            end = start + rows_per_index_page
            page_entries = index_entries[start:end]
            index_page_template = _template_page(reader, index_template_index)
            _add_overlay_page(
                writer,
                index_page_template,
                lambda pdf_canvas, entries=page_entries: _draw_index_page(
                    pdf_canvas,
                    entries,
                    index_config,
                    layout_config.get("colors", {}),
                        layout_config.get("fonts", {})
                )
            )

    # Cada sección recibe sus encabezados sobre la plantilla de su categoría.
    category_header_template_ids = {}
    category_order = []
    rendered_category_headers = set()
    for section in catalog_sections:
        category = section["category"]
        if category.id not in category_header_template_ids:
            category_order.append(category)
            category_header_template_ids[category.id] = (
                header_template_indices[len(category_order) - 1]
                % len(header_template_indices)
            )

    for section_index, section in enumerate(catalog_sections):
        category = section["category"]
        if include_subcategory_headers:
            category_header_template_id = category_header_template_ids[category.id]
            if include_category_headers and category.id not in rendered_category_headers:
                rendered_category_headers.add(category.id)
                _add_overlay_page(
                    writer,
                    _template_page(reader, header_template_indices[
                        category_header_template_id
                    ]),
                    lambda pdf_canvas, current_category=category: _draw_category_header(
                        pdf_canvas, current_category, layout_config
                    )
                )

            subcategory = section["subcategory"]
            _add_overlay_page(
                writer,
                _template_page(reader, header_template_indices[
                    category_header_template_id
                ]),
                lambda pdf_canvas, current_category=category, current_subcategory=subcategory: _draw_category_header(
                    pdf_canvas,
                    current_category,
                    layout_config,
                    current_subcategory
                )
            )
        elif include_category_headers:
            header_index = header_template_indices[
                list(category_header_template_ids.keys()).index(category.id)
                % len(header_template_indices)
            ]
            _add_overlay_page(
                writer,
                _template_page(reader, header_index),
                lambda pdf_canvas, current_category=category: _draw_category_header(
                    pdf_canvas, current_category, layout_config
                )
            )

        for chunk_start in range(0, len(section["products"]), items_per_page):
            chunk = section["products"][chunk_start:chunk_start + items_per_page]
            product_template = _template_page(reader, product_template_index)

            def draw_products(pdf_canvas, current_chunk=chunk):
                for product, slot in zip(current_chunk, layout_config.get("slots", [])):
                    draw_product_image(pdf_canvas, product, slot)
                    draw_product_text(pdf_canvas, product, slot, layout_config, include_prices)

            _add_overlay_page(writer, product_template, draw_products)

    # Productos sin categoría permanecen en el catálogo, aunque no generan un abridor.
    for chunk_start in range(0, len(unassigned_products), items_per_page):
        chunk = unassigned_products[chunk_start:chunk_start + items_per_page]
        product_template = _template_page(reader, product_template_index)

        def draw_unassigned_products(pdf_canvas, current_chunk=chunk):
            for product, slot in zip(current_chunk, layout_config.get("slots", [])):
                draw_product_image(pdf_canvas, product, slot)
                draw_product_text(pdf_canvas, product, slot, layout_config, include_prices)

        _add_overlay_page(writer, product_template, draw_unassigned_products)

    output_stream = io.BytesIO()
    writer.write(output_stream)
    return output_stream.getvalue()
