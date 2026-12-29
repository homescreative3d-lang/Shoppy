import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GaugeIcon, HandbagIcon, HeartIcon, HouseIcon, MagicWandIcon, MagnifyingGlassIcon, PackageIcon, PaletteIcon, PaperPlaneTiltIcon, UserCircleIcon, XIcon } from '@phosphor-icons/react'
import { sampleProducts, toProduct, type Product } from './data/products'
import { api, ApiError, templateSlots, type ApiOrder, type ApiProduct, type ApiTemplate, type ApiUser, type AuthResponse } from './lib/api'
import { flyToBag, morph, petals, wrapGift } from './lib/motion'
import { errorText, money, policies, readLocal, saveLocal, type PolicyId } from './lib/store'
import type { DesignResult } from './studio/Studio'
import { Dialog, useUi } from './components/ui'
import Logo from './components/Logo'
import Wave from './components/Wave'
import Hero from './components/Hero'
import Story from './components/Story'
import BoxClosing from './components/BoxClosing'
import NameTry from './components/NameTry'
import ProductCard from './components/ProductCard'
import Checkout, { payForOrder, type Delivery } from './components/Checkout'
import { Account, Bag, MyOrders, Policy, Saved, type CartLine } from './components/Panels'

const productPage = () => import('./product/ProductPage')
// Kept out of the first download: most visits never open these.
const Studio = lazy(() => import('./studio/Studio'))
const ProductPage = lazy(productPage)
const Admin = lazy(() => import('./admin/Admin'))

type Panel = 'bag' | 'saved' | 'account' | 'orders' | 'checkout' | null
const PAGE = 12

export default function App() {
  const { notify } = useUi()
  const [route, setRoute] = useState(location.hash)
  const [token, setToken] = useState(() => { try { return localStorage.getItem('shoppy-auth-token') ?? '' } catch { return '' } })
  const [user, setUser] = useState<ApiUser | null>(() => readLocal('shoppy-auth-user', null))
  const [products, setProducts] = useState<Product[]>(() => readLocal('shoppy-catalogue-2', sampleProducts))
  const [offline, setOffline] = useState(false)
  const [templates, setTemplates] = useState<ApiTemplate[]>([])
  const [cart, setCart] = useState<CartLine[]>(() => readLocal('shoppy-bag', []))
  const [saved, setSaved] = useState<string[]>(() => readLocal('shoppy-wishlist', []))
  const [panel, setPanel] = useState<Panel>(null)
  const [detail, setDetail] = useState<Product | null>(null)
  const [creating, setCreating] = useState<Product | null>(null)
  const [signingIn, setSigningIn] = useState<(() => void) | null>(null)
  const [placed, setPlaced] = useState<ApiOrder | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState('new')
  const [shown, setShown] = useState(PAGE)
  const [paysOnline, setPaysOnline] = useState(false)
  const shop = useRef<HTMLElement>(null)

  const loadProducts = useCallback(() => api<ApiProduct[]>('/api/v1/products').then(rows => { const list = rows.map(toProduct); setProducts(list); setOffline(false); saveLocal('shoppy-catalogue-2', list) }), [])
  const loadTemplates = useCallback(() => api<ApiTemplate[]>('/api/v1/design-templates').then(setTemplates), [])
  useEffect(() => {
    loadProducts().catch(() => setOffline(true))
    loadTemplates().catch(() => undefined)
    api<{ payments_enabled: boolean }>('/api/v1/store/config').then(c => setPaysOnline(c.payments_enabled)).catch(() => undefined)
  }, [loadProducts, loadTemplates])
  useEffect(() => { const on = () => { setRoute(location.hash); if (location.hash.startsWith('#/') && !location.hash.startsWith('#/gift/')) window.scrollTo(0, 0) }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on) }, [])
  useEffect(() => {
    const id = route.startsWith('#/gift/') ? decodeURIComponent(route.slice(7)) : ''
    setDetail(id ? products.find(p => p.id === id) ?? null : null)
  }, [route, products])
  useEffect(() => { const on = () => setRoute(location.hash); addEventListener('popstate', on); return () => removeEventListener('popstate', on) }, [])
  useEffect(() => saveLocal('shoppy-bag', cart), [cart])
  useEffect(() => saveLocal('shoppy-wishlist', saved), [saved])
  const signOut = useCallback(() => { try { localStorage.removeItem('shoppy-auth-token'); localStorage.removeItem('shoppy-auth-user') } catch { /* storage blocked */ } setToken(''); setUser(null); setPanel(null); if (location.hash === '#/admin') location.hash = '' }, [])
  useEffect(() => {
    if (!token) return
    // Only a rejected token signs the shopper out; a sleeping server must not.
    api<ApiUser>('/api/v1/auth/me', {}, token).then(setUser).catch(e => { if (e instanceof ApiError && e.status === 401) signOut() })
  }, [token, signOut])

  const rows = cart.flatMap(line => { const product = products.find(p => p.id === line.productId); return product ? [{ ...line, product }] : [] })
  const count = rows.reduce((n, r) => n + r.quantity, 0), total = rows.reduce((n, r) => n + r.quantity * r.product.price, 0)
  const categories = useMemo(() => ['All', ...new Set(products.map(p => p.category))], [products])
  const visible = useMemo(() => {
    const words = query.trim().toLowerCase()
    const list = products.filter(p => (category === 'All' || p.category === category) && (!words || `${p.name} ${p.category} ${p.tag ?? ''} ${p.details.tags.join(' ')} ${p.description}`.toLowerCase().includes(words)))
    return sort === 'low' ? list.sort((a, b) => a.price - b.price) : sort === 'high' ? list.sort((a, b) => b.price - a.price) : list
  }, [products, category, query, sort])
  const designsFor = (p: Product) => templates.filter(t => t.product_id === p.id || !t.product_id)
  const customisable = (p: Product) => (p.category === 'Photo frames' && designsFor(p).length > 0) || templates.some(t => t.product_id === p.id)

  const toggleSaved = (id: string) => setSaved(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  const toShop = (next = 'All') => { setCategory(next); setShown(PAGE); shop.current?.scrollIntoView({ behavior: 'smooth' }) }
  const cardPicture = (id: string) => () => document.querySelector<HTMLElement>(`[data-gift="${CSS.escape(id)}"] .product-pic`)
  // Each gift has its own address, so it can be shared and the phone's Back button closes it.
  const giftHash = (p: Product) => '#/gift/' + encodeURIComponent(p.id)
  const openGift = (p: Product) => {
    if (detail) { history.replaceState(null, '', giftHash(p)); setRoute(giftHash(p)); setDetail(p); return }
    history.pushState(null, '', giftHash(p))
    void productPage().then(() => morph(() => { setRoute(giftHash(p)); setDetail(p) }, cardPicture(p.id), 'open')).catch(() => notify('That gift could not be opened. Check your connection.'))
  }
  const leaveGift = () => { if (location.hash.startsWith('#/gift/')) history.replaceState(null, '', location.pathname + location.search); setRoute(''); setDetail(null) }
  const closeGift = () => { if (detail) morph(leaveGift, cardPicture(detail.id), 'close') }
  const create = (p?: Product) => {
    const choice = p ?? products.find(x => customisable(x) && !x.isDemo) ?? products.find(customisable)
    if (!choice) { notify('The design studio needs a connection. Try again in a moment.'); return }
    leaveGift(); setCreating(choice)
  }
  const addLine = (product: Product, message = '', design?: DesignResult, from?: DOMRect, quantity = 1) => {
    const have = cart.filter(l => l.productId === product.id).reduce((n, l) => n + l.quantity, 0)
    if (have + quantity > product.stock) { notify(`We have ${product.stock} in stock and ${have} in your bag.`); return }
    setCart(list => {
      const same = design ? undefined : list.find(l => l.productId === product.id && !l.design && l.message === message)
      return same ? list.map(l => l === same ? { ...l, quantity: Math.min(20, l.quantity + quantity) } : l) : [...list, { id: crypto.randomUUID?.() ?? String(Date.now() + Math.random()), productId: product.id, quantity, message, design }]
    })
    if (design) void wrapGift(design.previewDataUrl).finally(() => setPanel(open => open ?? 'bag')); else flyToBag(product.image, from)
    notify(product.name + ' added to your bag')
  }
  const signIn = (then: () => void = () => undefined) => setSigningIn(() => then)
  const signedIn = (r: AuthResponse) => {
    try { localStorage.setItem('shoppy-auth-token', r.access_token) } catch { /* session lasts until the tab closes */ }
    saveLocal('shoppy-auth-user', r.user); setToken(r.access_token); setUser(r.user); setSigningIn(null); notify('Signed in as ' + r.user.full_name); signingIn?.()
  }
  const pay = async (order: ApiOrder) => {
    setPanel(null); setPlaced(null)
    try { const paid = await payForOrder(order, token); notify(paid ? 'Payment received' : 'Not paid yet. You can pay from Your orders.'); return paid } catch (e) { notify(errorText(e, 'Payment did not go through. You can try again from Your orders.')); return null }
  }
  const place = async (d: Delivery) => {
    const order = await api<ApiOrder>('/api/v1/orders', { method: 'POST', body: JSON.stringify({ ...d, email: user!.email, items: rows.map(r => ({
      product_id: r.productId, quantity: r.quantity, personalisation_text: [r.design?.message, r.message].filter(Boolean).join(' / ').slice(0, 500), template_id: r.design?.templateId ?? null,
      source_photo_key: r.design?.sourcePhotoKey ?? '', print_artwork_key: r.design?.printArtworkKey ?? '', preview_key: r.design?.previewKey ?? '',
      design_metadata: r.design ? { template_name: r.design.templateName, photo_name: r.design.photoName, source_photo_keys: r.design.sourcePhotoKeys, print_dpi: r.design.printDpi } : {} })) }) }, token)
    setCart([]); setPanel(null); setPlaced(order); petals(); void loadProducts().catch(() => undefined)
    if (paysOnline) { const paid = await pay(order); setPlaced(paid ?? order) }
  }

  const accountClick = () => { if (user && token) setPanel('orders'); else signIn(() => setPanel('orders')) }
  const policy = route.startsWith('#/help/') ? route.slice(7) as PolicyId : null
  if (route === '#/admin') {
    if (user?.role === 'admin' && token) return <Suspense fallback={<Loading />}><Admin token={token} user={user} onSignOut={signOut} onCatalogueChange={() => { void loadProducts().catch(() => undefined); void loadTemplates().catch(() => undefined) }} /></Suspense>
    return <main className="gate"><img src="/real/jharokha.webp" alt="" width="150" /><h1>Store admin</h1><p>{user ? 'This account is not an administrator.' : 'Sign in with an administrator account.'}</p>
      {user ? <button className="btn btn-main" onClick={signOut}>Use another account</button> : <button className="btn btn-main" onClick={() => signIn()}>Sign in</button>}<a className="link" href="#">Back to the shop</a>
      {signingIn && <Account onDone={signedIn} onClose={() => setSigningIn(null)} />}</main>
  }

  return <>
    <a className="skip" href="#gifts">Skip to gifts</a>
    <header className="top"><div className="wrap top-row">
      <Logo onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
      <label className="search"><MagnifyingGlassIcon weight="bold" /><input type="search" aria-label="Search gifts" placeholder="Search gifts" value={query} onChange={e => { setQuery(e.target.value); setShown(PAGE) }} onKeyDown={e => { if (e.key === 'Enter') { e.currentTarget.blur(); toShop(category) } }} /></label>
      <nav className="top-nav" aria-label="Main">
        {user?.role === 'admin' && <a className="nav-btn" href="#/admin"><GaugeIcon weight="duotone" />Admin</a>}
        <button className="nav-btn" onClick={() => create()}><MagicWandIcon weight="duotone" />Create</button>
        <button className="nav-btn" onClick={accountClick}><UserCircleIcon weight="duotone" />{user ? 'Orders' : 'Sign in'}</button>
        <button className="nav-btn" onClick={() => setPanel('saved')}><HeartIcon weight="duotone" />Saved{saved.length > 0 && <i>{saved.length}</i>}</button>
        <button className="nav-btn" data-bag onClick={() => setPanel('bag')}><HandbagIcon weight="duotone" />Bag{count > 0 && <i>{count}</i>}</button></nav>
      {user?.role === 'admin' && <a className="nav-btn top-admin" href="#/admin" aria-label="Admin"><GaugeIcon weight="duotone" /></a>}
    </div></header>

    <main>
      <Hero onCreate={() => create()} onShop={toShop} />
      <Story onSkip={() => toShop()} />
      <section className="wrap shop" id="gifts" ref={shop}>
        <div className="shop-head"><h2>Find their gift</h2><label className="sort">Sort<select value={sort} onChange={e => setSort(e.target.value)}><option value="new">Newest</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option></select></label></div>
        <div className="cat-row" role="group" aria-label="Categories">{categories.map(c => <button key={c} className="chip" aria-pressed={category === c} onClick={() => { setCategory(c); setShown(PAGE) }}>{c}</button>)}{query && <button className="chip" onClick={() => setQuery('')}><XIcon weight="bold" />“{query}”</button>}</div>
        {offline && <p className="hint" role="status">We can’t reach the shop right now, so prices and stock may be out of date. <button className="link" onClick={() => loadProducts().catch(() => notify('Still no connection. Try again shortly.'))}>Try again</button></p>}
        <div className="grid">{visible.slice(0, shown).map(p => <ProductCard key={p.id} product={p} saved={saved.includes(p.id)} customisable={customisable(p)} onOpen={() => openGift(p)} onCreate={() => create(p)} onAdd={from => addLine(p, '', undefined, from)}
          onSave={() => toggleSaved(p.id)} />)}</div>
        {!visible.length && <div className="empty"><h3>No gifts match that</h3><button className="btn btn-main" onClick={() => { setQuery(''); setCategory('All') }}>Show all gifts</button></div>}
        {visible.length > shown && <button className="btn btn-soft more" onClick={() => setShown(n => n + PAGE)}>Show more gifts</button>}
      </section>
      <NameTry onCreate={() => create()} />
      <section className="wrap steps"><h2>From your phone to their hands</h2><ol>
        <li><PaletteIcon weight="duotone" /><div><h3>Design it</h3><p>Pick a frame, add photos, words and stickers. What you see is what we print.</p></div></li>
        <li><PackageIcon weight="duotone" /><div><h3>We make it</h3><p>Your approved design goes to print and is packed by hand.</p></div></li>
        <li><PaperPlaneTiltIcon weight="duotone" /><div><h3>It’s on its way</h3><p>Follow each step in Your orders, from confirmed to delivered.</p></div></li></ol></section>
      <div className="foot-edge"><Wave color="#34123f" back="#c9155b" /></div>
    </main>
    <footer className="foot"><div className="wrap"><Logo />
      <nav aria-label="Help">{(Object.keys(policies) as PolicyId[]).map(id => <a key={id} href={'#/help/' + id}>{policies[id].title}</a>)}<a href="#/admin">Store admin</a></nav><small>© {new Date().getFullYear()} Shoppy</small></div></footer>
    <nav className="dock" aria-label="Quick links">
      <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><HouseIcon weight="duotone" />Home</button>
      <button onClick={() => setPanel('saved')}><HeartIcon weight="duotone" />Saved{saved.length > 0 && <i>{saved.length}</i>}</button>
      <button className="dock-main" onClick={() => create()}><MagicWandIcon weight="fill" />Create</button>
      <button onClick={accountClick}><UserCircleIcon weight="duotone" />{user ? 'Orders' : 'Sign in'}</button>
      <button data-bag onClick={() => setPanel('bag')}><HandbagIcon weight="duotone" />Bag{count > 0 && <i>{count}</i>}</button></nav>

    {panel === 'bag' && <Bag rows={rows} total={total} onClose={() => setPanel(null)} onQuantity={(id, quantity) => setCart(list => quantity < 1 ? list.filter(l => l.id !== id) : list.map(l => l.id === id ? { ...l, quantity } : l))} onCheckout={() => { if (user && token) setPanel('checkout'); else signIn(() => setPanel('checkout')) }} />}
    {panel === 'saved' && <Saved products={products.filter(p => saved.includes(p.id))} onClose={() => setPanel(null)} onOpen={p => { setPanel(null); openGift(p) }} />}
    {panel === 'checkout' && user && <Checkout user={user} total={total} count={count} paysOnline={paysOnline} onPlace={place} onClose={() => setPanel(null)} />}
    {panel === 'orders' && user && <MyOrders user={user} token={token} paysOnline={paysOnline} onPay={pay} onReview={id => { const p = products.find(x => x.id === id); if (p) { setPanel(null); openGift(p) } else notify('That gift is no longer in the shop.') }} onSignOut={signOut} onClose={() => setPanel(null)} />}
    {detail && <Suspense fallback={<Loading />}><ProductPage product={detail} similar={products.filter(p => p.id !== detail.id && p.category === detail.category).slice(0, 4)} customisable={customisable(detail)} saved={saved.includes(detail.id)} token={token} onSave={() => toggleSaved(detail.id)} onOpen={openGift} onSignIn={() => signIn()} onCreate={() => create(detail)} onReviewed={() => void loadProducts().catch(() => undefined)} onClose={closeGift}
      onAdd={(message, quantity, from) => { addLine(detail, message, undefined, from, quantity); leaveGift() }} /></Suspense>}
    {creating && <Suspense fallback={<Loading />}><Studio templates={[...designsFor(creating)].sort((a, b) => Number(b.product_id === creating.id) - Number(a.product_id === creating.id) || templateSlots(a).length - templateSlots(b).length)} productName={creating.name} isSample={creating.isDemo} token={token} onSignIn={() => signIn()} onClose={() => setCreating(null)} onAdd={design => { setCreating(null); addLine(creating, '', design) }} /></Suspense>}
    {signingIn && <Account onDone={signedIn} onClose={() => setSigningIn(null)} />}
    {placed && <Dialog label="Order placed" onClose={() => setPlaced(null)}><div className="empty"><BoxClosing /><h2>Order placed</h2><p><b>{placed.order_number}</b> for {money(Number(placed.subtotal))}</p>
      <p>{placed.payment_status === 'paid' ? 'Payment received. We’ll start on it soon.' : 'It is saved as unpaid. You can follow it in Your orders.'}</p><button className="btn btn-main" onClick={() => { setPlaced(null); setPanel('orders') }}>See your orders</button></div></Dialog>}
    {policy && policy in policies && <Policy id={policy} onClose={() => { location.hash = '' }} />}
  </>
}
const Loading = () => <div className="loading" role="status"><img src="/real/rose.webp" alt="" width="60" /><span>Opening</span></div>
