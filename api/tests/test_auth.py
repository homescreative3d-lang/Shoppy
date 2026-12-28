from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import Base, app, get_db


def test_registration_login_and_role_protection():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            registered = client.post(
                "/api/v1/auth/register",
                json={"full_name": "Test Customer", "email": "customer@example.com", "password": "a-strong-test-password"},
            )
            assert registered.status_code == 201
            token = registered.json()["access_token"]
            assert registered.json()["user"]["role"] == "customer"

            me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
            assert me.status_code == 200
            assert me.json()["email"] == "customer@example.com"

            login = client.post(
                "/api/v1/auth/login",
                json={"email": "customer@example.com", "password": "a-strong-test-password"},
            )
            assert login.status_code == 200

            forbidden = client.post(
                "/api/v1/admin/products",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "name": "Forbidden product",
                    "category": "Gifts",
                    "price": "100",
                    "image_url": "https://example.com/product.png",
                },
            )
            assert forbidden.status_code == 403
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(engine)
        engine.dispose()
