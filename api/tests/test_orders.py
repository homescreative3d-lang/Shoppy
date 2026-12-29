import hashlib
import hmac
import json
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.main import Base, DesignTemplate, OrderIn, Product, Role, TemplateIn, User, app, get_db, make_token

ADDRESS = {"address": "12 Main Street, Arera Colony", "city": "Bhopal", "state": "Madhya Pradesh", "pincode": "462016"}


def order(**changes):
    body = {"customer_name": "Asha Verma", "email": "asha@example.com", "phone": "98765 43210", "shipping_address": ADDRESS, "items": [{"product_id": "p1", "quantity": 1}]}
    return body | changes


@pytest.fixture
def shop(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override():
        with TestSession() as db:
            yield db

    app.dependency_overrides[get_db] = override
    with TestSession() as db:
        users = {role: User(email=email, full_name="Test", password_hash="x", role=role) for role, email in ((Role.customer, "asha@example.com"), (Role.admin, "owner@example.com"))}
        db.add_all([*users.values(),
                    Product(id="p1", name="Frame", category="Photo frames", price=Decimal("899"), image_url="https://example.com/a.png", stock=3),
                    Product(id="sample", name="Sample", category="Photo frames", price=Decimal("1"), image_url="https://example.com/a.png", stock=3, is_demo=True)])
        db.commit()
        headers = {role: {"Authorization": "Bearer " + make_token(user)} for role, user in users.items()}
    for key in ("razorpay_key_id", "razorpay_key_secret", "razorpay_webhook_secret", "serviceable_pin_prefixes"):
        monkeypatch.setattr(main.settings, key, "")
    yield TestClient(app), headers[Role.customer], headers[Role.admin], TestSession
    app.dependency_overrides.clear()
    engine.dispose()


@pytest.mark.parametrize("phone", ["9876543210", "+91 98765 43210", "09876543210", "919876543210", "98765-43210"])
def test_indian_mobile_numbers_are_normalised(phone):
    assert OrderIn(**order(phone=phone)).phone == "+919876543210"


@pytest.mark.parametrize("phone", ["", "1234567890", "987654321", "+1 415 555 0100", "98765432101"])
def test_other_phone_numbers_are_rejected(phone):
    with pytest.raises(ValidationError):
        OrderIn(**order(phone=phone))


@pytest.mark.parametrize("change", [{"pincode": "012345"}, {"pincode": "46201"}, {"pincode": "४६२०१६"}, {"state": "Texas"}, {"city": ""}])
def test_address_must_be_indian(change):
    with pytest.raises(ValidationError):
        OrderIn(**order(shipping_address=ADDRESS | change))


def test_template_accepts_several_windows_and_rejects_overflow():
    base = {"name": "Trio", "overlay_key": "demo/templates/trio.svg", "slot": {"x": 0, "y": 0, "width": 9, "height": 9}, "width_mm": 200, "height_mm": 200}
    item = TemplateIn(**base, slots=[{"x": 5, "y": 5, "width": 40, "height": 40, "shape": "heart"}, {"x": 50, "y": 5, "width": 40, "height": 40}])
    assert item.slot == {"x": 5, "y": 5, "width": 40, "height": 40}
    with pytest.raises(ValidationError):
        TemplateIn(**base, slots=[{"x": 70, "y": 5, "width": 40, "height": 40}])


def test_order_stock_samples_and_tracking(shop):
    client, customer, admin, _ = shop
    assert client.post("/api/v1/orders", headers=customer, json=order(items=[{"product_id": "sample", "quantity": 1}])).status_code == 409
    two_lines = [{"product_id": "p1", "quantity": 2, "personalisation_text": "A"}, {"product_id": "p1", "quantity": 2, "personalisation_text": "B"}]
    assert client.post("/api/v1/orders", headers=customer, json=order(items=two_lines)).status_code == 409
    placed = client.post("/api/v1/orders", headers=customer, json=order())
    assert placed.status_code == 201 and placed.json()["payment_status"] == "unpaid"
    url = f"/api/v1/admin/orders/{placed.json()['id']}/status"
    for status in ("confirmed", "preparing"):
        assert client.patch(url, headers=admin, json={"status": status}).status_code == 200
    shipped = client.patch(url, headers=admin, json={"status": "shipped", "courier": "India Post", "tracking_number": "EX123"}).json()
    assert (shipped["courier"], shipped["tracking_number"]) == ("India Post", "EX123")


def test_unserviceable_pincode(shop, monkeypatch):
    client, customer, _, _ = shop
    monkeypatch.setattr(main.settings, "serviceable_pin_prefixes", "11, 40")
    assert client.get("/api/v1/store/pincode/110001").json()["serviceable"] is True
    assert client.get("/api/v1/store/pincode/462016").json()["serviceable"] is False
    assert client.post("/api/v1/orders", headers=customer, json=order()).status_code == 409


def test_payment_is_off_without_keys(shop):
    client, customer, _, _ = shop
    placed = client.post("/api/v1/orders", headers=customer, json=order()).json()
    assert client.get("/api/v1/store/config").json()["payments_enabled"] is False
    assert client.post(f"/api/v1/orders/{placed['id']}/payment", headers=customer).status_code == 503
    assert client.post("/api/v1/payments/razorpay/webhook", content=b"{}").status_code == 503


def test_payment_signature_and_webhook(shop, monkeypatch):
    client, customer, admin, TestSession = shop
    for key in ("razorpay_key_id", "razorpay_key_secret", "razorpay_webhook_secret"):
        monkeypatch.setattr(main.settings, key, "test-" + key)

    class Reply:
        def raise_for_status(self): pass
        def json(self): return {"id": "order_1"}

    monkeypatch.setattr(main.httpx, "post", lambda *a, **k: Reply())
    placed = client.post("/api/v1/orders", headers=customer, json=order()).json()
    base = f"/api/v1/orders/{placed['id']}/payment"
    assert client.post(base, headers=admin).status_code == 404
    started = client.post(base, headers=customer).json()
    assert started["amount"] == 89900 and "secret" not in json.dumps(started)
    proof = {"razorpay_order_id": "order_1", "razorpay_payment_id": "pay_1", "razorpay_signature": "forged"}
    assert client.post(base + "/verify", headers=customer, json=proof).status_code == 400

    def webhook(amount, signature=None):
        body = json.dumps({"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_1", "order_id": "order_1", "amount": amount, "currency": "INR"}}}}).encode()
        signature = signature or hmac.new(b"test-razorpay_webhook_secret", body, hashlib.sha256).hexdigest()
        return client.post("/api/v1/payments/razorpay/webhook", content=body, headers={"X-Razorpay-Signature": signature})

    def status():
        return client.get("/api/v1/admin/orders", headers=admin).json()[0]["payment_status"]

    assert webhook(89900, "forged").status_code == 400
    assert webhook(100).status_code == 200 and status() == "unpaid"
    assert webhook(89900).status_code == 200 and status() == "paid"
    proof["razorpay_signature"] = hmac.new(b"test-razorpay_key_secret", b"order_1|pay_1", hashlib.sha256).hexdigest()
    assert client.post(base + "/verify", headers=customer, json=proof).json()["payment_status"] == "paid"


def test_builtin_template_can_be_edited_without_storage(shop):
    client, _, admin, TestSession = shop
    body = {"name": "Garland", "overlay_key": "demo/templates/marigold.svg", "slot": {"x": 20, "y": 20, "width": 60, "height": 60}, "width_mm": 200, "height_mm": 200}
    created = client.post("/api/v1/admin/design-templates", headers=admin, json=body)
    assert created.status_code == 201
    assert client.post("/api/v1/admin/design-templates", headers=admin, json=body | {"overlay_key": "demo/templates/../x.svg"}).status_code == 403
    with TestSession() as db:
        db.get(DesignTemplate, created.json()["id"]).overlay_key = "users/another-admin/frame.png"
        db.commit()
    kept = client.put(f"/api/v1/admin/design-templates/{created.json()['id']}", headers=admin, json=body | {"overlay_key": "users/another-admin/frame.png", "name": "Renamed"})
    assert kept.status_code == 200
