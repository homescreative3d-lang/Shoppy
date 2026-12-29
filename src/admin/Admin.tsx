import { useEffect, useState } from 'react'
import { ChartBarIcon, FrameCornersIcon, GearSixIcon, PackageIcon, SignOutIcon, StorefrontIcon, TruckIcon, UsersThreeIcon } from '@phosphor-icons/react'
import { api, type ApiOrder, type ApiProduct, type ApiUser, type OrderStatus } from '../lib/api'
import { toProduct, type Product } from '../data/products'
import { errorText } from '../lib/store'
import { useUi } from '../components/ui'
import Logo from '../components/Logo'
import Today from './Today'
import Orders from './Orders'
import Products from './Products'
import Templates from './Templates'
import { Customers, Settings } from './People'

export type AdminTab = 'today' | 'orders' | 'products' | 'frames' | 'customers' | 'settings'
const tabs = [
  { id: 'today', label: 'Today', Icon: ChartBarIcon }, { id: 'orders', label: 'Orders', Icon: TruckIcon }, { id: 'products', label: 'Products', Icon: PackageIcon },
  { id: 'frames', label: 'Frames', Icon: FrameCornersIcon }, { id: 'customers', label: 'Customers', Icon: UsersThreeIcon }, { id: 'settings', label: 'Settings', Icon: GearSixIcon },
] as const
export const nextStatuses: Record<OrderStatus, OrderStatus[]> = { new: ['confirmed', 'cancelled'], confirmed: ['preparing', 'cancelled'], preparing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] }
export const statusLabel: Record<OrderStatus, string> = { new: 'New', confirmed: 'Confirmed', preparing: 'Preparing', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' }

export default function Admin({ token, user, onSignOut, onCatalogueChange }: { token: string; user: ApiUser; onSignOut: () => void; onCatalogueChange: () => void }) {
  const { notify } = useUi()
  const [tab, setTab] = useState<AdminTab>('today')
  const [orders, setOrders] = useState<ApiOrder[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [loaded, setLoaded] = useState(false)
  const load = () => Promise.all([api<ApiOrder[]>('/api/v1/admin/orders', {}, token), api<ApiProduct[]>('/api/v1/products')])
    .then(([o, p]) => { setOrders(o); setProducts(p.map(toProduct)); setLoaded(true) }).catch(e => notify(errorText(e, 'The store data could not be loaded.')))
  useEffect(() => { void load() }, [token])
  const changeProducts = (next: (list: Product[]) => Product[]) => { setProducts(next); onCatalogueChange() }
  const fresh = orders.filter(o => o.status === 'new').length
  return <div className="admin">
    <nav className="admin-nav" aria-label="Admin"><Logo />
      <div className="admin-tabs">{tabs.map(({ id, label, Icon }) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); scrollTo(0, 0) }}><Icon weight={tab === id ? 'fill' : 'duotone'} /><span>{label}</span>{id === 'orders' && fresh > 0 && <i>{fresh}</i>}</button>)}</div>
      <div className="admin-out"><a href="#"><StorefrontIcon weight="duotone" /><span>View shop</span></a><button onClick={onSignOut}><SignOutIcon weight="duotone" /><span>Sign out</span></button></div></nav>
    <main className="admin-main">
      {!loaded ? <p role="status">Loading your store</p> : <>
        {tab === 'today' && <Today orders={orders} products={products} name={user.full_name} go={setTab} />}
        {tab === 'orders' && <Orders orders={orders} token={token} onRefresh={load} onChange={o => { setOrders(list => list.map(x => x.id === o.id ? o : x)); if (o.status === 'cancelled') { void load(); onCatalogueChange() } }} />}
        {tab === 'products' && <Products products={products} token={token} onChange={changeProducts} />}
        {tab === 'frames' && <Templates products={products} token={token} onChange={onCatalogueChange} />}
        {tab === 'customers' && <Customers orders={orders} token={token} />}
        {tab === 'settings' && <Settings token={token} user={user} />}</>}
    </main></div>
}
