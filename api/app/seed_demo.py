"""Load clearly labelled sample products and frame designs.

    python -m app.seed_demo --site-url https://your-storefront.example
    python -m app.seed_demo --remove

Running it again updates samples and leaves everything else alone. Sample products cannot be ordered until an
administrator unticks "Sample product" on them.
"""
import argparse
from decimal import Decimal

from sqlalchemy import select

from app.main import DesignTemplate, Product, SessionLocal

PRODUCTS = [
    ("demo-jharokha", "Jharokha Photo Frame", "Photo frames", "1149", "1399", "New", "A scalloped window frame, inspired by Rajasthani balconies, around one favourite photo."),
    ("demo-trio", "Three Moments Frame", "Photo frames", "999", None, None, "Three small photos side by side. Good for siblings, trips and before-and-afters."),
    ("demo-mug", "Good Morning Name Mug", "Photo gifts", "449", "549", "Under ₹500", "A ceramic mug with their name on one side and a photo on the other."),
    ("demo-cushion", "Heart Photo Cushion", "Photo gifts", "699", None, None, "A soft square cushion with a photo printed inside a heart."),
    ("demo-rakhi", "Rakhi Memory Box", "Gift boxes", "849", "999", "Festive", "A rakhi, roli-chawal and a folded strip of childhood photos."),
    ("demo-diwali", "Diwali Diya Hamper", "Gift boxes", "1599", None, "Festive", "Hand-painted diyas, dry fruit and a card with your message."),
    ("demo-map", "Where We Met Print", "Custom art", "1299", "1499", None, "A paper-cut style map of the place your story started."),
    ("demo-pet", "Pet Portrait", "Custom art", "1199", None, "New", "Your dog or cat drawn in layered paper shapes, from one photo."),
]
VIEWS = [("", "Front"), ("-close", "Close-up"), ("-room", "At home")]
FLAT = {"demo-jharokha", "demo-trio", "demo-pet"}  # frames also get the 3D view
MORE = {
    "demo-jharokha": (["Scalloped window in a walnut finish", "Brass-look trim and corner flowers", "Fold-out stand at the back"], [("Size", "20 × 25 cm"), ("Material", "Engineered wood, metal trim")], ["Wedding", "Housewarming"], "Frame with your printed photo"),
    "demo-trio": (["Three photos in one frame", "White mount, oak finish", "Stands on a shelf"], [("Size", "30 × 15 cm"), ("Material", "Engineered wood, clear front")], ["Siblings", "Travel"], "Frame, three printed photos"),
    "demo-mug": (["Name on one side, photo on the other", "Holds 330 ml", "Print is sealed under the glaze"], [("Size", "8 × 9.5 cm"), ("Material", "Ceramic")], ["Birthday", "Office"], "One mug in a padded box"),
    "demo-cushion": (["Photo printed inside a heart", "Removable cover with a zip", "Filling included"], [("Size", "40 × 40 cm"), ("Material", "Polyester cover and fibre filling")], ["Anniversary", "Couples"], "Cushion cover and filler"),
    "demo-rakhi": (["Rakhi with roli and chawal", "Strip of four photos", "Name on the lid"], [("Size", "22 × 16 × 8 cm")], ["Raksha Bandhan", "Siblings"], "Rakhi, roli-chawal, photo strip, card"),
    "demo-diwali": (["Three hand-painted diyas", "Almonds and cashews", "Card with your message"], [("Size", "28 × 20 × 10 cm")], ["Diwali", "Family"], "Three diyas, dry fruit, card"),
    "demo-map": (["Any address in India", "Your own caption", "Wooden stand included"], [("Size", "A4"), ("Material", "300 gsm paper")], ["Anniversary", "Couples"], "Print and wooden stand"),
    "demo-pet": (["Drawn from one clear photo", "Black frame with a white mount", "Fold-out stand at the back"], [("Size", "20 × 25 cm")], ["Pets", "Birthday"], "Framed portrait"),
}
TEMPLATES = [
    ("demo-t-jharokha", "Jharokha window", "jharokha", 200, 250, [(20, 21, 60, 60, "rect")]),
    ("demo-t-marigold", "Marigold garland", "marigold", 200, 200, [(20, 20, 60, 60, "circle")]),
    ("demo-t-trio", "Three moments", "trio", 300, 150, [(5, 12, 27, 64, "rect"), (36.5, 12, 27, 64, "rect"), (68, 12, 27, 64, "rect")]),
    ("demo-t-hearts", "Two hearts", "hearts", 250, 200, [(8, 22, 40, 50, "heart"), (52, 22, 40, 50, "heart")]),
    ("demo-t-strip", "Photo booth strip", "strip", 100, 300, [(10, 4, 80, 20.5, "rounded"), (10, 26.5, 80, 20.5, "rounded"), (10, 49, 80, 20.5, "rounded"), (10, 71.5, 80, 20.5, "rounded")]),
]


def seed(site_url: str) -> int:
    added = 0
    with SessionLocal() as db:
        for pid, name, category, price, old, tag, text in PRODUCTS:
            known = db.get(Product, pid)
            if not known or known.is_demo:
                base = f"{site_url.rstrip('/')}/demo/products/{pid.removeprefix('demo-')}"
                image = base + ".webp"
                highlights, specs, tags, in_box = MORE[pid]
                shape = "panel" if pid in FLAT else "none"
                details = {"highlights": highlights, "specs": [{"name": n, "value": v} for n, v in specs], "tags": tags, "in_box": in_box, "making_days": 2, "delivery_days_min": 3, "delivery_days_max": 6}
                gallery = [{"url": f"{base}{suffix}.webp", "label": label, "angle": None} for suffix, label in VIEWS]
                gallery += [{"url": f"{site_url.rstrip('/')}/demo/products/turn/{pid.removeprefix('demo-')}-{turn:03d}.webp", "label": "", "angle": turn} for turn in range(0, 360, 30)]
                if known:  # an older sample: bring its pictures and details up to date
                    known.image_url, known.gallery, known.details, known.model_shape = image, gallery, details, shape
                    continue
                db.add(Product(id=pid, name=name, description=text, category=category, price=Decimal(price), old_price=Decimal(old) if old else None, tag=tag, image_url=image, stock=25, is_demo=True, gallery=gallery, details=details, model_shape=shape))
                added += 1
        for tid, name, art, width, height, windows in TEMPLATES:
            if not db.get(DesignTemplate, tid):
                slots = [dict(zip(("x", "y", "width", "height", "shape"), w)) for w in windows]
                first = {k: v for k, v in slots[0].items() if k != "shape"}
                db.add(DesignTemplate(id=tid, name=name, overlay_key=f"demo/templates/{art}.svg", slot=first, slots=slots, width_mm=width, height_mm=height, published=True))
                added += 1
        db.commit()
    return added


def remove() -> int:
    """Hide sample products that are still marked as samples, and delete the sample designs."""
    with SessionLocal() as db:
        products = list(db.scalars(select(Product).where(Product.is_demo.is_(True), Product.is_active.is_(True))))
        templates = [t for t in (db.get(DesignTemplate, row[0]) for row in TEMPLATES) if t]
        for product in products:
            product.is_active = False
        for template in templates:
            db.delete(template)
        db.commit()
        return len(products) + len(templates)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--site-url", help="Storefront address that serves the sample pictures")
    parser.add_argument("--remove", action="store_true", help="Take the samples off the storefront")
    args = parser.parse_args()
    if args.remove:
        print(f"Removed {remove()} samples")
    elif args.site_url and args.site_url.startswith(("http://", "https://")):
        print(f"Added {seed(args.site_url)} samples")
    else:
        parser.error("--site-url must be a full http(s) address")
