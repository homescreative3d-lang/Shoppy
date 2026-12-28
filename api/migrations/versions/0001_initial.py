"""Initial Shoppy schema and starter catalogue."""
from datetime import datetime, timezone
from decimal import Decimal
from alembic import op
from app.main import Base, Product

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None

def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    if bind.execute(Product.__table__.select()).first() is None:
        now = datetime.now(timezone.utc)
        op.bulk_insert(Product.__table__, [
            {"id":"p1","name":"The Memory Frame","description":"A personalised photo frame made for your favourite moments.","category":"Photo frames","price":Decimal("899.00"),"old_price":Decimal("1199.00"),"rating":Decimal("4.90"),"tag":"Bestseller","image_url":"https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=900&q=85","stock":100,"is_active":True,"created_at":now,"updated_at":now},
            {"id":"p2","name":"A Little Love Box","description":"A curated gift box for someone special.","category":"Gift boxes","price":Decimal("1299.00"),"old_price":None,"rating":Decimal("4.80"),"tag":"Made for two","image_url":"https://images.unsplash.com/photo-1549465220-1a8b9238cd48?auto=format&fit=crop&w=900&q=85","stock":100,"is_active":True,"created_at":now,"updated_at":now},
            {"id":"p3","name":"Your Story, Illustrated","description":"Custom artwork inspired by your story.","category":"Custom art","price":Decimal("1499.00"),"old_price":Decimal("1799.00"),"rating":Decimal("5.00"),"tag":None,"image_url":"https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85","stock":100,"is_active":True,"created_at":now,"updated_at":now},
            {"id":"p4","name":"Moments in a Mug","description":"A photo gift for everyday memories.","category":"Photo gifts","price":Decimal("549.00"),"old_price":None,"rating":Decimal("4.70"),"tag":None,"image_url":"https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=85","stock":100,"is_active":True,"created_at":now,"updated_at":now},
        ])

def downgrade() -> None:
    Base.metadata.drop_all(bind=op.get_bind())
