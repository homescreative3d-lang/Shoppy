export type Product = {
  id: string
  name: string
  category: string
  price: number
  oldPrice?: number
  rating: number
  tag?: string
  image: string
}

export const products: Product[] = [
  {
    id: 'p1',
    name: 'The Memory Frame',
    category: 'Photo frames',
    price: 899,
    oldPrice: 1199,
    rating: 4.9,
    tag: 'Bestseller',
    image: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'p2',
    name: 'A Little Love Box',
    category: 'Gift boxes',
    price: 1299,
    rating: 4.8,
    tag: 'Made for two',
    image: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'p3',
    name: 'Your Story, Illustrated',
    category: 'Custom art',
    price: 1499,
    oldPrice: 1799,
    rating: 5.0,
    image: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'p4',
    name: 'Moments in a Mug',
    category: 'Photo gifts',
    price: 549,
    rating: 4.7,
    image: 'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=85',
  },
]

export const categories = ['All gifts', 'Photo frames', 'Gift boxes', 'Custom art', 'Photo gifts']
