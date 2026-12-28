import { useMemo, useState } from 'react'
import {
  ArrowRight, Search, ShoppingBag, Heart, Menu, X, Sparkles,
  Package, LayoutDashboard, ShoppingCart, Users, Settings, Plus,
  Star, SlidersHorizontal, Gift, Camera, ChevronRight,
  ImagePlus, ChartNoAxesCombined, CircleUserRound, Minus, Trash2,
} from 'lucide-react'
import { categories, products, type Product } from './data/products'

type View = 'store' | 'admin'

function App() {
  const [view, setView] = useState<View>('store')
  const [activeCategory, setActiveCategory] = useState('All gifts')
  const [query, setQuery] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [isBagOpen, setIsBagOpen] = useState(false)
  const [wishlist, setWishlist] = useState<string[]>([])

  const cartCount = Object.values(cart).reduce((sum, count) => sum + count, 0)
  const cartItems = products.filter((product) => cart[product.id])
  const subtotal = cartItems.reduce((sum, product) => sum + product.price * cart[product.id], 0)
  const visibleProducts = useMemo(() => products.filter((product) => {
    const matchesCategory = activeCategory === 'All gifts' || product.category === activeCategory
    const matchesQuery = `${product.name} ${product.category}`.toLowerCase().includes(query.toLowerCase())
    return matchesCategory && matchesQuery
  }), [activeCategory, query])

  const changeQuantity = (productId: string, delta: number) => {
    setCart((current) => {
      const next = (current[productId] ?? 0) + delta
      const updated = { ...current }
      if (next <= 0) delete updated[productId]
      else updated[productId] = next
      return updated
    })
  }

  const toggleWishlist = (productId: string) => {
    setWishlist((current) => current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId])
  }

  const addToCart = (product: Product) => {
    setCart((current) => ({ ...current, [product.id]: (current[product.id] ?? 0) + 1 }))
    setNotice(`${product.name} added to your bag`)
    window.setTimeout(() => setNotice(''), 2400)
  }

  return (
    <div className="app-shell">
      <div className="announcement"><Sparkles size={14} /> A little more personal. A lot more memorable. <span>Explore the collection <ArrowRight size={13} /></span></div>
      <header className="site-header">
        <button className="icon-button mobile-menu-trigger" aria-label="Open menu" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>{mobileMenuOpen ? <X /> : <Menu />}</button>
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setView('store') }}><span className="brand-mark">s.</span><span>shoppy<span className="brand-dot">.</span><small>GIFTS MADE PERSONAL</small></span></a>
        <nav className={mobileMenuOpen ? 'main-nav is-open' : 'main-nav'}>
          <a href="#shop" onClick={() => { setView('store'); setMobileMenuOpen(false) }}>Shop all</a>
          <a href="#shop" onClick={() => { setActiveCategory('Photo frames'); setView('store'); setMobileMenuOpen(false) }}>Photo frames</a>
          <a href="#personalise" onClick={() => setMobileMenuOpen(false)}>Personalise it</a>
          <a href="#story" onClick={() => setMobileMenuOpen(false)}>Our story</a>
        </nav>
        <div className="header-actions">
          <label className="header-search"><Search size={17} /><input aria-label="Search gifts" placeholder="Find something lovely..." value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <button className="icon-button" aria-label="Wishlist"><Heart /></button>
          <button className="icon-button bag-button" aria-label={`Shopping bag, ${cartCount} items`} onClick={() => setIsBagOpen(true)}><ShoppingBag /><span>{cartCount}</span></button>
          <button className="admin-switch" onClick={() => setView(view === 'store' ? 'admin' : 'store')}>{view === 'store' ? 'Admin' : 'Store'} <ArrowRight size={14} /></button>
        </div>
      </header>

      {view === 'store' ? (
        <main>
          <section className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><span /> LITTLE THOUGHTS, BIG FEELINGS</div>
              <h1>Gifts for every<br /><em>corner of your heart.</em></h1>
              <p>From tiny surprises to unforgettable keepsakes, build a gift that says what words sometimes can't.</p>
              <div className="hero-actions"><a className="button button-dark" href="#curated">Explore gift boxes <ArrowRight size={17} /></a><a className="text-link" href="#personalise">Build your own <ChevronRight size={16} /></a></div>
              <div className="hero-proof"><div className="avatar-stack"><span>♡</span><span>✿</span><span>✦</span></div><div><strong>Thoughtfully picked. Beautifully packed.</strong><small>A little joy, delivered to their door</small></div></div>
            </div>
            <div className="hero-art">
              <img src="https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&w=1400&q=90" alt="A colourful collection of beautifully wrapped gifts" />
              <span className="hero-float hero-float-one" aria-hidden="true">✿</span><span className="hero-float hero-float-two" aria-hidden="true">♡</span><span className="hero-float hero-float-three" aria-hidden="true">✦</span>
              <div className="floating-note"><span>A LITTLE BOX OF</span><strong>happy<br />things</strong><Sparkles size={18} /></div>
              <div className="hero-stamp"><span>MADE</span><strong>WITH</strong><span>LOVE</span></div>
            </div>
          </section>
          <section className="curated-section" id="curated">
            <div className="curated-heading"><div><span className="eyebrow">A LITTLE SOMETHING FOR EVERYONE</span><h2>Our carefully <em>curated boxes.</em></h2><p>Good things, gathered together and wrapped up with love.</p></div><a className="text-link" href="#shop">See all gifts <ArrowRight size={15} /></a></div>
            <div className="curated-track">{products.map((product, index) => <article className="curated-card" key={product.id}><button className="curated-image" onClick={() => setSelectedProduct(product)} aria-label={`View ${product.name}`}><img src={product.image} alt={product.name} loading="lazy" /><span className="curated-number">0{index + 1}</span></button><div className="curated-meta"><div><h3>{product.name}</h3><span>{product.category}</span></div><strong>₹{product.price.toLocaleString('en-IN')}</strong></div></article>)}</div>
          </section>

          <section className="category-strip" id="shop">
            <div><span className="eyebrow">A GIFT FOR EVERY STORY</span><h2>Find their kind of lovely.</h2></div>
            <div className="category-pills">{categories.map((category) => <button key={category} className={activeCategory === category ? 'category-pill active' : 'category-pill'} onClick={() => setActiveCategory(category)}>{category}</button>)}</div>
          </section>

          <section className="product-section">
            <div className="section-heading"><div><span className="eyebrow">THE GOOD STUFF</span><h2>Little things. <em>Big feelings.</em></h2></div><button className="filter-button" onClick={() => { setActiveCategory('All gifts'); setQuery('') }}><SlidersHorizontal size={16} /> Clear filters</button></div>
            <div className="product-grid">
              {visibleProducts.map((product) => <article className="product-card" key={product.id}>
                <div className="product-image"><img src={product.image} alt={product.name} loading="lazy" />{product.tag && <span className="product-tag">{product.tag}</span>}<button className={wishlist.includes(product.id) ? 'wish-button is-saved' : 'wish-button'} aria-label={`${wishlist.includes(product.id) ? 'Remove' : 'Save'} ${product.name}`} onClick={() => toggleWishlist(product.id)}><Heart size={17} fill={wishlist.includes(product.id) ? 'currentColor' : 'none'} /></button><button className="quick-add" onClick={() => addToCart(product)}><Plus size={16} /> Quick add</button><button className="view-details" onClick={() => setSelectedProduct(product)}>View details</button></div>
                <div className="product-meta"><span>{product.category}</span><span className="rating"><Star size={12} fill="currentColor" /> {product.rating}</span></div>
                <h3><button className="product-title-button" onClick={() => setSelectedProduct(product)}>{product.name}</button></h3><div className="price"><strong>₹{product.price.toLocaleString('en-IN')}</strong>{product.oldPrice && <del>₹{product.oldPrice.toLocaleString('en-IN')}</del>}</div>
              </article>)}
            </div>
            {visibleProducts.length === 0 && <div className="empty-state">No gifts found. Try another search or category.</div>}
          </section>

          <section className="personalise-banner" id="personalise">
            <div className="personalise-icon"><Camera size={28} /><Sparkles size={16} /></div>
            <div><span className="eyebrow">MAKE IT YOURS</span><h2>Your memories. <em>Your masterpiece.</em></h2><p>Upload a photo, add your words, and preview a gift that feels like it was made just for them.</p></div>
            <button className="button button-light" onClick={() => setNotice('The personalisation studio is coming in the next build.')}>Create something <ArrowRight size={17} /></button>
          </section>

          <section className="how-section" id="story"><div className="section-heading"><div><span className="eyebrow">THOUGHTFULLY SIMPLE</span><h2>Made personal in <em>three little steps.</em></h2></div></div><div className="steps-grid"><div><span>01</span><ImagePlus /><h3>Pick your piece</h3><p>Choose a gift that feels just right for their story.</p></div><div><span>02</span><Sparkles /><h3>Make it yours</h3><p>Add photos, names and the little details that matter.</p></div><div><span>03</span><Gift /><h3>Send the feeling</h3><p>We make it with care, wrap it beautifully and deliver.</p></div></div></section>
          <section className="love-note-section"><div className="love-note-art"><span className="love-note-kicker">A NOTE FROM US</span><span className="love-note-heart">♡</span><h2>It's the little<br />things that mean<br /><em>the most.</em></h2><span className="love-note-sparkle">✦ &nbsp; ✧ &nbsp; ✦</span></div><div className="love-note-copy"><span className="eyebrow">KIND WORDS, HAPPY HEARTS</span><h2>Don't just take<br />our word for it.</h2><div className="testimonial-stars">★★★★★</div><blockquote>“The gift box felt like it was made just for her. Every little detail was beautiful, and the smile said it all.”</blockquote><span className="testimonial-author">A happy Shoppy customer</span><div className="testimonial-dots" aria-label="Customer story one of three"><span className="active"></span><span></span><span></span></div></div></section>
        </main>
      ) : <AdminDashboard onBack={() => setView('store')} cartCount={cartCount} />}

      {selectedProduct && <div className="modal-backdrop" role="presentation" onClick={() => setSelectedProduct(null)}><section className="product-modal" role="dialog" aria-modal="true" aria-label={selectedProduct.name} onClick={(event) => event.stopPropagation()}><button className="modal-close" aria-label="Close product details" onClick={() => setSelectedProduct(null)}><X /></button><img src={selectedProduct.image} alt={selectedProduct.name} /><div className="modal-copy"><span className="eyebrow">{selectedProduct.category}</span><h2>{selectedProduct.name}</h2><div className="modal-rating"><Star size={14} fill="currentColor" /> {selectedProduct.rating} · Thoughtfully made</div><strong className="modal-price">₹{selectedProduct.price.toLocaleString('en-IN')}</strong><p>A keepsake made to celebrate the people and moments you never want to forget. Add your personal touch and make it unmistakably theirs.</p><ul><li>Made with care and attention to detail</li><li>Personalisation options planned for the next release</li><li>Secure checkout will be added with the store API</li></ul><button className="button button-dark" onClick={() => { addToCart(selectedProduct); setSelectedProduct(null); setIsBagOpen(true) }}>Add to bag <ShoppingBag size={16} /></button></div></section></div>}
      {isBagOpen && <div className="drawer-backdrop" onClick={() => setIsBagOpen(false)}><aside className="bag-drawer" role="dialog" aria-modal="true" aria-label="Shopping bag" onClick={(event) => event.stopPropagation()}><div className="drawer-heading"><div><span className="eyebrow">YOUR LITTLE FINDS</span><h2>Shopping bag ({cartCount})</h2></div><button className="modal-close" aria-label="Close bag" onClick={() => setIsBagOpen(false)}><X /></button></div>{cartItems.length ? <><div className="bag-items">{cartItems.map((product) => <div className="bag-item" key={product.id}><img src={product.image} alt={product.name} /><div className="bag-item-info"><strong>{product.name}</strong><span>₹{product.price.toLocaleString('en-IN')}</span><div className="quantity-control"><button aria-label={`Decrease ${product.name} quantity`} onClick={() => changeQuantity(product.id, -1)}><Minus size={13} /></button><span>{cart[product.id]}</span><button aria-label={`Increase ${product.name} quantity`} onClick={() => changeQuantity(product.id, 1)}><Plus size={13} /></button><button className="remove-item" aria-label={`Remove ${product.name}`} onClick={() => changeQuantity(product.id, -cart[product.id])}><Trash2 size={14} /></button></div></div></div>)}</div><div className="bag-summary"><div><span>Subtotal</span><strong>₹{subtotal.toLocaleString('en-IN')}</strong></div><small>Shipping and taxes will be calculated at checkout.</small><button className="button button-dark" onClick={() => setNotice('Checkout will be enabled after the backend and payment integration.')}>Continue to checkout <ArrowRight size={16} /></button></div></> : <div className="bag-empty"><ShoppingBag size={34} /><h3>Your bag is waiting for a little lovely.</h3><p>Explore the collection and add a gift to get started.</p><button className="button button-dark" onClick={() => setIsBagOpen(false)}>Explore gifts</button></div>}</aside></div>}
      <footer className="site-footer"><a className="brand brand-footer" href="#"><span className="brand-mark">s.</span><span>shoppy<span className="brand-dot">.</span><small>GIFTS MADE PERSONAL</small></span></a><span>Made with a little extra love. © {new Date().getFullYear()} Shoppy.</span><span>Thoughtful gifts, happier moments.</span></footer>
      <nav className="mobile-bottom-nav"><button onClick={() => setView('store')}><Gift /><span>Discover</span></button><button onClick={() => document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' })}><Search /><span>Explore</span></button><button onClick={() => setIsBagOpen(true)}><ShoppingBag /><span>Bag ({cartCount})</span></button><button onClick={() => setView('admin')}><CircleUserRound /><span>Account</span></button></nav>
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  )
}

function AdminDashboard({ onBack, cartCount }: { onBack: () => void; cartCount: number }) {
  return <main className="admin-page">
    <div className="admin-heading"><div><span className="eyebrow">SHOPPY / ADMIN WORKSPACE</span><h1>Your little business, <em>beautifully organised.</em></h1><p>A preview of the operations workspace. Secure staff accounts and live data will connect with the API phase.</p></div><button className="button button-dark" onClick={onBack}>Back to storefront <ArrowRight size={16} /></button></div>
    <div className="admin-stats"><div><span>ORDERS TODAY</span><strong>24</strong><small>Demo data</small></div><div><span>REVENUE TODAY</span><strong>₹18,450</strong><small>Demo data</small></div><div><span>TO PERSONALISE</span><strong>08</strong><small>Demo data</small></div><div><span>CUSTOMERS</span><strong>1,248</strong><small>Demo data</small></div></div>
    <div className="admin-panels"><section className="admin-panel"><div className="panel-title"><h2>Workspace</h2><span>QUICK ACCESS</span></div><div className="admin-links"><button><Package /><span><strong>Products & collections</strong><small>Manage catalogue and pricing</small></span><ChevronRight /></button><button><ShoppingCart /><span><strong>Orders & fulfilment</strong><small>Review, pack and dispatch orders</small></span><ChevronRight /></button><button><Users /><span><strong>Customers</strong><small>Profiles, addresses and history</small></span><ChevronRight /></button><button><ImagePlus /><span><strong>Personalisation queue</strong><small>Photos, previews and custom requests</small></span><ChevronRight /></button><button><ChartNoAxesCombined /><span><strong>Reports & insights</strong><small>Sales and product performance</small></span><ChevronRight /></button><button><Settings /><span><strong>Store settings</strong><small>Payments, shipping and preferences</small></span><ChevronRight /></button></div></section><section className="admin-panel"><div className="panel-title"><h2>Recent orders</h2><span>DEMO PREVIEW</span></div><div className="order-row"><div><strong>#SH-1048</strong><small>Riya Sharma · Photo frame</small></div><span className="status status-progress">Personalising</span></div><div className="order-row"><div><strong>#SH-1047</strong><small>Arjun Mehta · Gift box</small></div><span className="status status-ready">Ready to ship</span></div><div className="order-row"><div><strong>#SH-1046</strong><small>Neha Patel · Custom art</small></div><span className="status status-delivered">Delivered</span></div><div className="admin-note"><LayoutDashboard /><p><strong>Preview mode</strong><br />These figures and order records are sample content, not live customer data. Your current demo bag contains {cartCount} item(s).</p></div></section></div>
  </main>
}

export default App
