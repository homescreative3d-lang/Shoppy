import type { ApiProduct, Picture, ProductDetails } from '../lib/api'

export type Product = {
  id: string; name: string; description: string; category: string
  price: number; oldPrice?: number; rating: number; tag?: string
  image: string; stock: number; isDemo: boolean
  gallery: Picture[]; details: ProductDetails; modelShape: NonNullable<ApiProduct['model_shape']>
  reviewAverage: number | null; reviewCount: number
}

export const noDetails: ProductDetails = { highlights: [], specs: [], tags: [], in_box: '', care: '', returns: '', making_days: null, delivery_days_min: null, delivery_days_max: null }

export const toProduct = (p: ApiProduct): Product => ({
  id: p.id, name: p.name, description: p.description, category: p.category, price: Number(p.price),
  oldPrice: p.old_price == null ? undefined : Number(p.old_price), rating: Number(p.rating),
  tag: p.tag ?? undefined, image: p.image_url, stock: p.stock, isDemo: p.is_demo ?? false,
  gallery: p.gallery ?? [], details: { ...noDetails, ...p.details }, modelShape: p.model_shape ?? 'none', reviewAverage: p.review_average ?? null, reviewCount: p.review_count ?? 0,
})

const sample = (art: string, name: string, category: string, price: number, description: string, tag?: string, oldPrice?: number): Product =>
  ({ id: 'demo-' + art, name, category, price, oldPrice, description, tag, rating: 0, image: `/demo/products/${art}.webp`, stock: 25, isDemo: true,
    gallery: [...[['', 'Front'], ['-close', 'Close-up'], ['-room', 'At home']].map(([view, label]) => ({ url: `/demo/products/${art}${view}.webp`, label, angle: null })), ...Array.from({ length: 12 }, (_, i) => ({ url: `/demo/products/turn/${art}-${String(i * 30).padStart(3, '0')}.webp`, label: '', angle: i * 30 }))],
    details: noDetails, modelShape: ['jharokha', 'trio', 'pet'].includes(art) ? 'panel' : 'none', reviewAverage: null, reviewCount: 0 })

/** Shown only while the catalogue is loading or unreachable. Mirrors api/app/seed_demo.py. */
export const sampleProducts: Product[] = [
  sample('jharokha', 'Jharokha Photo Frame', 'Photo frames', 1149, 'A scalloped window frame, inspired by Rajasthani balconies, around one favourite photo.', 'New', 1399),
  sample('mug', 'Good Morning Name Mug', 'Photo gifts', 449, 'A ceramic mug with their name on one side and a photo on the other.', 'Under ₹500', 549),
  sample('rakhi', 'Rakhi Memory Box', 'Gift boxes', 849, 'A rakhi, roli-chawal and a folded strip of childhood photos.', 'Festive', 999),
  sample('trio', 'Three Moments Frame', 'Photo frames', 999, 'Three small photos side by side. Good for siblings, trips and before-and-afters.'),
  sample('cushion', 'Heart Photo Cushion', 'Photo gifts', 699, 'A soft square cushion with a photo printed inside a heart.'),
  sample('diwali', 'Diwali Diya Hamper', 'Gift boxes', 1599, 'Hand-painted diyas, dry fruit and a card with your message.', 'Festive'),
  sample('map', 'Where We Met Print', 'Custom art', 1299, 'A paper-cut style map of the place your story started.', undefined, 1499),
  sample('pet', 'Pet Portrait', 'Custom art', 1199, 'Your dog or cat drawn in layered paper shapes, from one photo.', 'New'),
]
