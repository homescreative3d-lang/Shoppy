from __future__ import annotations

import enum
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from urllib.parse import urlparse
import math
import math

import jwt
from boto3 import client as boto_client
from botocore.config import Config
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from pwdlib import PasswordHash
from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, JSON, Numeric, String, Text, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_env: str = "development"
    database_url: str = "sqlite:///./shoppy-dev.db"
    jwt_secret: str = "development-only-change-this-secret"
    jwt_expire_minutes: int = 60
    cors_origins: str = "http://localhost:5173"
    admin_email: str = ""
    admin_password: str = ""
    s3_endpoint_url: str = Field(default="", validation_alias=AliasChoices("S3_ENDPOINT_URL", "AWS_ENDPOINT_URL_S3"))
    s3_region: str = Field(default="auto", validation_alias=AliasChoices("S3_REGION", "AWS_REGION"))
    s3_bucket: str = ""
    s3_access_key_id: str = Field(default="", validation_alias=AliasChoices("S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID"))
    s3_secret_access_key: str = Field(default="", validation_alias=AliasChoices("S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY"))
    s3_public_base_url: str = ""
    max_upload_bytes: int = 15 * 1024 * 1024


settings = Settings()
password_hash = PasswordHash.recommended()
database_url = settings.database_url
if database_url.startswith("postgres://"):
    database_url = "postgresql+psycopg://" + database_url.removeprefix("postgres://")
elif database_url.startswith("postgresql://"):
    database_url = "postgresql+psycopg://" + database_url.removeprefix("postgresql://")
engine = create_engine(database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Role(str, enum.Enum):
    customer = "customer"
    admin = "admin"


class OrderStatus(str, enum.Enum):
    new = "new"
    confirmed = "confirmed"
    preparing = "preparing"
    shipped = "shipped"
    delivered = "delivered"
    cancelled = "cancelled"


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(Enum(Role), default=Role.customer)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Product(Base):
    __tablename__ = "products"
    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(100), index=True)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    old_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), default=Decimal("0"))
    tag: Mapped[str | None] = mapped_column(String(80), nullable=True)
    image_url: Mapped[str] = mapped_column(Text)
    stock: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class DesignTemplate(Base):
    __tablename__ = "design_templates"
    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(180))
    product_id: Mapped[str | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True)
    overlay_key: Mapped[str] = mapped_column(Text)
    slot: Mapped[dict[str, float]] = mapped_column(JSON)
    width_mm: Mapped[int] = mapped_column(Integer, default=200)
    height_mm: Mapped[int] = mapped_column(Integer, default=200)
    published: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    order_number: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    customer_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(320), index=True)
    phone: Mapped[str] = mapped_column(String(30), default="")
    shipping_address: Mapped[dict[str, Any]] = mapped_column(JSON)
    status: Mapped[OrderStatus] = mapped_column(Enum(OrderStatus), default=OrderStatus.new, index=True)
    subtotal: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    items: Mapped[list[OrderItem]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[str | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name: Mapped[str] = mapped_column(String(180))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    quantity: Mapped[int] = mapped_column(Integer)
    personalisation_text: Mapped[str] = mapped_column(String(500), default="")
    template_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    template_name: Mapped[str] = mapped_column(String(180), default="")
    source_photo_key: Mapped[str] = mapped_column(Text, default="")
    print_artwork_key: Mapped[str] = mapped_column(Text, default="")
    preview_key: Mapped[str] = mapped_column(Text, default="")
    design_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    order: Mapped[Order] = relationship(back_populates="items")


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RoleUpdateIn(BaseModel):
    role: Role


class AdminUserOut(BaseModel):
    id: str
    email: EmailStr
    full_name: str
    role: Role
    is_active: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: EmailStr
    full_name: str
    role: Role


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=5000)
    category: str = Field(min_length=2, max_length=100)
    price: Decimal = Field(gt=0, le=Decimal("9999999"))
    old_price: Decimal | None = Field(default=None, gt=0)
    rating: Decimal = Field(default=Decimal("0"), ge=0, le=5)
    tag: str | None = Field(default=None, max_length=80)
    image_url: str = Field(min_length=8, max_length=2000)
    stock: int = Field(default=0, ge=0, le=100000)

    @field_validator("name", "category")
    @classmethod
    def nonblank_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("This field cannot be blank")
        return value.strip()

    @model_validator(mode="after")
    def compare_price_is_higher(self):
        if self.old_price is not None and self.old_price <= self.price:
            raise ValueError("Compare-at price must be higher than the selling price")
        return self

    @field_validator("image_url")
    @classmethod
    def valid_image_url(cls, value: str) -> str:
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("Image URL must be an absolute HTTP or HTTPS URL")
        return value


class ProductOut(ProductIn):
    model_config = ConfigDict(from_attributes=True)
    id: str
    is_active: bool


class TemplateIn(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    product_id: str | None = None
    overlay_key: str = Field(min_length=5, max_length=1000)
    slot: dict[str, float]
    width_mm: int = Field(ge=30, le=400)
    height_mm: int = Field(ge=30, le=400)
    published: bool = False

    @field_validator("name")
    @classmethod
    def nonblank_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Design name cannot be blank")
        return value.strip()

    @field_validator("slot")
    @classmethod
    def valid_slot(cls, slot: dict[str, float]) -> dict[str, float]:
        if set(slot) != {"x", "y", "width", "height"}:
            raise ValueError("slot must contain x, y, width and height")
        x, y, w, h = (float(slot[k]) for k in ("x", "y", "width", "height"))
        if not all(math.isfinite(v) for v in (x, y, w, h)) or min(x, y) < 0 or min(w, h) <= 0 or x + w > 100 or y + h > 100:
            raise ValueError("photo window must fit inside the frame (percentage coordinates)")
        return slot


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    product_id: str | None
    overlay_key: str
    slot: dict[str, float]
    width_mm: int
    height_mm: int
    published: bool
    version: int


class UploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=240)
    content_type: str
    size: int = Field(gt=0)


class OrderLineIn(BaseModel):
    product_id: str = Field(min_length=1, max_length=64)
    quantity: int = Field(ge=1, le=20)
    personalisation_text: str = Field(default="", max_length=500)
    template_id: str | None = None
    source_photo_key: str = Field(default="", max_length=1000)
    print_artwork_key: str = Field(default="", max_length=1000)
    preview_key: str = Field(default="", max_length=1000)
    design_metadata: dict[str, Any] = Field(default_factory=dict)


class OrderIn(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(default="", max_length=30)
    shipping_address: dict[str, Any]
    items: list[OrderLineIn] = Field(min_length=1, max_length=30)

    @field_validator("customer_name")
    @classmethod
    def nonblank_customer_name(cls, value: str) -> str:
        if len(value.strip()) < 2:
            raise ValueError("Customer name must contain at least two characters")
        return value.strip()

    @field_validator("phone")
    @classmethod
    def valid_phone(cls, value: str) -> str:
        digits = "".join(ch for ch in value if ch.isdigit())
        if value and not 10 <= len(digits) <= 15:
            raise ValueError("Phone number must contain 10–15 digits")
        return value

    @field_validator("shipping_address")
    @classmethod
    def valid_shipping_address(cls, address: dict[str, Any]) -> dict[str, Any]:
        line = str(address.get("address", "")).strip()
        if len(line) < 8 or len(line) > 1000:
            raise ValueError("A complete delivery address (8–1000 characters) is required")
        return {"address": line}

    @field_validator("items")
    @classmethod
    def unique_products(cls, items: list[OrderLineIn]) -> list[OrderLineIn]:
        ids = [item.product_id for item in items]
        if len(ids) != len(set(ids)):
            raise ValueError("Combine quantities for duplicate products")
        return items


class StatusIn(BaseModel):
    status: OrderStatus


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    product_id: str | None
    product_name: str
    unit_price: Decimal
    quantity: int
    personalisation_text: str
    template_id: str | None
    template_name: str
    source_photo_key: str
    print_artwork_key: str
    preview_key: str
    design_metadata: dict[str, Any]


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    order_number: str
    customer_name: str
    email: EmailStr
    phone: str
    shipping_address: dict[str, Any]
    status: OrderStatus
    subtotal: Decimal
    currency: str
    created_at: datetime
    items: list[OrderItemOut]


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def make_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": user.id, "role": user.role.value, "iat": now, "exp": now + timedelta(minutes=settings.jwt_expire_minutes)}, settings.jwt_secret, algorithm="HS256")


def bearer_user(authorization: str | None = __import__("fastapi").Header(default=None), db: Session = Depends(get_db)) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    try:
        payload = jwt.decode(authorization[7:], settings.jwt_secret, algorithms=["HS256"])
        user = db.get(User, payload.get("sub"))
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired access token")
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Account unavailable")
    if payload.get("role") != user.role.value:
        raise HTTPException(status_code=401, detail="Account permissions changed; please sign in again")
    return user


def admin_user(user: User = Depends(bearer_user)) -> User:
    if user.role != Role.admin:
        raise HTTPException(status_code=403, detail="Administrator access required")
    return user


def storage_client():
    if not all([settings.s3_bucket, settings.s3_access_key_id, settings.s3_secret_access_key]):
        raise HTTPException(status_code=503, detail="Private media storage is not configured")
    return boto_client("s3", endpoint_url=settings.s3_endpoint_url or None, region_name=settings.s3_region, aws_access_key_id=settings.s3_access_key_id, aws_secret_access_key=settings.s3_secret_access_key, config=Config(signature_version="s3v4", s3={"addressing_style": "path"}))


def template_public_url(key: str) -> str:
    if settings.s3_public_base_url:
        return settings.s3_public_base_url.rstrip("/") + "/" + key
    return ""


app = FastAPI(title="Shoppy API", version="1.0.0", description="Storefront, personalisation, order and admin APIs")
app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in settings.cors_origins.split(",") if x.strip()], allow_credentials=False, allow_methods=["*"], allow_headers=["*"])


@app.get("/healthz")
def healthz(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"status": "ok", "database": "connected"}


@app.post("/api/v1/auth/register", response_model=TokenOut, status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    user = User(email=email, full_name=data.full_name.strip(), password_hash=password_hash.hash(data.password), role=Role.customer)
    db.add(user); db.commit(); db.refresh(user)
    return TokenOut(access_token=make_token(user), user=user)


@app.post("/api/v1/auth/login", response_model=TokenOut)
def login(data: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not user.is_active or not password_hash.verify(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    return TokenOut(access_token=make_token(user), user=user)


@app.get("/api/v1/auth/me", response_model=UserOut)
def me(user: User = Depends(bearer_user)):
    return user


@app.get("/api/v1/admin/users", response_model=list[AdminUserOut])
def list_admin_users(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return list(db.scalars(select(User).order_by(User.created_at.desc())))


@app.patch("/api/v1/admin/users/{user_id}/role", response_model=AdminUserOut)
def update_user_role(user_id: str, data: RoleUpdateIn, db: Session = Depends(get_db), actor: User = Depends(admin_user)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == actor.id and data.role != Role.admin:
        raise HTTPException(status_code=400, detail="You cannot remove your own administrator role")
    if target.role == Role.admin and data.role != Role.admin:
        active_admins = len(list(db.scalars(select(User.id).where(User.role == Role.admin, User.is_active.is_(True)))))
        if active_admins <= 1:
            raise HTTPException(status_code=409, detail="At least one active administrator must remain")
    target.role = data.role
    db.commit()
    db.refresh(target)
    return target


@app.get("/api/v1/products", response_model=list[ProductOut])
def list_products(q: str = "", category: str = "", db: Session = Depends(get_db)):
    stmt = select(Product).where(Product.is_active.is_(True)).order_by(Product.created_at.desc())
    if category:
        stmt = stmt.where(Product.category == category)
    if q.strip():
        stmt = stmt.where(Product.name.ilike(f"%{q.strip()}%"))
    return list(db.scalars(stmt))


@app.post("/api/v1/admin/products", response_model=ProductOut, status_code=201)
def create_product(data: ProductIn, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    product = Product(**data.model_dump())
    db.add(product); db.commit(); db.refresh(product)
    return product


@app.patch("/api/v1/admin/products/{product_id}", response_model=ProductOut)
def update_product(product_id: str, data: ProductIn, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    product = db.get(Product, product_id)
    if not product: raise HTTPException(status_code=404, detail="Product not found")
    for key, value in data.model_dump().items(): setattr(product, key, value)
    db.commit(); db.refresh(product)
    return product


@app.delete("/api/v1/admin/products/{product_id}", status_code=204)
def delete_product(product_id: str, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    product = db.get(Product, product_id)
    if not product: raise HTTPException(status_code=404, detail="Product not found")
    product.is_active = False
    db.commit()


@app.post("/api/v1/media/upload-url")
def create_upload_url(data: UploadIn, user: User = Depends(bearer_user)):
    allowed = {"image/png", "image/jpeg", "image/webp"}
    if data.content_type not in allowed: raise HTTPException(status_code=415, detail="Only PNG, JPEG and WebP images are supported")
    if data.size > settings.max_upload_bytes: raise HTTPException(status_code=413, detail="Image exceeds the upload size limit")
    extension = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[data.content_type]
    key = f"users/{user.id}/{uuid.uuid4().hex}.{extension}"
    s3 = storage_client()
    url = s3.generate_presigned_url("put_object", Params={"Bucket": settings.s3_bucket, "Key": key, "ContentType": data.content_type}, ExpiresIn=600)
    return {"upload_url": url, "object_key": key, "expires_in": 600, "headers": {"Content-Type": data.content_type}}


@app.get("/api/v1/media/download-url")
def create_download_url(key: str = Query(min_length=8, max_length=1000), db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    if not key.startswith(f"users/{user.id}/") and user.role != Role.admin:
        is_published_template = db.scalar(select(DesignTemplate.id).where(DesignTemplate.overlay_key == key, DesignTemplate.published.is_(True)))
        if not is_published_template:
            raise HTTPException(status_code=403, detail="You cannot access this media object")
    s3 = storage_client()
    try:
        s3.head_object(Bucket=settings.s3_bucket, Key=key)
        url = s3.generate_presigned_url("get_object", Params={"Bucket": settings.s3_bucket, "Key": key}, ExpiresIn=600)
    except Exception:
        raise HTTPException(status_code=404, detail="Media object not found")
    return {"download_url": url, "expires_in": 600}




@app.post("/api/v1/admin/storage/initialize")
def initialize_private_storage(_: User = Depends(admin_user)):
    s3 = storage_client()
    try:
        s3.head_bucket(Bucket=settings.s3_bucket)
        created = False
    except Exception:
        try:
            s3.create_bucket(Bucket=settings.s3_bucket)
            created = True
        except Exception as exc:
            raise HTTPException(status_code=502, detail="Could not create or access the configured private media bucket") from exc
    try:
        s3.put_bucket_cors(
            Bucket=settings.s3_bucket,
            CORSConfiguration={
                "CORSRules": [{
                    "AllowedOrigins": ["https://shoppy-storefront.onrender.com", "http://localhost:5173"],
                    "AllowedMethods": ["GET", "PUT", "HEAD"],
                    "AllowedHeaders": ["*"],
                    "ExposeHeaders": ["ETag"],
                    "MaxAgeSeconds": 3600,
                }]
            },
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Bucket exists, but its browser CORS policy could not be configured") from exc
    return {"bucket": settings.s3_bucket, "access": "private", "created": created, "cors": "configured"}


@app.get("/api/v1/design-templates", response_model=list[TemplateOut])
def list_templates(product_id: str | None = None, db: Session = Depends(get_db)):
    stmt = select(DesignTemplate).where(DesignTemplate.published.is_(True))
    if product_id: stmt = stmt.where((DesignTemplate.product_id == product_id) | (DesignTemplate.product_id.is_(None)))
    return list(db.scalars(stmt.order_by(DesignTemplate.updated_at.desc())))


@app.get("/api/v1/admin/design-templates", response_model=list[TemplateOut])
def admin_templates(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return list(db.scalars(select(DesignTemplate).order_by(DesignTemplate.updated_at.desc())))


@app.post("/api/v1/admin/design-templates", response_model=TemplateOut, status_code=201)
def create_template(data: TemplateIn, db: Session = Depends(get_db), actor: User = Depends(admin_user)):
    if data.product_id and not db.get(Product, data.product_id): raise HTTPException(status_code=404, detail="Linked product not found")
    if not data.overlay_key.startswith(f"users/{actor.id}/"):
        raise HTTPException(status_code=403, detail="Frame artwork must be uploaded by this administrator")
    try:
        storage_client().head_object(Bucket=settings.s3_bucket, Key=data.overlay_key)
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded frame artwork could not be verified")
    item = DesignTemplate(**data.model_dump())
    db.add(item); db.commit(); db.refresh(item)
    return item


@app.put("/api/v1/admin/design-templates/{template_id}", response_model=TemplateOut)
def update_template(template_id: str, data: TemplateIn, db: Session = Depends(get_db), actor: User = Depends(admin_user)):
    item = db.get(DesignTemplate, template_id)
    if not item: raise HTTPException(status_code=404, detail="Design template not found")
    if data.product_id and not db.get(Product, data.product_id): raise HTTPException(status_code=404, detail="Linked product not found")
    if not data.overlay_key.startswith(f"users/{actor.id}/"):
        raise HTTPException(status_code=403, detail="Frame artwork must be uploaded by this administrator")
    try:
        storage_client().head_object(Bucket=settings.s3_bucket, Key=data.overlay_key)
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded frame artwork could not be verified")
    for key, value in data.model_dump().items(): setattr(item, key, value)
    item.version += 1
    db.commit(); db.refresh(item)
    return item


@app.delete("/api/v1/admin/design-templates/{template_id}", status_code=204)
def delete_template(template_id: str, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    item = db.get(DesignTemplate, template_id)
    if not item: raise HTTPException(status_code=404, detail="Design template not found")
    db.delete(item); db.commit()


@app.post("/api/v1/orders", response_model=OrderOut, status_code=201)
def create_order(data: OrderIn, db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    if data.email.lower() != user.email:
        raise HTTPException(status_code=403, detail="Order email must match the signed-in account")
    order_lines: list[OrderItem] = []
    total = Decimal("0.00")
    for line in data.items:
        product = db.scalar(select(Product).where(Product.id == line.product_id).with_for_update())
        if not product or not product.is_active: raise HTTPException(status_code=404, detail=f"Product {line.product_id} is unavailable")
        if product.stock < line.quantity: raise HTTPException(status_code=409, detail=f"Insufficient stock for {product.name}")
        template_name = ""
        if line.template_id:
            if not all((line.source_photo_key, line.print_artwork_key, line.preview_key)):
                raise HTTPException(status_code=400, detail="A personalised item requires its source photo, print artwork and preview")
            template = db.get(DesignTemplate, line.template_id)
            if not template or not template.published or template.product_id not in (None, product.id):
                raise HTTPException(status_code=400, detail=f"Design is not available for {product.name}")
            template_name = template.name
        for object_key in (line.source_photo_key, line.print_artwork_key, line.preview_key):
            if object_key:
                if not object_key.startswith(f"users/{user.id}/"):
                    raise HTTPException(status_code=403, detail="Order artwork must belong to your account")
                try:
                    storage_client().head_object(Bucket=settings.s3_bucket, Key=object_key)
                except Exception:
                    raise HTTPException(status_code=400, detail="One of the uploaded order images is missing or invalid")
        total += product.price * line.quantity
        order_lines.append(OrderItem(product_id=product.id, product_name=product.name, unit_price=product.price, quantity=line.quantity, personalisation_text=line.personalisation_text, template_id=line.template_id, template_name=template_name, source_photo_key=line.source_photo_key, print_artwork_key=line.print_artwork_key, preview_key=line.preview_key, design_metadata=line.design_metadata))
    order = Order(order_number="SH-" + uuid.uuid4().hex[:10].upper(), user_id=user.id, customer_name=data.customer_name, email=data.email.lower(), phone=data.phone, shipping_address=data.shipping_address, subtotal=total, items=order_lines)
    for line in data.items:
        product = db.get(Product, line.product_id)
        product.stock -= line.quantity
    db.add(order); db.commit(); db.refresh(order)
    return order


@app.get("/api/v1/orders", response_model=list[OrderOut])
def list_my_orders(email: EmailStr, db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    if user.role == Role.admin:
        return list(db.scalars(select(Order).order_by(Order.created_at.desc())))
    if str(email).lower() != user.email:
        raise HTTPException(status_code=403, detail="You can only view your own orders")
    return list(db.scalars(select(Order).where(Order.email == user.email).order_by(Order.created_at.desc())))


@app.get("/api/v1/admin/orders", response_model=list[OrderOut])
def admin_orders(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return list(db.scalars(select(Order).order_by(Order.created_at.desc())))


@app.patch("/api/v1/admin/orders/{order_id}/status", response_model=OrderOut)
def update_order_status(order_id: str, data: StatusIn, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    order = db.get(Order, order_id) or db.scalar(select(Order).where(Order.order_number == order_id))
    if not order: raise HTTPException(status_code=404, detail="Order not found")
    allowed_transitions = {
        OrderStatus.new: {OrderStatus.confirmed, OrderStatus.cancelled},
        OrderStatus.confirmed: {OrderStatus.preparing, OrderStatus.cancelled},
        OrderStatus.preparing: {OrderStatus.shipped, OrderStatus.cancelled},
        OrderStatus.shipped: {OrderStatus.delivered},
        OrderStatus.delivered: set(),
        OrderStatus.cancelled: set(),
    }
    if data.status != order.status and data.status not in allowed_transitions[order.status]:
        raise HTTPException(status_code=409, detail=f"Cannot move an order from {order.status.value} to {data.status.value}")
    if data.status == OrderStatus.cancelled and order.status != OrderStatus.cancelled:
        for item in order.items:
            if item.product_id:
                product = db.scalar(select(Product).where(Product.id == item.product_id).with_for_update())
                if product:
                    product.stock += item.quantity
    order.status = data.status
    db.commit(); db.refresh(order)
    return order


def bootstrap_admin() -> None:
    if not settings.admin_email or not settings.admin_password:
        return
    with SessionLocal() as db:
        email = settings.admin_email.lower()
        user = db.scalar(select(User).where(User.email == email))
        if len(settings.admin_password) < 12:
            raise RuntimeError("ADMIN_PASSWORD must be at least 12 characters. Use a strong unique password.")
        if user:
            user.role = Role.admin
            user.password_hash = password_hash.hash(settings.admin_password)
            user.is_active = True
            db.commit()
            return
        db.add(User(email=email, full_name="Shoppy Administrator", password_hash=password_hash.hash(settings.admin_password), role=Role.admin))
        db.commit()


@app.on_event("startup")
def startup() -> None:
    bootstrap_admin()
