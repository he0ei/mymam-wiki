import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Modal({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
  }, [])
  return createPortal(
    <dialog ref={ref} className={'modal ' + className} aria-label={title} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose() }} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="modal-in">
        <header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><X size={20} /></button></header>
        {children}
      </div>
    </dialog>, document.body)
}

export function Popover({ rect, onClose, children, label, className = '' }: { rect: DOMRect; onClose: () => void; children: ReactNode; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: rect.left, top: rect.bottom + 4 })
  useEffect(() => {
    const el = ref.current!
    const { width, height } = el.getBoundingClientRect()
    setPos({ left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)), top: rect.bottom + 4 + height > innerHeight ? Math.max(8, Math.min(rect.top - height - 4, innerHeight - height - 8)) : rect.bottom + 4 })
    const from = document.activeElement as HTMLElement | null
    el.querySelector<HTMLElement>('input,button')?.focus()
    const down = (e: PointerEvent) => !el.contains(e.target as globalThis.Node) && onClose()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); from?.focus() }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const all = [...el.querySelectorAll<HTMLElement>('button')]
      const i = all.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus()
    }
    document.addEventListener('pointerdown', down, true)
    el.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down, true); el.removeEventListener('keydown', key) }
  }, [])
  return createPortal(<div ref={ref} className={'menu ' + className} role="dialog" aria-label={label} style={pos}>{children}</div>, document.body)
}

/** 버튼을 누르면 열리는 작은 메뉴 */
export function MenuButton({ label, icon, children, className = 'icon-btn' }: { label: string; icon: ReactNode; children: (close: () => void) => ReactNode; className?: string }) {
  const [rect, setRect] = useState<DOMRect | null>(null)
  return (
    <>
      <button type="button" className={className} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={!!rect} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setRect(e.currentTarget.getBoundingClientRect()) }}>{icon}</button>
      {rect && <Popover rect={rect} label={label} onClose={() => setRect(null)}>{children(() => setRect(null))}</Popover>}
    </>
  )
}

export function openLightbox(url: string, alt: string) {
  const d = document.createElement('dialog')
  d.className = 'lightbox'
  d.setAttribute('aria-label', '이미지 크게 보기')
  const img = document.createElement('img')
  img.src = url
  img.alt = alt
  d.append(img)
  d.addEventListener('click', () => d.close())
  d.addEventListener('close', () => d.remove())
  document.body.append(d)
  d.showModal()
}
