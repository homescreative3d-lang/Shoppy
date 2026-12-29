"""Sample products, multi-photo templates, payments and tracking."""
import sqlalchemy as sa
from alembic import op

revision = "0002_experience"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

COLUMNS = {
    "products": [sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.false())],
    "design_templates": [sa.Column("slots", sa.JSON(), nullable=True)],
    "orders": [
        sa.Column("payment_status", sa.String(20), nullable=False, server_default="unpaid"),
        sa.Column("payment_order_id", sa.String(64), nullable=False, server_default=""),
        sa.Column("payment_id", sa.String(64), nullable=False, server_default=""),
        sa.Column("courier", sa.String(80), nullable=False, server_default=""),
        sa.Column("tracking_number", sa.String(80), nullable=False, server_default=""),
    ],
}


def upgrade() -> None:
    # 0001 builds tables from the current models, so a brand-new database already has these columns.
    inspector = sa.inspect(op.get_bind())
    for table, columns in COLUMNS.items():
        existing = {column["name"] for column in inspector.get_columns(table)}
        for column in columns:
            if column.name not in existing:
                op.add_column(table, column)
    if "ix_orders_payment_order_id" not in {index["name"] for index in inspector.get_indexes("orders")}:
        op.create_index("ix_orders_payment_order_id", "orders", ["payment_order_id"])


def downgrade() -> None:
    op.drop_index("ix_orders_payment_order_id", table_name="orders")
    for table, columns in COLUMNS.items():
        for column in columns:
            op.drop_column(table, column.name)
