import { ImageUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BASE, FONT, isColor, PLAIN, warnings, WIDTH } from '../design'
import type { Design } from '../store/types'
import { wiki } from '../wiki'
import { useLogo } from './Brand'

const KEYS = ['accent', 'ink', 'font_size', 'width', 'name', 'logo'] as const
const same = (a: Design, b: Design) => KEYS.every((k) => a[k] === b[k])
/** 기본값과 같은 값은 비워 둔다 */
const tidy = (d: Design): Design => {
  const name = d.name?.trim() || null
  return {
    accent: d.accent === BASE.accent ? null : d.accent, ink: d.ink === BASE.ink ? null : d.ink,
    font_size: d.font_size === BASE.font_size ? null : d.font_size, width: d.width === BASE.width ? null : d.width,
    name: name === BASE.name ? null : name, logo: d.logo,
  }
}

/** 뒤에 보이는 위키가 그대로 미리 보기가 된다. 저장하지 않고 닫으면 원래대로 돌아간다. */
export function DesignPanel({ onClose }: { onClose: () => void }) {
  const [saved] = useState<Design>(() => wiki.state.design ?? PLAIN)
  const [draft, setDraft] = useState(saved)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLElement>(null)
  const logo = useLogo(draft.logo)
  useEffect(() => { wiki.set({ preview: draft }) }, [draft])
  useEffect(() => { box.current?.focus(); return () => wiki.set({ preview: null }) }, [])
  const set = (p: Partial<Design>) => setDraft((d) => ({ ...d, ...p }))
  const next = tidy(draft)
  const bad = warnings(draft)

  const save = async () => {
    if (bad.length && !confirm(`${bad.join('\n')}\n\n그래도 이 색으로 저장할까요?`)) return
    setBusy(true)
    const ok = await wiki.run(async () => { await wiki.store.saveDesign(next); wiki.set({ design: next }) }, '디자인을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.')
    setBusy(false)
    if (ok) { wiki.toast('화면 디자인을 저장했어요. 모두에게 적용돼요.'); onClose() }
  }
  const upload = async (f?: File) => {
    if (!f) return
    setBusy(true)
    await wiki.run(async () => set({ logo: await wiki.store.uploadImage(f) }), '로고를 올리지 못했어요.')
    setBusy(false)
  }
  return (
    <section ref={box} className="design" role="dialog" aria-label="화면 디자인" tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) onClose() }}>
      <header><h2>화면 디자인</h2><button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><X size={20} /></button></header>
      <p className="muted">바꾸면 뒤 화면에 바로 보여요. 저장하면 멤버와 링크로 보는 사람 모두에게 적용돼요.</p>
      <Color label="포인트 색" value={draft.accent ?? BASE.accent} onChange={(accent) => set({ accent })} />
      <Color label="글자 색" value={draft.ink ?? BASE.ink} onChange={(ink) => set({ ink })} />
      {bad.map((w) => <p className="warn" role="alert" key={w}>{w}</p>)}
      <Range label="본문 글자 크기" unit="px" {...FONT} step={1} value={draft.font_size ?? BASE.font_size} onChange={(font_size) => set({ font_size })} />
      <Range label="본문 폭" unit="px" {...WIDTH} step={40} value={draft.width ?? BASE.width} onChange={(width) => set({ width })} />
      <div className="set"><label htmlFor="design-name">위키 이름</label>
        <input id="design-name" className="field" maxLength={30} placeholder={BASE.name} value={draft.name ?? ''} onChange={(e) => set({ name: e.target.value.replace(/[<>\p{Cc}]/gu, '') || null })} /></div>
      <div className="set"><span>로고</span>
        <div className="logo-set">
          {logo && <img src={logo} alt="올린 로고" />}
          <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}><ImageUp size={16} />{draft.logo ? '다른 이미지' : '이미지 올리기'}</button>
          {draft.logo && <button type="button" className="btn" disabled={busy} onClick={() => set({ logo: null })}>빼기</button>}
          <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" aria-label="로고 이미지" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        </div></div>
      <footer>
        <button type="button" className="btn" disabled={busy || same(next, PLAIN)} onClick={() => setDraft(PLAIN)}>기본값으로 되돌리기</button>
        <button type="button" className="btn primary" disabled={busy || same(next, tidy(saved))} onClick={() => void save()}>저장</button>
      </footer>
    </section>
  )
}

function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const type = (v: string) => {
    setText(v)
    const hex = ('#' + v.trim().replace(/^#/, '')).toLowerCase()
    if (isColor(hex)) onChange(hex)
  }
  return (
    <div className="set"><span>{label}</span>
      <div className="color">
        <input type="color" value={value} aria-label={`${label} 고르기`} onChange={(e) => onChange(e.target.value.toLowerCase())} />
        <input className="field" value={text} maxLength={7} spellCheck={false} aria-label={`${label} 코드`} onChange={(e) => type(e.target.value)} onBlur={() => setText(value)} />
      </div></div>
  )
}
function Range({ label, unit, value, onChange, ...r }: { label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return <div className="set"><label>{label}<output>{value}{unit}</output></label><input type="range" {...r} value={value} aria-label={label} aria-valuetext={`${value}${unit}`} onChange={(e) => onChange(Number(e.target.value))} /></div>
}
