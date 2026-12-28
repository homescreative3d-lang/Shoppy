import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight, Search, ShoppingBag, Heart, Menu, X, Sparkles, Package,
  LayoutDashboard, ShoppingCart, Users, Settings, Plus, Star, Gift, Camera, Layers3,
  ChevronRight, ImagePlus, Minus, Trash2, Pencil, Truck, Upload, Boxes,
  ClipboardList, BadgeIndianRupee, MapPin, Phone, Mail, ShieldCheck, Save,
} from 'lucide-react'
import { categories, products as initialProducts, type Product } from './data/products'
import DesignStudio, { type DesignResult } from './components/DesignStudio'
import { api, authLogin, authRegister, privateImageUrl, type ApiOrder, type ApiProduct, type ApiUser } from './lib/api'

type OrderStatus = 'New' | 'Confirmed' | 'Preparing' | 'Shipped' | 'Delivered' | 'Cancelled'
type Order = { id: string; createdAt: string; customer: string; email: string; phone: string; address: string; items: { productId: string; name: string; price: number; quantity: number; customText?: string; customization?: DesignResult }[]; total: number; status: OrderStatus }
type Tab = 'overview' | 'products' | 'designs' | 'orders' | 'customers' | 'settings'
type CartLine = { quantity: number; customText?: string; customization?: DesignResult }
const money = (n: number) => `₹${n.toLocaleString('en-IN')}`
const read = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback } }
const save = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value))
const statuses: OrderStatus[] = ['New', 'Confirmed', 'Preparing', 'Shipped', 'Delivered', 'Cancelled']
  const mapOrder = (o: ApiOrder): Order => ({ id: o.order_number, createdAt: o.created_at, customer: o.customer_name, email: o.email, phone: o.phone, address: Object.values(o.shipping_address ?? {}).join(', '), items: o.items.map(i => ({ productId: i.product_id ?? '', name: i.product_name, price: Number(i.unit_price), quantity: i.quantity, customText: i.personalisation_text || undefined, customization: i.template_name ? { templateName: i.template_name, photoName: 'Customer upload', photoDataUrl: '', previewDataUrl: '', message: i.personalisation_text, templateId: '', sourcePhotoKey: i.source_photo_key, printArtworkKey: i.print_artwork_key, previewKey: i.preview_key } : undefined })), total: Number(o.subtotal), status: (o.status[0].toUpperCase() + o.status.slice(1)) as OrderStatus })

function App() {
  const [view, setView] = useState<'store' | 'admin'>('store')
  const [authToken, setAuthToken] = useState(() => localStorage.getItem('shoppy-auth-token') ?? '')
  const [authUser, setAuthUser] = useState<ApiUser | null>(() => read('shoppy-auth-user', null))
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' })
  const [authBusy, setAuthBusy] = useState(false)
  const [tab, setTab] = useState<Tab>('overview')
  const [items, setItems] = useState<Product[]>(() => read('shoppy-products', initialProducts))
  const [cart, setCart] = useState<Record<string, CartLine>>(() => read('shoppy-cart', {}))
  const [wishlist, setWishlist] = useState<string[]>(() => read('shoppy-wishlist', []))
  const [orders, setOrders] = useState<Order[]>(() => read('shoppy-orders', []))
  const [adminUsers, setAdminUsers] = useState<ApiUser[]>([])
  const [storageSetupBusy, setStorageSetupBusy] = useState(false)
  const [productSaving, setProductSaving] = useState(false)
  const [orderBusy, setOrderBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('All gifts')
  const [selected, setSelected] = useState<Product | null>(null)
  const [designProduct, setDesignProduct] = useState<Product | null>(null)
  const [bagOpen, setBagOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [notice, setNotice] = useState('')
  const [customer, setCustomer] = useState({ name: '', email: '', phone: '', address: '' })
  const [personalText, setPersonalText] = useState('')
  const [personalImage, setPersonalImage] = useState('')
  const [productForm, setProductForm] = useState({ id: '', name: '', category: 'Gift boxes', price: '799', oldPrice: '', rating: '4.8', tag: 'New', image: '' })
  const [productEditorOpen, setProductEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  useEffect(() => { save('shoppy-products', items) }, [items])
  useEffect(() => {
    let active = true
    api<ApiProduct[]>('/api/v1/products').then(rows => {
      if (active) setItems(rows.map(p => ({ id: p.id, name: p.name, category: p.category, price: Number(p.price), oldPrice: p.old_price == null ? undefined : Number(p.old_price), rating: Number(p.rating), tag: p.tag ?? undefined, image: p.image_url })))
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!authToken) return
    let active = true
    api<ApiUser>('/api/v1/auth/me', {}, authToken).then(user => { if (active) setAuthUser(user) }).catch(() => {
      if (active) { setAuthToken(''); setAuthUser(null); localStorage.removeItem('shoppy-auth-token'); localStorage.removeItem('shoppy-auth-user') }
    })
    return () => { active = false }
  }, [authToken])
  useEffect(() => {
    if (!authToken || authUser?.role !== 'admin') { setAdminUsers([]); return }
    api<ApiUser[]>('/api/v1/admin/users', {}, authToken).then(setAdminUsers).catch(e => setNotice(e instanceof Error ? e.message : 'Could not load accounts'))
    api<ApiOrder[]>('/api/v1/admin/orders', {}, authToken).then(async rows => {
      const mapped = rows.map(mapOrder)
      await Promise.all(mapped.flatMap(order => order.items.map(async item => {
        if (!item.customization) return
        try {
          if (item.customization.previewKey) item.customization.previewDataUrl = await privateImageUrl(item.customization.previewKey, authToken)
          if (item.customization.sourcePhotoKey) item.customization.photoDataUrl = await privateImageUrl(item.customization.sourcePhotoKey, authToken)
        } catch { /* retain order metadata if a retained upload has expired or been removed */ }
      })))
      setOrders(mapped)
    }).catch(e => setNotice(e instanceof Error ? e.message : 'Could not load orders'))
  }, [authToken, authUser?.role])
  useEffect(() => { save('shoppy-cart', cart) }, [cart])
  useEffect(() => { save('shoppy-wishlist', wishlist) }, [wishlist])
  useEffect(() => { if (!authToken) save('shoppy-orders', orders) }, [orders, authToken])
  useEffect(() => { if (!notice) return; const id = window.setTimeout(() => setNotice(''), 2600); return () => window.clearTimeout(id) }, [notice])

  const cartCount = Object.values(cart).reduce((n, line) => n + line.quantity, 0)
  const cartRows = items.filter(p => cart[p.id]?.quantity)
  const subtotal = cartRows.reduce((n, p) => n + p.price * cart[p.id].quantity, 0)
  const visible = useMemo(() => items.filter(p => (activeCategory === 'All gifts' || p.category === activeCategory) && `${p.name} ${p.category}`.toLowerCase().includes(query.toLowerCase())), [items, activeCategory, query])
  const customers = [...new Map(orders.map(o => [o.email, o] as const)).values()]
  const revenue = orders.filter(o => o.status !== 'Cancelled').reduce((n, o) => n + o.total, 0)
  const add = (p: Product, customText?: string, customization?: DesignResult) => {
    setCart(c => ({ ...c, [p.id]: { quantity: (c[p.id]?.quantity ?? 0) + 1, customText: customText || c[p.id]?.customText, customization: customization ?? c[p.id]?.customization } }))
    setNotice(`${p.name} added to your bag`)
  }
  const qty = (id: string, delta: number) => setCart(c => { const next = (c[id]?.quantity ?? 0) + delta; const copy = { ...c }; if (next <= 0) delete copy[id]; else copy[id] = { ...copy[id], quantity: next }; return copy })
  const toggleWish = (id: string) => setWishlist(w => w.includes(id) ? w.filter(x => x !== id) : [...w, id])
  const startProduct = (p?: Product) => { setEditingId(p?.id ?? null); setProductEditorOpen(true); setProductForm(p ? { id: p.id, name: p.name, category: p.category, price: String(p.price), oldPrice: p.oldPrice ? String(p.oldPrice) : '', rating: String(p.rating), tag: p.tag ?? '', image: p.image } : { id: `p${Date.now()}`, name: '', category: 'Gift boxes', price: '799', oldPrice: '', rating: '4.8', tag: 'New', image: '' }) }
  const submitProduct = async () => {
    if (productSaving) return
    if (!productForm.name.trim() || Number(productForm.price) <= 0 || !productForm.image.trim()) { setNotice('Add a name, valid price and image URL first'); return }
    if (!authToken || authUser?.role !== 'admin') { setNotice('Administrator sign-in is required'); setAuthOpen(true); return }
    const price = Number(productForm.price), oldPrice = productForm.oldPrice ? Number(productForm.oldPrice) : undefined, rating = Number(productForm.rating)
    let imageUrl: URL
    try { imageUrl = new URL(productForm.image) } catch { setNotice('Product image must be a valid URL'); return }
    if (!['http:', 'https:'].includes(imageUrl.protocol) || !Number.isFinite(price) || price <= 0 || (oldPrice !== undefined && (!Number.isFinite(oldPrice) || oldPrice <= price)) || !Number.isFinite(rating) || rating < 0 || rating > 5) { setNotice('Check price, compare-at price, rating (0–5) and image URL'); return }
    const p: Product = { id: editingId ?? productForm.id, name: productForm.name.trim(), category: productForm.category.trim(), price, oldPrice, rating, tag: productForm.tag.trim() || undefined, image: imageUrl.toString() }
    const action = editingId ? 'update' : 'create'
    if (!window.confirm(`Confirm ${action} product “${p.name}” at ${money(p.price)}?`)) return
    try {
      setProductSaving(true)
      const payload = { name: p.name, description: '', category: p.category, price: p.price, old_price: p.oldPrice ?? null, rating: p.rating, tag: p.tag ?? null, image_url: p.image, stock: 100 }
      const saved = await api<ApiProduct>(editingId ? '/api/v1/admin/products/' + editingId : '/api/v1/admin/products', { method: editingId ? 'PATCH' : 'POST', body: JSON.stringify(payload) }, authToken)
      const result: Product = { id: saved.id, name: saved.name, category: saved.category, price: Number(saved.price), oldPrice: saved.old_price == null ? undefined : Number(saved.old_price), rating: Number(saved.rating), tag: saved.tag ?? undefined, image: saved.image_url }
      setItems(current => editingId ? current.map(x => x.id === editingId ? result : x) : [result, ...current])
      setEditingId(null); setProductEditorOpen(false); setNotice(editingId ? 'Product updated' : 'Product created')
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not save product') } finally { setProductSaving(false) }
  }
  const placeOrder = async () => {
    if (orderBusy) return
    if (!authToken || !authUser) { setAuthMode('login'); setAuthOpen(true); setNotice('Sign in or create an account before placing your order'); return }
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())
    const phoneDigits = customer.phone.replace(/\D/g, '')
    if (customer.name.trim().length < 2 || !emailOk || customer.email.trim().toLowerCase() !== authUser.email.toLowerCase() || customer.address.trim().length < 8 || (customer.phone && (phoneDigits.length < 10 || phoneDigits.length > 15)) || cartRows.length === 0) { setNotice('Check your name, account email, phone, full delivery address and bag'); return }
    const confirmationLines = cartRows.map(p => `• ${p.name} × ${cart[p.id].quantity} — ${money(p.price * cart[p.id].quantity)}`).join('\n')
    if (!window.confirm(`Please confirm your order:\n\n${confirmationLines}\n\nSubtotal: ${money(subtotal)}\nDelivery address: ${customer.address}\n\nPlace this order now? Payment is not collected online.`)) return
    try {
      setOrderBusy(true)
      const order = await api<ApiOrder>('/api/v1/orders', { method: 'POST', body: JSON.stringify({ customer_name: customer.name, email: customer.email, phone: customer.phone, shipping_address: { address: customer.address }, items: cartRows.map(p => ({ product_id: p.id, quantity: cart[p.id].quantity, personalisation_text: cart[p.id].customText ?? cart[p.id].customization?.message ?? '', template_id: cart[p.id].customization?.templateId || null, source_photo_key: cart[p.id].customization?.sourcePhotoKey ?? '', print_artwork_key: cart[p.id].customization?.printArtworkKey ?? '', preview_key: cart[p.id].customization?.previewKey ?? '', design_metadata: cart[p.id].customization ? { template_name: cart[p.id].customization?.templateName, photo_name: cart[p.id].customization?.photoName } : {} })) }) }, authToken)
      setOrders(o => [mapOrder(order), ...o]); setCart({}); setCheckoutOpen(false); setBagOpen(false); setNotice('Order ' + order.order_number + ' confirmed · total ' + money(Number(order.subtotal)))
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not place order') } finally { setOrderBusy(false) }
  }
  const updateStatus = async (id: string, status: OrderStatus) => {
    if (!authToken) { setNotice('Administrator sign-in required'); return }
    const order = orders.find(x => x.id === id)
    if (!order) return
    if (!window.confirm(`Confirm changing order ${id} from ${order.status} to ${status}?`)) return
    try {
      const updated = await api<ApiOrder>('/api/v1/admin/orders/' + order.id + '/status', { method: 'PATCH', body: JSON.stringify({ status: status.toLowerCase() }) }, authToken)
      setOrders(o => o.map(x => x.id === id ? mapOrder(updated) : x)); setNotice('Order status updated to ' + status)
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not update order status') }
  }
  const initializeStorage = async () => {
    if (!window.confirm('Create or verify the private shoppy-uploads bucket and configure storefront CORS?')) return
    try {
      setStorageSetupBusy(true)
      const result = await api<{ bucket: string; access: string; created: boolean; cors: string }>('/api/v1/admin/storage/initialize', { method: 'POST' }, authToken)
      setNotice(result.created ? 'Private media bucket created and configured' : 'Private media bucket verified and configured')
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not initialize private storage') }
    finally { setStorageSetupBusy(false) }
  }
  const changeUserRole = async (target: ApiUser, role: 'admin' | 'customer') => {
    if (target.role === role) return
    if (!window.confirm(`Confirm changing ${target.email} from ${target.role} to ${role}? Administrator access grants control over products, designs, customers and orders.`)) return
    try {
      const updated = await api<ApiUser>('/api/v1/admin/users/' + target.id + '/role', { method: 'PATCH', body: JSON.stringify({ role }) }, authToken)
      setAdminUsers(list => list.map(user => user.id === updated.id ? updated : user))
      setNotice(`Updated ${updated.email} to ${updated.role}`)
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not update account role') }
  }
  const submitAuth = async () => {
    if (!authForm.email.trim() || !authForm.password) { setNotice('Enter your email and password'); return }
    try {
      setAuthBusy(true)
      const result = authMode === 'register' ? await authRegister(authForm.name, authForm.email, authForm.password) : await authLogin(authForm.email, authForm.password)
      localStorage.setItem('shoppy-auth-token', result.access_token); localStorage.setItem('shoppy-auth-user', JSON.stringify(result.user))
      setAuthToken(result.access_token); setAuthUser(result.user); setCustomer(c => ({ ...c, name: c.name || result.user.full_name, email: result.user.email })); setAuthOpen(false); setAuthForm({ name: '', email: '', password: '' })
      if (result.user.role === 'admin') { setView('admin'); setTab('overview') }
      setNotice('Signed in as ' + result.user.full_name)
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Sign-in failed') } finally { setAuthBusy(false) }
  }
  const signOut = () => { localStorage.removeItem('shoppy-auth-token'); localStorage.removeItem('shoppy-auth-user'); setAuthToken(''); setAuthUser(null); setView('store'); setNotice('Signed out') }
  const adminTabs: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'products', label: 'Products', icon: Boxes }, { id: 'designs', label: 'Design Studio', icon: Layers3 }, { id: 'orders', label: 'Orders', icon: ClipboardList }, { id: 'customers', label: 'Customers', icon: Users }, { id: 'settings', label: 'Store settings', icon: Settings }]

  return <div className="app-shell">
    <div className="announcement"><Sparkles size={14}/> Thoughtful gifts, wrapped with a little extra love <span>Discover something lovely <ArrowRight size={13}/></span></div>
    <header className="site-header">
      <button className="icon-button mobile-menu-trigger" aria-label="Toggle menu" onClick={() => setMobileMenu(v => !v)}>{mobileMenu ? <X/> : <Menu/>}</button>
      <button className="brand brand-button" onClick={() => setView('store')}><span className="brand-mark">s.</span><span>shoppy<span className="brand-dot">.</span><small>GIFTS MADE PERSONAL</small></span></button>
      <nav className={mobileMenu ? 'main-nav is-open' : 'main-nav'}><a href="#shop" onClick={() => { setView('store'); setMobileMenu(false) }}>Shop all</a><a href="#curated" onClick={() => setView('store')}>Gift boxes</a><a href="#personalise" onClick={() => setView('store')}>Personalise</a><a href="#story" onClick={() => setView('store')}>Our story</a></nav>
      <div className="header-actions">
        <label className="header-search"><Search size={17}/><input aria-label="Search gifts" placeholder="Find something lovely..." value={query} onChange={e => setQuery(e.target.value)}/></label>
        <button className="icon-button" aria-label="Wishlist" onClick={() => { setView('store'); setNotice(`${wishlist.length} saved favourite(s)`) }}><Heart/><span className="header-count">{wishlist.length}</span></button>
        <button className="icon-button bag-button" aria-label={`Shopping bag, ${cartCount} items`} onClick={() => setBagOpen(true)}><ShoppingBag/><span>{cartCount}</span></button>
        <button className="admin-switch" onClick={() => { if (view === 'admin') { setView('store'); return } if (authUser?.role === 'admin') { setView('admin'); setTab('overview') } else { setAuthMode('login'); setAuthOpen(true) } }}>{view === 'store' ? 'Admin sign in' : 'View store'} <ArrowRight size={14}/></button>
        {authUser ? <button className="admin-switch" onClick={signOut}>{authUser.full_name} · Sign out</button> : <button className="admin-switch" onClick={() => { setAuthMode('login'); setAuthOpen(true) }}>Account</button>}
      </div>
    </header>

    {view === 'store' ? <main>
      <section className="hero"><div className="hero-copy"><div className="eyebrow"><span/> LITTLE THOUGHTS, BIG FEELINGS</div><h1>Gifts for every<br/><em>corner of your heart.</em></h1><p>From tiny surprises to unforgettable keepsakes, build a gift that says what words sometimes can't.</p><div className="hero-actions"><a className="button button-dark" href="#curated">Explore gift boxes <ArrowRight size={17}/></a><a className="text-link" href="#personalise">Build your own <ChevronRight size={16}/></a></div><div className="hero-proof"><div className="avatar-stack"><span>♡</span><span>✿</span><span>✦</span></div><div><strong>Thoughtfully picked. Beautifully packed.</strong><small>A little joy, delivered to their door</small></div></div></div><div className="hero-art"><img src="https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&w=1400&q=90" alt="Beautifully wrapped gifts"/><span className="hero-float hero-float-one">✿</span><span className="hero-float hero-float-two">♡</span><span className="hero-float hero-float-three">✦</span><div className="floating-note"><span>A LITTLE BOX OF</span><strong>happy<br/>things</strong><Sparkles size={18}/></div><div className="hero-stamp"><span>MADE</span><strong>WITH</strong><span>LOVE</span></div></div></section>
      <section className="curated-section" id="curated"><div className="curated-heading"><div><span className="eyebrow">A LITTLE SOMETHING FOR EVERYONE</span><h2>Our carefully <em>curated boxes.</em></h2><p>Good things, gathered together and wrapped up with love.</p></div><a className="text-link" href="#shop">See all gifts <ArrowRight size={15}/></a></div><div className="curated-track">{items.slice(0, 6).map((p, i) => <article className="curated-card" key={p.id}><button className="curated-image" onClick={() => setSelected(p)}><img src={p.image} alt={p.name}/><span className="curated-number">0{i + 1}</span></button><div className="curated-meta"><div><h3>{p.name}</h3><span>{p.category}</span></div><strong>{money(p.price)}</strong></div></article>)}</div></section>
      <section className="category-strip" id="shop"><div><span className="eyebrow">A GIFT FOR EVERY STORY</span><h2>Find their kind of lovely.</h2></div><div className="category-pills">{['All gifts', ...categories.filter(c => c !== 'All gifts')].map(c => <button key={c} className={activeCategory === c ? 'category-pill active' : 'category-pill'} onClick={() => setActiveCategory(c)}>{c}</button>)}</div></section>
      <section className="product-section"><div className="section-heading"><div><span className="eyebrow">THE GOOD STUFF</span><h2>Little things. <em>Big feelings.</em></h2></div><button className="filter-button" onClick={() => { setActiveCategory('All gifts'); setQuery('') }}>Clear filters</button></div><div className="product-grid">{visible.map(p => <article className="product-card" key={p.id}><div className="product-image"><img src={p.image} alt={p.name}/>{p.tag && <span className="product-tag">{p.tag}</span>}<button className={wishlist.includes(p.id) ? 'wish-button is-saved' : 'wish-button'} aria-label="Toggle wishlist" onClick={() => toggleWish(p.id)}><Heart size={17} fill={wishlist.includes(p.id) ? 'currentColor' : 'none'}/></button><button className="quick-add" onClick={() => add(p)}><Plus size={16}/> Quick add</button><button className="view-details" onClick={() => setSelected(p)}>View details</button></div><div className="product-meta"><span>{p.category}</span><span className="rating"><Star size={12} fill="currentColor"/> {p.rating}</span></div><h3><button className="product-title-button" onClick={() => setSelected(p)}>{p.name}</button></h3><div className="price"><strong>{money(p.price)}</strong>{p.oldPrice && <del>{money(p.oldPrice)}</del>}</div></article>)}</div>{visible.length === 0 && <div className="empty-state">No gifts found. Try another search.</div>}</section>
      <section className="personalise-banner" id="personalise"><div className="personalise-icon"><Camera/><Sparkles/></div><div><span className="eyebrow">A LITTLE MORE YOU</span><h2>Make it theirs. <em>Make it unforgettable.</em></h2><p>Add a photo, a name or a tiny message. The best gifts are the ones that could only belong to them.</p></div><button className="button button-light" onClick={() => { if (!authToken) { setAuthOpen(true); return } setDesignProduct(items.find(p => p.id === 'p1') ?? items[0] ?? null) }}>Start creating <ArrowRight size={16}/></button></section>
      <section className="how-section" id="story"><div className="section-heading"><div><span className="eyebrow">THOUGHTFULLY SIMPLE</span><h2>Made personal in <em>three little steps.</em></h2></div></div><div className="steps-grid"><div><span>01</span><ImagePlus/><h3>Pick your piece</h3><p>Choose a gift that feels just right for their story.</p></div><div><span>02</span><Sparkles/><h3>Make it yours</h3><p>Add photos, names and the little details that matter.</p></div><div><span>03</span><Gift/><h3>Send the feeling</h3><p>We make it with care, wrap it beautifully and deliver.</p></div></div></section>
      <section className="love-note-section"><div className="love-note-art"><span className="love-note-kicker">A NOTE FROM US</span><span className="love-note-heart">♡</span><h2>It's the little<br/>things that mean<br/><em>the most.</em></h2><span className="love-note-sparkle">✦ &nbsp; ✧ &nbsp; ✦</span></div><div className="love-note-copy"><span className="eyebrow">KIND WORDS, HAPPY HEARTS</span><h2>Don't just take<br/>our word for it.</h2><div className="testimonial-stars">★★★★★</div><blockquote>“The gift box felt like it was made just for her. Every little detail was beautiful, and the smile said it all.”</blockquote><span className="testimonial-author">A happy Shoppy customer</span></div></section>
    </main> : <main className="admin-page"><div className="admin-heading"><div><span className="eyebrow">SH OPPY / STORE OPERATIONS</span><h1>Your little corner of <em>commerce.</em></h1><p>Manage your catalogue, orders and customers from one place.</p></div><div className="admin-heading-actions"><span className="demo-admin-label"><ShieldCheck size={15}/> Secure admin · {authUser?.email}</span><button className="button button-dark" onClick={() => setView('store')}>Back to storefront <ArrowRight size={15}/></button></div></div>
      <div className="admin-layout"><aside className="admin-sidebar">{adminTabs.map(t => <button key={t.id} className={tab === t.id ? 'admin-nav active' : 'admin-nav'} onClick={() => setTab(t.id)}><t.icon size={17}/>{t.label}</button>)}<div className="admin-sidebar-note"><ShieldCheck size={17}/><span>Admin actions are protected by the FastAPI role check.</span></div></aside><section className="admin-content">
        {tab === 'overview' && <><div className="admin-welcome"><div><span className="eyebrow">STORE OVERVIEW</span><h2>Here's how things are looking.</h2></div><span className="admin-date">{new Date().toLocaleDateString('en-IN', { dateStyle: 'long' })}</span></div><div className="admin-stats"><div><span><BadgeIndianRupee size={16}/> Revenue</span><strong>{money(revenue)}</strong><small>From placed demo orders</small></div><div><span><ShoppingCart size={16}/> Orders</span><strong>{orders.length}</strong><small>All recorded orders</small></div><div><span><Boxes size={16}/> Products</span><strong>{items.length}</strong><small>Active catalogue items</small></div><div><span><Users size={16}/> Customers</span><strong>{customers.length}</strong><small>Unique order emails</small></div></div><div className="admin-panels"><div className="admin-panel"><div className="panel-title"><h3>Recent orders</h3><button onClick={() => setTab('orders')}>View all <ArrowRight size={14}/></button></div>{orders.length ? orders.slice(0, 5).map(o => <div className="recent-order" key={o.id}><div><strong>{o.id}</strong><small>{o.customer} · {new Date(o.createdAt).toLocaleDateString('en-IN')}</small></div><span>{money(o.total)}</span><b className={`status status-${o.status.toLowerCase()}`}>{o.status}</b></div>) : <div className="admin-empty"><Package size={28}/><strong>No orders yet</strong><span>Customer orders will appear here.</span></div>}</div><div className="admin-panel"><div className="panel-title"><h3>Catalogue snapshot</h3><button onClick={() => setTab('products')}>Manage <ArrowRight size={14}/></button></div>{items.slice(0, 5).map(p => <div className="inventory-row" key={p.id}><img src={p.image} alt=""/><div><strong>{p.name}</strong><small>{p.category}</small></div><b>{money(p.price)}</b></div>)}</div></div></>}
        {tab === 'products' && <><div className="panel-title admin-list-heading"><div><span className="eyebrow">CATALOGUE</span><h2>Products</h2><p>Create and maintain your gift collection.</p></div><button className="button button-dark" onClick={() => startProduct()}><Plus size={16}/> Add product</button></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Rating</th><th>Actions</th></tr></thead><tbody>{items.map(p => <tr key={p.id}><td><div className="table-product"><img src={p.image} alt=""/><span><b>{p.name}</b><small>{p.tag ?? 'Standard'}</small></span></div></td><td>{p.category}</td><td>{money(p.price)}</td><td>★ {p.rating}</td><td><div className="table-actions"><button aria-label="Edit product" onClick={() => startProduct(p)}><Pencil size={15}/></button><button aria-label="Delete product" onClick={async () => { if (window.confirm(`Archive ${p.name}?`)) { try { await api('/api/v1/admin/products/' + p.id, { method: 'DELETE' }, authToken); setItems(list => list.filter(x => x.id !== p.id)) } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not archive product') } } }}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div></>}
        {tab === 'designs' && <DesignStudio mode="admin" />}
        {tab === 'orders' && <><div className="panel-title admin-list-heading"><div><span className="eyebrow">FULFILMENT</span><h2>Orders</h2><p>Review customer purchases and update fulfilment status.</p></div></div>{orders.length ? <div className="orders-list">{orders.map(o => <article className="order-card" key={o.id}><div className="order-card-top"><div><strong>{o.id}</strong><small>{new Date(o.createdAt).toLocaleString('en-IN')}</small></div><b>{money(o.total)}</b><select aria-label={`Status for ${o.id}`} value={o.status} onChange={e => updateStatus(o.id, e.target.value as OrderStatus)}>{statuses.map(s => <option key={s}>{s}</option>)}</select></div><div className="order-customer"><b>{o.customer}</b><span><Mail size={13}/> {o.email}</span>{o.phone && <span><Phone size={13}/> {o.phone}</span>}<span><MapPin size={13}/> {o.address}</span></div><div className="order-items">{o.items.map((it, i) => <span key={i}>{it.customization && <><img className="order-custom-preview" src={it.customization.previewDataUrl} alt="Customer-approved composite preview"/><img className="order-custom-preview" src={it.customization.photoDataUrl} alt="Original customer photo"/></>}{it.name} × {it.quantity}{it.customization ? ` · ${it.customization.templateName} · ${it.customization.photoName}` : ''}{it.customText ? ` · “${it.customText}”` : ''}</span>)}</div></article>)}</div> : <div className="admin-empty large"><Package size={35}/><strong>No orders to process</strong><span>Place a test order from the storefront to see the workflow.</span></div>}</>}
        {tab === 'customers' && <><div className="panel-title admin-list-heading"><div><span className="eyebrow">COMMUNITY</span><h2>Customers</h2><p>Customers are added when an order is placed.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Customer</th><th>Email</th><th>Phone</th><th>Orders</th><th>Total spent</th></tr></thead><tbody>{customers.map(c => <tr key={c.email}><td><b>{c.customer}</b></td><td>{c.email}</td><td>{c.phone || '—'}</td><td>{orders.filter(o => o.email === c.email).length}</td><td>{money(orders.filter(o => o.email === c.email && o.status !== 'Cancelled').reduce((n, o) => n + o.total, 0))}</td></tr>)}</tbody></table>{customers.length === 0 && <div className="admin-empty"><Users size={26}/>No customers yet.</div>}</div></>}
        {tab === 'settings' && <><div className="panel-title admin-list-heading"><div><span className="eyebrow">CONFIGURATION</span><h2>Store settings</h2><p>Store configuration and access control.</p></div></div><div className="settings-grid"><div><Gift/><b>Store identity</b><span>Shoppy · Personalised gifts</span></div><div><Truck/><b>Fulfilment</b><span>Manual order status updates enabled</span></div><div><BadgeIndianRupee/><b>Currency</b><span>Indian Rupee (INR)</span></div><div><ShieldCheck/><b>Access</b><span>JWT authentication · customer and admin roles</span></div></div><div className="settings-warning"><ShieldCheck size={18}/> Payment collection and shipping integrations are not connected yet. Only grant administrator access to trusted staff.</div><div className="settings-warning"><ImagePlus size={18}/> Private Neon Object Storage bucket: <b>shoppy-uploads</b>. Configure the Tended Neon AWS credentials in Render, then initialize the bucket here. <button className="button button-outline" onClick={() => void initializeStorage()} disabled={storageSetupBusy}>{storageSetupBusy ? "Configuring…" : "Create / verify private bucket"}</button></div><div className="panel-title admin-list-heading"><div><span className="eyebrow">ACCESS CONTROL</span><h3>Accounts and administrator roles</h3><p>New registrations are customers by default. Promote an existing account here.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Current role</th><th>Change role</th></tr></thead><tbody>{adminUsers.map(user => <tr key={user.id}><td>{user.full_name}</td><td>{user.email}</td><td>{user.role}</td><td><select aria-label={'Role for ' + user.email} value={user.role} disabled={user.id === authUser?.id} onChange={e => void changeUserRole(user, e.target.value as 'admin' | 'customer')}><option value="customer">Customer</option><option value="admin">Administrator</option></select></td></tr>)}</tbody></table>{adminUsers.length === 0 && <div className="admin-empty"><Users size={26}/>No accounts loaded.</div>}</div><button className="button button-outline" onClick={() => { if (window.confirm('Clear only this browser’s cached cart and wishlist? Server orders and customer accounts will remain unchanged.')) { setCart({}); setWishlist([]); setNotice('Local cart and wishlist cleared') } }}>Clear this browser’s cart and wishlist</button></>}
      </section></div></main>}

    <footer className="site-footer"><a className="brand brand-footer" href="#"><span className="brand-mark">s.</span><span>shoppy<span className="brand-dot">.</span><small>GIFTS MADE PERSONAL</small></span></a><span>Made with a little extra love. © {new Date().getFullYear()} Shoppy.</span><span>Thoughtful gifts, happy hearts.</span></footer>

    {bagOpen && <div className="drawer-backdrop" onClick={() => setBagOpen(false)}><aside className="bag-drawer" onClick={e => e.stopPropagation()}><div className="drawer-heading"><div><span className="eyebrow">YOUR LITTLE COLLECTION</span><h2>Shopping bag ({cartCount})</h2></div><button className="modal-close" onClick={() => setBagOpen(false)}><X/></button></div>{cartRows.length ? <><div className="bag-items">{cartRows.map(p => <div className="bag-item" key={p.id}><img src={cart[p.id].customization?.previewDataUrl || p.image} alt=""/><div className="bag-item-info"><strong>{p.name}</strong><span>{money(p.price)}</span>{cart[p.id].customization && <small>Design: {cart[p.id].customization?.templateName} · Photo: {cart[p.id].customization?.photoName}</small>}{cart[p.id].customText && <small>Message: {cart[p.id].customText}</small>}<div className="quantity-control"><button onClick={() => qty(p.id, -1)}><Minus size={13}/></button><span>{cart[p.id].quantity}</span><button onClick={() => qty(p.id, 1)}><Plus size={13}/></button><button className="remove-item" onClick={() => qty(p.id, -cart[p.id].quantity)}><Trash2 size={14}/></button></div></div></div>)}</div><div className="bag-summary"><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><small>Shipping and applicable taxes are calculated separately.</small><button className="button button-dark" onClick={() => { setBagOpen(false); setCheckoutOpen(true) }}>Continue to checkout <ArrowRight size={16}/></button></div></> : <div className="admin-empty large"><ShoppingBag size={35}/><strong>Your bag is waiting</strong><span>Add something lovely from the collection.</span><button className="button button-dark" onClick={() => setBagOpen(false)}>Explore gifts</button></div>}</aside></div>}
    {selected && <div className="modal-backdrop" onClick={() => { setSelected(null); setPersonalImage(''); setPersonalText('') }}><section className="product-modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setSelected(null)}><X/></button><div className="modal-image"><img src={personalImage || selected.image} alt={selected.name}/><label className="upload-photo"><Upload size={15}/> Add photo<input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) { const reader = new FileReader(); reader.onload = () => setPersonalImage(String(reader.result)); reader.readAsDataURL(f) } }}/></label></div><div className="modal-copy"><span className="eyebrow">{selected.category} · PERSONALISE IT</span><h2>{selected.name}</h2><div className="rating"><Star size={13} fill="currentColor"/> {selected.rating} customer rating</div><strong className="modal-price">{money(selected.price)}</strong><p>A thoughtful keepsake made more meaningful with your own photo or message.</p><label className="personal-message-label">Add a gift message (optional)<textarea maxLength={120} value={personalText} onChange={e => setPersonalText(e.target.value)} placeholder="Write a little something from the heart..."/></label><small className="field-hint">Your message will be attached to the demo order.</small>{selected.category === 'Photo frames' && <button className="button button-outline modal-add" onClick={() => { if (!authToken) { setAuthOpen(true); return } setDesignProduct(selected); setSelected(null) }}><Sparkles size={15}/> Personalise with Design Studio</button>}<button className="button button-dark modal-add" onClick={() => { add(selected, personalText); setSelected(null); setPersonalText(''); setPersonalImage('') }}>Add to bag · {money(selected.price)} <ArrowRight size={16}/></button></div></section></div>}
    {designProduct && <div className="modal-backdrop design-modal-backdrop" onClick={() => setDesignProduct(null)}><div onClick={e => e.stopPropagation()}><DesignStudio mode="customer" productId={designProduct.id} productName={designProduct.name} onClose={() => setDesignProduct(null)} onAddToCart={result => { add(designProduct, result.message, result); setDesignProduct(null) }}/></div></div>}
    {productEditorOpen && <div className="modal-backdrop" onClick={() => setProductEditorOpen(false)}><section className="checkout-modal product-editor-modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setProductEditorOpen(false)}><X/></button><span className="eyebrow">CATALOGUE MANAGEMENT</span><h2>{editingId ? 'Edit product' : 'Add a product'}</h2><div className="checkout-fields"><label>Product name<input value={productForm.name} onChange={e => setProductForm({ ...productForm, name: e.target.value })} placeholder="The Memory Frame"/></label><label>Category<input value={productForm.category} onChange={e => setProductForm({ ...productForm, category: e.target.value })} placeholder="Photo frames"/></label><label>Price (₹)<input type="number" min="1" value={productForm.price} onChange={e => setProductForm({ ...productForm, price: e.target.value })}/></label><label>Compare-at price (₹)<input type="number" min="0" value={productForm.oldPrice} onChange={e => setProductForm({ ...productForm, oldPrice: e.target.value })}/></label><label>Rating<input type="number" min="0" max="5" step=".1" value={productForm.rating} onChange={e => setProductForm({ ...productForm, rating: e.target.value })}/></label><label>Product tag<input value={productForm.tag} onChange={e => setProductForm({ ...productForm, tag: e.target.value })} placeholder="Bestseller"/></label><label>Product image URL<input value={productForm.image} onChange={e => setProductForm({ ...productForm, image: e.target.value })} placeholder="https://..."/></label></div><button className="button button-dark modal-add" onClick={() => void submitProduct()} disabled={productSaving}><Save size={15}/> {productSaving ? 'Saving…' : 'Save product'}</button></section></div>}
    {checkoutOpen && <div className="modal-backdrop" onClick={() => setCheckoutOpen(false)}><section className="checkout-modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setCheckoutOpen(false)}><X/></button><span className="eyebrow">ALMOST THERE</span><h2>Where should we send the happy?</h2><p className="checkout-demo-note"><ShieldCheck size={15}/> Secure account checkout — payment collection is not connected yet.</p><div className="checkout-fields"><label>Full name<input value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} placeholder="Your name"/></label><label>Email address<input type="email" value={customer.email} onChange={e => setCustomer({ ...customer, email: e.target.value })} placeholder="you@example.com"/></label><label>Phone number<input value={customer.phone} onChange={e => setCustomer({ ...customer, phone: e.target.value })} placeholder="+91"/></label><label>Delivery address<textarea value={customer.address} onChange={e => setCustomer({ ...customer, address: e.target.value })} placeholder="House, street, city, PIN code"/></label></div><div className="checkout-total"><span>{cartCount} item(s) · demo order total</span><strong>{money(subtotal)}</strong></div><button className="button button-dark modal-add" onClick={() => void placeOrder()} disabled={orderBusy}>{orderBusy ? "Placing order…" : "Place order"} <ArrowRight size={16}/></button></section></div>}
    {authOpen && <div className="modal-backdrop" onClick={() => setAuthOpen(false)}><section className="checkout-modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setAuthOpen(false)}><X/></button><span className="eyebrow">YOUR SHOPPY ACCOUNT</span><h2>{authMode === 'login' ? 'Welcome back.' : 'Create your account.'}</h2><p className="field-hint">{authMode === 'login' ? 'Sign in to save your designs and access your account.' : 'Create an account to save photos and personalised artwork securely.'}</p><div className="checkout-fields">{authMode === 'register' && <label>Full name<input value={authForm.name} onChange={e => setAuthForm({ ...authForm, name: e.target.value })}/></label>}<label>Email address<input type="email" value={authForm.email} onChange={e => setAuthForm({ ...authForm, email: e.target.value })}/></label><label>Password<input type="password" minLength={10} value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })}/></label></div><button className="button button-dark modal-add" disabled={authBusy} onClick={() => void submitAuth()}>{authBusy ? 'Please wait…' : authMode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={16}/></button><button className="button button-outline modal-add" onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>{authMode === 'login' ? 'New to Shoppy? Create an account' : 'Already have an account? Sign in'}</button></section></div>}
    {notice && <div className="toast" role="status">{notice}</div>}
  </div>
}

export default App
