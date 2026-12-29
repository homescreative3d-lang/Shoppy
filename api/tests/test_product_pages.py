import io

import pytest
from pydantic import ValidationError

from app import main
from app.main import Order, OrderStatus, ProductIn
from tests.test_orders import order, shop  # noqa: F401  (fixture)

BASE = {"name": "Frame", "category": "Photo frames", "price": 899, "image_url": "https://example.com/a.png"}


def test_gallery_and_details_are_checked():
    item = ProductIn(**BASE, gallery=[{"url": "https://example.com/back.png", "label": "Back", "angle": 180}], details={"highlights": [" Handmade "], "delivery_days_min": 3, "delivery_days_max": 5})
    assert item.details.highlights == ["Handmade"]
    for bad in ({"gallery": [{"url": "javascript:alert(1)"}]}, {"gallery": [{"url": "https://example.com/a.png", "angle": 400}]}, {"details": {"delivery_days_min": 5, "delivery_days_max": 2}}, {"details": {"delivery_days_min": 5}}, {"model_shape": "sphere"}):
        with pytest.raises(ValidationError):
            ProductIn(**BASE, **bad)


def test_product_page_fields_round_trip(shop):  # noqa: F811
    client, _, admin, _ = shop
    body = BASE | {"gallery": [{"url": "https://example.com/a.png", "label": "Front", "angle": 0}], "details": {"tags": ["Birthday"], "specs": [{"name": "Size", "value": "20 cm"}]}, "model_shape": "panel"}
    made = client.post("/api/v1/admin/products", headers=admin, json=body).json()
    assert made["gallery"][0]["angle"] == 0 and made["details"]["tags"] == ["Birthday"] and made["model_shape"] == "panel"
    older = next(p for p in client.get("/api/v1/products").json() if p["id"] == "p1")
    assert older["gallery"] == [] and older["details"]["specs"] == [] and older["review_count"] == 0 and older["review_average"] is None


def test_only_delivered_buyers_can_review(shop):  # noqa: F811
    client, customer, admin, TestSession = shop
    url = "/api/v1/products/p1/my-review"
    assert client.put(url, json={"rating": 5}).status_code == 401
    assert client.put(url, headers=customer, json={"rating": 5}).status_code == 403
    placed = client.post("/api/v1/orders", headers=customer, json=order()).json()
    assert client.get(url, headers=customer).json() == {"can_review": False, "review": None}
    with TestSession() as db:
        db.get(Order, placed["id"]).status = OrderStatus.delivered
        db.commit()
    assert client.put(url, headers=customer, json={"rating": 6}).status_code == 422
    assert client.put(url, headers=customer, json={"rating": 2, "text": "Late"}).status_code == 200
    assert client.put(url, headers=customer, json={"rating": 4, "text": "Lovely"}).status_code == 200
    reviews = client.get("/api/v1/products/p1/reviews").json()
    assert [(r["rating"], r["text"], r["author_name"]) for r in reviews] == [(4, "Lovely", "Test")] and "user_id" not in reviews[0]

    def score():
        product = next(p for p in client.get("/api/v1/products").json() if p["id"] == "p1")
        return product["review_average"], product["review_count"]

    assert score() == (4.0, 1)
    moderate = f"/api/v1/admin/reviews/{reviews[0]['id']}"
    assert client.patch(moderate, headers=customer, json={"hidden": True}).status_code == 403
    assert client.patch(moderate, headers=admin, json={"hidden": False, "reply": "Thank you"}).json()["product_name"] == "Frame"
    assert client.get("/api/v1/products/p1/reviews").json()[0]["reply"] == "Thank you"
    client.patch(moderate, headers=admin, json={"hidden": True})
    assert score() == (None, 0) and client.get("/api/v1/products/p1/reviews").json() == []


def test_public_pictures_reach_only_the_products_folder(shop, monkeypatch):  # noqa: F811
    client, customer, admin, _ = shop
    asked = []

    class Storage:
        def generate_presigned_url(self, *_, Params, **__): return "https://storage.example/" + Params["Key"]
        def get_object(self, Bucket, Key): asked.append(Key); return {"Body": io.BytesIO(b"picture")}

    monkeypatch.setattr(main, "storage_client", Storage)
    upload = {"filename": "a.webp", "content_type": "image/webp", "size": 10}
    assert client.post("/api/v1/admin/product-images", headers=customer, json=upload).status_code == 403
    path = client.post("/api/v1/admin/product-images", headers=admin, json=upload).json()["path"]
    picture = client.get(path)
    assert picture.content == b"picture" and picture.headers["content-type"] == "image/webp"
    assert client.get("/api/v1/product-images/users%2Fsomeone%2Fphoto.jpg").status_code == 404
    assert client.get("/api/v1/product-images/print.png").status_code == 404
    assert len(asked) == 1 and asked[0].startswith("products/")
