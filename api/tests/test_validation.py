import pytest
from pydantic import ValidationError

from app.main import OrderIn, ProductIn, TemplateIn


def test_product_rejects_invalid_url_and_compare_price():
    with pytest.raises(ValidationError):
        ProductIn(name="Frame", category="Gifts", price=100, old_price=90, image_url="javascript:alert(1)")
    with pytest.raises(ValidationError):
        ProductIn(name="Frame", category="Gifts", price=100, image_url="file:///tmp/image.png")


def test_template_rejects_photo_window_outside_frame_and_non_finite_values():
    base = {"name": "Frame", "overlay_key": "users/admin/frame.png", "width_mm": 200, "height_mm": 200}
    with pytest.raises(ValidationError):
        TemplateIn(**base, slot={"x": 90, "y": 0, "width": 20, "height": 20})
    with pytest.raises(ValidationError):
        TemplateIn(**base, slot={"x": float("nan"), "y": 0, "width": 20, "height": 20})


def test_order_requires_complete_address_and_unique_product_lines():
    common = {"customer_name": "Test Customer", "email": "customer@example.com"}
    with pytest.raises(ValidationError):
        OrderIn(**common, shipping_address={"address": "123"}, items=[{"product_id": "p1", "quantity": 1}])
    with pytest.raises(ValidationError):
        OrderIn(**common, shipping_address={"address": "12 Main Street, Bhopal"}, items=[
            {"product_id": "p1", "quantity": 1},
            {"product_id": "p1", "quantity": 2},
        ])


def test_order_rejects_invalid_phone():
    with pytest.raises(ValidationError):
        OrderIn(
            customer_name="Test Customer",
            email="customer@example.com",
            phone="123",
            shipping_address={"address": "12 Main Street, Bhopal"},
            items=[{"product_id": "p1", "quantity": 1}],
        )
