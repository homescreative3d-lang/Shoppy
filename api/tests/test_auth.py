from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import Base, User, Role, app, get_db, make_token, password_hash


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

            with TestSession() as db:
                admin = User(
                    email="owner@example.com",
                    full_name="Store Owner",
                    password_hash=password_hash.hash("another-strong-admin-password"),
                    role=Role.admin,
                )
                db.add(admin)
                db.commit()
                db.refresh(admin)
                admin_token = make_token(admin)

            users = client.get("/api/v1/admin/users", headers={"Authorization": f"Bearer {admin_token}"})
            assert users.status_code == 200
            customer_id = next(row["id"] for row in users.json() if row["email"] == "customer@example.com")
            promoted = client.patch(
                f"/api/v1/admin/users/{customer_id}/role",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"role": "admin"},
            )
            assert promoted.status_code == 200
            assert promoted.json()["role"] == "admin"

            # The old customer token must be rejected after a role change.
            stale = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
            assert stale.status_code == 401

            new_login = client.post(
                "/api/v1/auth/login",
                json={"email": "customer@example.com", "password": "a-strong-test-password"},
            )
            assert new_login.status_code == 200
            assert new_login.json()["user"]["role"] == "admin"

            self_demotion = client.patch(
                f"/api/v1/admin/users/{admin.id}/role",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"role": "customer"},
            )
            assert self_demotion.status_code == 400
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(engine)
        engine.dispose()
