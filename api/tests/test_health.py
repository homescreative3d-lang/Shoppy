from fastapi.testclient import TestClient
from app.main import app

def test_health_endpoint_is_registered():
    paths = {route.path for route in app.routes}
    assert "/healthz" in paths
    assert "/api/v1/auth/login" in paths
    assert "/api/v1/design-templates" in paths
