from __future__ import annotations

import enum
import hashlib
import hmac
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Any, Literal
from urllib.parse import urlparse
import math

import httpx
import jwt
from boto3 import client as boto_client
from botocore.config import Config
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, StringConstraints, ValidationInfo, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from pwdlib import PasswordHash
from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint, create_engine, false, func, select
from sqlalchemy.exc import IntegrityError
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
    # Online payment stays switched off until both Razorpay keys are present.
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    # Comma-separated PIN prefixes the store delivers to, e.g. "46,11,4000". Blank means all of India.
    serviceable_pin_prefixes: str = ""
    seed_demo_on_startup: bool = False
    seed_demo_site_url: str = ""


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
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    gallery: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    details: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    model_shape: Mapped[str] = mapped_column(String(20), default="none", server_default="none")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class DesignTemplate(Base):
    __tablename__ = "design_templates"
    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(180))
    product_id: Mapped[str | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"), nullable=True, index=True)
    overlay_key: Mapped[str] = mapped_column(Text)
    slot: Mapped[dict[str, float]] = mapped_column(JSON)  # first window; kept for older clients
    slots: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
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
    payment_status: Mapped[str] = mapped_column(String(20), default="unpaid", server_default="unpaid")
    payment_order_id: Mapped[str] = mapped_column(String(64), default="", server_default="", index=True)
    payment_id: Mapped[str] = mapped_column(String(64), default="", server_default="")
    courier: Mapped[str] = mapped_column(String(80), default="", server_default="")
    tracking_number: Mapped[str] = mapped_column(String(80), default="", server_default="")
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


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("product_id", "user_id", name="uq_reviews_product_user"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    author_name: Mapped[str] = mapped_column(String(60))
    rating: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(120), default="")
    text: Mapped[str] = mapped_column(Text, default="")
    reply: Mapped[str] = mapped_column(Text, default="")
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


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


def absolute_image_url(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Image URL must be an absolute HTTP or HTTPS URL")
    return value


ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
TagText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class PictureIn(BaseModel):
    url: str = Field(min_length=8, max_length=2000)
    label: str = Field(default="", max_length=60)
    angle: int | None = Field(default=None, ge=0, le=359)  # degrees round the product, for the turning view

    _url = field_validator("url")(absolute_image_url)


class SpecIn(BaseModel):
    name: ShortText
    value: ShortText


class DetailsIn(BaseModel):
    highlights: list[ShortText] = Field(default_factory=list, max_length=8)
    specs: list[SpecIn] = Field(default_factory=list, max_length=20)
    tags: list[TagText] = Field(default_factory=list, max_length=12)
    in_box: str = Field(default="", max_length=1000)
    care: str = Field(default="", max_length=1000)
    returns: str = Field(default="", max_length=1000)
    making_days: int | None = Field(default=None, ge=0, le=60)
    delivery_days_min: int | None = Field(default=None, ge=0, le=60)
    delivery_days_max: int | None = Field(default=None, ge=0, le=60)

    @model_validator(mode="after")
    def delivery_range(self):
        if (self.delivery_days_min is None) != (self.delivery_days_max is None):
            raise ValueError("Fill in both the shortest and longest delivery time, or neither")
        if self.delivery_days_min is not None and self.delivery_days_max < self.delivery_days_min:
            raise ValueError("The longest delivery time must not be less than the shortest")
        return self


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
    is_demo: bool = False
    gallery: list[PictureIn] = Field(default_factory=list, max_length=36)
    details: DetailsIn = Field(default_factory=DetailsIn)
    # How the storefront builds a 3D model from the first picture.
    model_shape: Literal["none", "panel", "box", "cushion", "relief"] = "none"

    @field_validator("gallery", "details", mode="before")
    @classmethod
    def empty_when_missing(cls, value: Any, info: ValidationInfo) -> Any:
        return ([] if info.field_name == "gallery" else {}) if value is None else value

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

    _image_url = field_validator("image_url")(absolute_image_url)


class ProductOut(ProductIn):
    model_config = ConfigDict(from_attributes=True)
    id: str
    is_active: bool
    review_average: float | None = None
    review_count: int = 0


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str = Field(default="", max_length=120)
    text: str = Field(default="", max_length=2000)


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    product_id: str
    author_name: str
    rating: int
    title: str
    text: str
    reply: str
    created_at: datetime


class AdminReviewOut(ReviewOut):
    hidden: bool
    product_name: str = ""


class ReviewModerationIn(BaseModel):
    hidden: bool
    reply: str = Field(default="", max_length=2000)


def is_builtin_artwork(key: str) -> bool:
    """Frame artwork that ships with the storefront instead of living in private storage."""
    return re.fullmatch(r"demo/templates/[a-z0-9-]+\.svg", key) is not None


class SlotIn(BaseModel):
    x: float = Field(ge=0, le=100, allow_inf_nan=False)
    y: float = Field(ge=0, le=100, allow_inf_nan=False)
    width: float = Field(gt=0, le=100, allow_inf_nan=False)
    height: float = Field(gt=0, le=100, allow_inf_nan=False)
    shape: Literal["rect", "rounded", "circle", "heart"] = "rect"

    @model_validator(mode="after")
    def inside_frame(self):
        if self.x + self.width > 100.001 or self.y + self.height > 100.001:
            raise ValueError("photo window must fit inside the frame (percentage coordinates)")
        return self


class TemplateIn(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    product_id: str | None = None
    overlay_key: str = Field(min_length=5, max_length=1000)
    slot: dict[str, float]
    slots: list[SlotIn] | None = Field(default=None, min_length=1, max_length=9)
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

    @model_validator(mode="after")
    def slot_matches_first_window(self):
        if self.slots:
            first = self.slots[0]
            self.slot = {"x": first.x, "y": first.y, "width": first.width, "height": first.height}
        return self


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    product_id: str | None
    overlay_key: str
    slot: dict[str, float]
    slots: list[SlotIn] | None = None
    width_mm: int
    height_mm: int
    published: bool
    version: int


class UploadIn(BaseModel):
    filename: str = Field(min_length=1, max_length=240)
    content_type: str
    size: int = Field(gt=0)


INDIAN_STATES = {
    "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
    "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep",
    "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry",
    "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
    "West Bengal",
}


def valid_pincode(value: str) -> bool:
    return re.fullmatch(r"[1-9][0-9]{5}", value) is not None


def pincode_serviceable(value: str) -> bool:
    prefixes = [x.strip() for x in settings.serviceable_pin_prefixes.split(",") if x.strip()]
    return not prefixes or value.startswith(tuple(prefixes))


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
    phone: str = Field(max_length=30)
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
        digits = re.sub(r"[\s()-]", "", value)
        match = re.fullmatch(r"(?:\+?91|0)?([6-9]\d{9})", digits)
        if not match:
            raise ValueError("Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9")
        return "+91" + match.group(1)

    @field_validator("shipping_address")
    @classmethod
    def valid_shipping_address(cls, address: dict[str, Any]) -> dict[str, Any]:
        cleaned = {key: str(address.get(key, "")).strip() for key in ("address", "city", "state", "pincode")}
        if not 8 <= len(cleaned["address"]) <= 1000:
            raise ValueError("A complete delivery address (8–1000 characters) is required")
        if not 2 <= len(cleaned["city"]) <= 80:
            raise ValueError("Enter the delivery city or town")
        if cleaned["state"] not in INDIAN_STATES:
            raise ValueError("Choose a state or union territory in India")
        if not valid_pincode(cleaned["pincode"]):
            raise ValueError("Enter a valid 6-digit PIN code")
        return cleaned

    @field_validator("items")
    @classmethod
    def unique_products(cls, items: list[OrderLineIn]) -> list[OrderLineIn]:
        # The same product may repeat only when each line carries different artwork or text.
        ids = [(item.product_id, item.print_artwork_key, item.personalisation_text) for item in items]
        if len(ids) != len(set(ids)):
            raise ValueError("Combine quantities for duplicate products")
        return items


class StatusIn(BaseModel):
    status: OrderStatus
    courier: str = Field(default="", max_length=80)
    tracking_number: str = Field(default="", max_length=80)


class PaymentVerifyIn(BaseModel):
    razorpay_order_id: str = Field(min_length=1, max_length=64)
    razorpay_payment_id: str = Field(min_length=1, max_length=64)
    razorpay_signature: str = Field(min_length=1, max_length=256)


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
    payment_status: str
    courier: str
    tracking_number: str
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


def bearer_user(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> User:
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
    scores = {row[0]: (round(float(row[1]), 1), row[2]) for row in db.execute(
        select(Review.product_id, func.avg(Review.rating), func.count()).where(Review.hidden.is_(False)).group_by(Review.product_id))}
    return [with_score(product, scores.get(product.id)) for product in db.scalars(stmt)]


def with_score(product: Product, score: tuple[float, int] | None) -> ProductOut:
    out = ProductOut.model_validate(product)
    if score:
        out.review_average, out.review_count = score
    return out


def bought_and_delivered(db: Session, user: User, product_id: str) -> bool:
    return db.scalar(select(OrderItem.id).join(Order).where(Order.user_id == user.id, Order.status == OrderStatus.delivered, OrderItem.product_id == product_id).limit(1)) is not None


@app.get("/api/v1/products/{product_id}/reviews", response_model=list[ReviewOut])
def product_reviews(product_id: str, db: Session = Depends(get_db)):
    return list(db.scalars(select(Review).where(Review.product_id == product_id, Review.hidden.is_(False)).order_by(Review.created_at.desc()).limit(200)))


@app.get("/api/v1/products/{product_id}/my-review")
def my_review(product_id: str, db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    mine = db.scalar(select(Review).where(Review.product_id == product_id, Review.user_id == user.id))
    return {"can_review": bought_and_delivered(db, user, product_id), "review": ReviewOut.model_validate(mine) if mine else None}


@app.put("/api/v1/products/{product_id}/my-review", response_model=ReviewOut)
def save_review(product_id: str, data: ReviewIn, db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    if not bought_and_delivered(db, user, product_id):
        raise HTTPException(status_code=403, detail="You can review this once your order has been delivered")
    review = db.scalar(select(Review).where(Review.product_id == product_id, Review.user_id == user.id))
    if not review:
        review = Review(product_id=product_id, user_id=user.id, author_name=user.full_name.split()[0][:60])
        db.add(review)
    review.rating, review.title, review.text = data.rating, data.title.strip(), data.text.strip()
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(status_code=409, detail="Your review was already saved")
    db.refresh(review)
    return review


@app.get("/api/v1/admin/reviews", response_model=list[AdminReviewOut])
def admin_reviews(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    rows = db.execute(select(Review, Product.name).join(Product, Product.id == Review.product_id).order_by(Review.created_at.desc()))
    return [AdminReviewOut.model_validate(review).model_copy(update={"product_name": name}) for review, name in rows]


@app.patch("/api/v1/admin/reviews/{review_id}", response_model=AdminReviewOut)
def moderate_review(review_id: str, data: ReviewModerationIn, db: Session = Depends(get_db), _: User = Depends(admin_user)):
    review = db.get(Review, review_id)
    if not review: raise HTTPException(status_code=404, detail="Review not found")
    review.hidden, review.reply = data.hidden, data.reply.strip()
    db.commit(); db.refresh(review)
    return AdminReviewOut.model_validate(review).model_copy(update={"product_name": db.get(Product, review.product_id).name})


IMAGE_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}


@app.post("/api/v1/admin/product-images")
def create_product_image_upload(data: UploadIn, _: User = Depends(admin_user)):
    if data.content_type not in IMAGE_TYPES: raise HTTPException(status_code=415, detail="Only PNG, JPEG and WebP images are supported")
    if data.size > settings.max_upload_bytes: raise HTTPException(status_code=413, detail="Image exceeds the upload size limit")
    name = f"{uuid.uuid4().hex}.{IMAGE_TYPES[data.content_type]}"
    url = storage_client().generate_presigned_url("put_object", Params={"Bucket": settings.s3_bucket, "Key": "products/" + name, "ContentType": data.content_type}, ExpiresIn=600)
    return {"upload_url": url, "path": "/api/v1/product-images/" + name, "headers": {"Content-Type": data.content_type}}


@app.get("/api/v1/product-images/{name}")
def product_image(name: str):
    """Public product pictures. The bucket stays private; only the products/ folder is reachable, and names never change."""
    if not re.fullmatch(r"[0-9a-f]{32}\.(png|jpg|webp)", name):
        raise HTTPException(status_code=404, detail="Picture not found")
    s3 = storage_client()
    try:
        body = s3.get_object(Bucket=settings.s3_bucket, Key="products/" + name)["Body"].read()
    except Exception:
        raise HTTPException(status_code=404, detail="Picture not found")
    media_type = {extension: kind for kind, extension in IMAGE_TYPES.items()}[name.rsplit(".", 1)[1]]
    return Response(body, media_type=media_type, headers={"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})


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


@app.get("/api/v1/design-templates/{template_id}/artwork-url")
def published_artwork_url(template_id: str, db: Session = Depends(get_db)):
    """Lets shoppers try a published design before they sign in."""
    item = db.get(DesignTemplate, template_id)
    if not item or not item.published:
        raise HTTPException(status_code=404, detail="Design template not found")
    if is_builtin_artwork(item.overlay_key):
        raise HTTPException(status_code=400, detail="Built-in artwork is served by the storefront")
    url = storage_client().generate_presigned_url("get_object", Params={"Bucket": settings.s3_bucket, "Key": item.overlay_key}, ExpiresIn=600)
    return {"download_url": url, "expires_in": 600}


def verify_overlay(key: str, actor: User) -> None:
    if is_builtin_artwork(key):
        return
    if not key.startswith(f"users/{actor.id}/"):
        raise HTTPException(status_code=403, detail="Frame artwork must be uploaded by this administrator")
    s3 = storage_client()
    try:
        s3.head_object(Bucket=settings.s3_bucket, Key=key)
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded frame artwork could not be verified")


@app.get("/api/v1/admin/design-templates", response_model=list[TemplateOut])
def admin_templates(db: Session = Depends(get_db), _: User = Depends(admin_user)):
    return list(db.scalars(select(DesignTemplate).order_by(DesignTemplate.updated_at.desc())))


@app.post("/api/v1/admin/design-templates", response_model=TemplateOut, status_code=201)
def create_template(data: TemplateIn, db: Session = Depends(get_db), actor: User = Depends(admin_user)):
    if data.product_id and not db.get(Product, data.product_id): raise HTTPException(status_code=404, detail="Linked product not found")
    verify_overlay(data.overlay_key, actor)
    item = DesignTemplate(**data.model_dump())
    db.add(item); db.commit(); db.refresh(item)
    return item


@app.put("/api/v1/admin/design-templates/{template_id}", response_model=TemplateOut)
def update_template(template_id: str, data: TemplateIn, db: Session = Depends(get_db), actor: User = Depends(admin_user)):
    item = db.get(DesignTemplate, template_id)
    if not item: raise HTTPException(status_code=404, detail="Design template not found")
    if data.product_id and not db.get(Product, data.product_id): raise HTTPException(status_code=404, detail="Linked product not found")
    if data.overlay_key != item.overlay_key:
        verify_overlay(data.overlay_key, actor)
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
    if not pincode_serviceable(data.shipping_address["pincode"]):
        raise HTTPException(status_code=409, detail="We don't deliver to this PIN code yet")
    order_lines: list[OrderItem] = []
    wanted: dict[str, int] = {}
    total = Decimal("0.00")
    for line in data.items:
        product = db.scalar(select(Product).where(Product.id == line.product_id).with_for_update())
        if not product or not product.is_active: raise HTTPException(status_code=404, detail=f"Product {line.product_id} is unavailable")
        if product.is_demo: raise HTTPException(status_code=409, detail=f"{product.name} is a sample and can't be ordered")
        wanted[product.id] = wanted.get(product.id, 0) + line.quantity
        if product.stock < wanted[product.id]: raise HTTPException(status_code=409, detail=f"Insufficient stock for {product.name}")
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


@app.get("/api/v1/store/config")
def store_config():
    return {"payments_enabled": bool(settings.razorpay_key_id and settings.razorpay_key_secret), "payment_provider": "razorpay", "currency": "INR"}


@app.get("/api/v1/store/pincode/{pincode}")
def check_pincode(pincode: str):
    if not valid_pincode(pincode):
        raise HTTPException(status_code=422, detail="Enter a valid 6-digit PIN code")
    return {"pincode": pincode, "serviceable": pincode_serviceable(pincode)}


def require_payments() -> None:
    if not settings.razorpay_key_id or not settings.razorpay_key_secret:
        raise HTTPException(status_code=503, detail="Online payment is not switched on yet")


@app.post("/api/v1/orders/{order_id}/payment")
def start_payment(order_id: str, db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    require_payments()
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id).with_for_update())
    if not order: raise HTTPException(status_code=404, detail="Order not found")
    if order.payment_status == "paid": raise HTTPException(status_code=409, detail="This order is already paid")
    if order.status == OrderStatus.cancelled: raise HTTPException(status_code=409, detail="This order was cancelled")
    amount = int(order.subtotal * 100)
    if not order.payment_order_id:
        try:
            response = httpx.post(
                "https://api.razorpay.com/v1/orders",
                auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                json={"amount": amount, "currency": order.currency, "receipt": order.order_number},
                timeout=15,
            )
            response.raise_for_status()
            order.payment_order_id = response.json()["id"]
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise HTTPException(status_code=502, detail="The payment service did not respond. Your order is saved; try paying again.") from exc
        db.commit()
    return {"key_id": settings.razorpay_key_id, "razorpay_order_id": order.payment_order_id, "amount": amount, "currency": order.currency}


def signature_matches(message: bytes, signature: str, secret: str) -> bool:
    expected = hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected.encode(), signature.encode())


@app.post("/api/v1/orders/{order_id}/payment/verify", response_model=OrderOut)
def verify_payment(order_id: str, data: PaymentVerifyIn, db: Session = Depends(get_db), user: User = Depends(bearer_user)):
    require_payments()
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id).with_for_update())
    if not order: raise HTTPException(status_code=404, detail="Order not found")
    message = f"{order.payment_order_id}|{data.razorpay_payment_id}".encode()
    if not order.payment_order_id or data.razorpay_order_id != order.payment_order_id or not signature_matches(message, data.razorpay_signature, settings.razorpay_key_secret):
        raise HTTPException(status_code=400, detail="Payment could not be verified")
    order.payment_status = "paid"
    order.payment_id = data.razorpay_payment_id
    db.commit(); db.refresh(order)
    return order


@app.post("/api/v1/payments/razorpay/webhook")
async def razorpay_webhook(request: Request, x_razorpay_signature: str = Header(default=""), db: Session = Depends(get_db)):
    """Records captured payments even when the shopper closes the browser before returning."""
    if not settings.razorpay_webhook_secret:
        raise HTTPException(status_code=503, detail="Payment webhook is not configured")
    body = await request.body()
    if not signature_matches(body, x_razorpay_signature, settings.razorpay_webhook_secret):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    try:
        event = json.loads(body)
        payment = event["payload"]["payment"]["entity"] if event.get("event") in ("payment.captured", "order.paid") else None
        details = (payment["order_id"], payment["id"], payment["amount"], payment["currency"]) if payment else None
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(status_code=400, detail="Unreadable webhook")
    if details and details[0]:
        order = db.scalar(select(Order).where(Order.payment_order_id == details[0]))
        if order and details[2:] == (int(order.subtotal * 100), order.currency):
            order.payment_status = "paid"
            order.payment_id = details[1]
            db.commit()
    return {"status": "ok"}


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
    if data.status == OrderStatus.shipped:
        order.courier = data.courier.strip() or order.courier
        order.tracking_number = data.tracking_number.strip() or order.tracking_number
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
    if settings.seed_demo_on_startup:
        if not settings.seed_demo_site_url.startswith(("http://", "https://")):
            raise RuntimeError("SEED_DEMO_SITE_URL must be a full http(s) storefront URL.")
        from app.seed_demo import seed
        seed(settings.seed_demo_site_url)
