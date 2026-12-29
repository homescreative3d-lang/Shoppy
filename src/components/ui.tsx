import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { XIcon } from '@phosphor-icons/react'

/** A native <dialog>, so focus trapping, Escape and stacking come from the browser. */
export function Dialog({ label, variant = 'card', onClose, children }: { label: string; variant?: 'card' | 'wide' | 'drawer' | 'full' | 'product'; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; if (el && !el.open) el.showModal(); return () => el?.close() }, [])
  return <dialog ref={ref} className={'dialog dialog-' + variant} aria-label={label}
    onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose() } }} onPointerDown={e => { if (e.target === ref.current) onClose() }}>
    <div className="dialog-body"><button className="icon-btn dialog-close" aria-label="Close" onClick={onClose}><XIcon weight="bold" /></button>{children}</div>
  </dialog>
}

type Ask = { title: string; detail?: ReactNode; action: string; danger?: boolean }
type Ui = { notify: (text: string) => void; confirm: (ask: Ask) => Promise<boolean> }
const UiContext = createContext<Ui>({ notify: () => undefined, confirm: async () => false })
export const useUi = () => useContext(UiContext)

export function UiProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<(Ask & { answer: (yes: boolean) => void }) | null>(null)
  const [text, setText] = useState('')
  const toast = useRef<HTMLDivElement>(null)
  const timer = useRef(0)
  const notify = useCallback((next: string) => {
    setText(next)
    // Re-opening the popover lifts the message above any dialog that is open.
    const el = toast.current
    try { el?.hidePopover?.() } catch { /* was not open */ }
    try { el?.showPopover?.() } catch { /* older browsers show it in place */ }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { setText(''); try { el?.hidePopover?.() } catch { /* already hidden */ } }, 4200)
  }, [])
  const confirm = useCallback((next: Ask) => new Promise<boolean>(resolve => setAsk({ ...next, answer: yes => { setAsk(null); resolve(yes) } })), [])
  const [ui] = useState<Ui>({ notify, confirm })
  return <UiContext.Provider value={ui}>{children}
    {ask && <Dialog label={ask.title} onClose={() => ask.answer(false)}><h2>{ask.title}</h2>{ask.detail && <div className="confirm-detail">{ask.detail}</div>}
      <div className="row-end"><button className="btn btn-quiet" onClick={() => ask.answer(false)}>Go back</button><button className={'btn ' + (ask.danger ? 'btn-danger' : 'btn-main')} onClick={() => ask.answer(true)}>{ask.action}</button></div></Dialog>}
    <div ref={toast} popover="manual" className={'toast' + (text ? ' is-on' : '')} role="status">{text}</div>
  </UiContext.Provider>
}

export const Empty = ({ art, title, children }: { art: string; title: string; children?: ReactNode }) =>
  <div className="empty"><img src={`/real/${art}.webp`} alt="" width="110" /><h3>{title}</h3>{children}</div>
