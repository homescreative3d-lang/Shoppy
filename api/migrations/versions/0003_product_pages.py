"""Product galleries, details, 3D shape and customer reviews."""
import sqlalchemy as sa
from alembic import op

from app.main import Review

revision = "0003_product_pages"
down_revision = "0002_experience"
branch_labels = None
depends_on = None

COLUMNS = [
    sa.Column("gallery", sa.JSON(), nullable=True),
    sa.Column("details", sa.JSON(), nullable=True),
    sa.Column("model_shape", sa.String(20), nullable=False, server_default="none"),
]


def upgrade() -> None:
    # 0001 builds tables from the current models, so a brand-new database already has all of this.
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns("products")}
    for column in COLUMNS:
        if column.name not in existing:
            op.add_column("products", column)
    Review.__table__.create(op.get_bind(), checkfirst=True)


def downgrade() -> None:
    op.drop_table("reviews")
    for column in COLUMNS:
        op.drop_column("products", column.name)
