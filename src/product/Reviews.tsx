import { useEffect, useState, type FormEvent } from 'react'
import { SealCheckIcon, StarIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { api, type ApiReview } from '../lib/api'
import { errorText } from '../lib/store'

export const Stars = ({ value }: { value: number }) => <span className="stars" role="img" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map(n => <StarIcon key={n} weight={value >= n - .25 ? 'fill' : value >= n - .75 ? 'duotone' : 'regular'} />)}</span>

/** Reviews come only from people whose order was delivered; the API enforces it. */
export default function Reviews({ productId, token, isSample, onSignIn, onChange }: { productId: string; token: string; isSample: boolean; onSignIn: () => void; onChange: () => void }) {
  const [list, setList] = useState<ApiReview[] | null>(null)
  const [mine, setMine] = useState<{ can_review: boolean; review: ApiReview | null } | null>(null)
  const [form, setForm] = useState<{ rating: number; title: string; text: string } | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const base = '/api/v1/products/' + encodeURIComponent(productId)
  const load = () => api<ApiReview[]>(base + '/reviews').then(setList).catch(() => setList([]))
  useEffect(() => { void load() }, [productId])
  useEffect(() => { setMine(null); if (token) api<{ can_review: boolean; review: ApiReview | null }>(base + '/my-review', {}, token).then(setMine).catch(() => undefined) }, [productId, token])
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (!form || busy) return
    if (!form.rating) { setProblem('Choose a star rating.'); return }
    try { setBusy(true); setProblem(''); const review = await api<ApiReview>(base + '/my-review', { method: 'PUT', body: JSON.stringify(form) }, token); setMine({ can_review: true, review }); setForm(null); await load(); onChange() }
    catch (error) { setProblem(errorText(error, 'Your review was not saved.')) } finally { setBusy(false) }
  }
  const count = list?.length ?? 0, average = count ? list!.reduce((n, r) => n + r.rating, 0) / count : 0
  return <section className="reviews" id="reviews"><h3>Reviews</h3>
    {!list ? <p className="hint">Loading reviews</p> : count === 0 ? <p className="hint">{isSample ? 'Samples can’t be bought, so they have no reviews.' : 'No reviews yet. They open to buyers once their order is delivered.'}</p>
      : <div className="score"><div><b>{average.toFixed(1)}</b><Stars value={average} /><span>{count} {count === 1 ? 'review' : 'reviews'}</span></div>
        <ul>{[5, 4, 3, 2, 1].map(n => { const c = list.filter(r => r.rating === n).length; return <li key={n}><span>{n} star</span><i><b style={{ width: c / count * 100 + '%' }} /></i><span>{c}</span></li> })}</ul></div>}
    {!isSample && (!token ? <button className="btn btn-quiet" onClick={onSignIn}>Sign in to review a delivered gift</button>
      : mine?.can_review && !form && <button className="btn btn-soft" onClick={() => setForm({ rating: mine.review?.rating ?? 0, title: mine.review?.title ?? '', text: mine.review?.text ?? '' })}>{mine.review ? 'Edit your review' : 'Write a review'}</button>)}
    {form && <form className="stack review-form" onSubmit={e => void send(e)}><fieldset className="star-pick"><legend>Your rating</legend>{[1, 2, 3, 4, 5].map(n => <button type="button" key={n} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} aria-pressed={form.rating === n} onClick={() => setForm({ ...form, rating: n })}><StarIcon weight={form.rating >= n ? 'fill' : 'regular'} /></button>)}</fieldset>
      <label className="field">Title<input maxLength={120} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label><label className="field">How was it?<textarea rows={3} maxLength={2000} value={form.text} onChange={e => setForm({ ...form, text: e.target.value })} /><small>Your first name will be shown.</small></label>
      {problem && <p className="warn" role="alert"><WarningCircleIcon weight="fill" />{problem}</p>}<div className="choices"><button className="btn btn-main" disabled={busy}>{busy ? 'Saving' : 'Publish review'}</button><button type="button" className="btn btn-quiet" onClick={() => setForm(null)}>Cancel</button></div></form>}
    {list?.map(r => <article className="review" key={r.id}><header><Stars value={r.rating} /><b>{r.author_name}</b><span className="field-ok"><SealCheckIcon weight="fill" />Bought it</span><time>{new Date(r.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</time></header>{r.title && <h4>{r.title}</h4>}{r.text && <p>{r.text}</p>}{r.reply && <p className="review-reply"><b>Shoppy replied</b>{r.reply}</p>}</article>)}
  </section>
}
