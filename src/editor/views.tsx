import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { pageHref, titleOf, useWiki, wiki } from '../wiki'
import { Icon } from '../ui/icons'
import { openLightbox } from '../ui/common'

const CALLOUT_ICONS = ['info', 'alert', 'lock', 'pen', 'bulb', 'check']
const CALLOUT_TONES = ['purple', 'yellow', 'red', 'green', 'gray']
const next = (all: string[], v: string) => all[(all.indexOf(v) + 1) % all.length]

export function CalloutView({ node, editor, updateAttributes }: NodeViewProps) {
  const { icon, tone } = node.attrs
  const edit = editor.isEditable
  return (
    <NodeViewWrapper className="callout" data-tone={tone}>
      <div className="callout-icon" contentEditable={false}>
        {edit ? (
          <button type="button" title="아이콘 바꾸기" aria-label="콜아웃 아이콘 바꾸기" onClick={() => updateAttributes({ icon: next(CALLOUT_ICONS, icon) })}><Icon name={icon} size={20} /></button>
        ) : <Icon name={icon} size={20} />}
      </div>
      <NodeViewContent className="callout-body" />
      {edit && <button type="button" contentEditable={false} className="callout-tone" title="색 바꾸기" aria-label="콜아웃 색 바꾸기" onClick={() => updateAttributes({ tone: next(CALLOUT_TONES, tone) })} />}
    </NodeViewWrapper>
  )
}

export function FlowView({ node, editor, getPos }: NodeViewProps) {
  const add = () => {
    const pos = getPos()! + node.nodeSize - 1
    editor.chain().insertContentAt(pos, { type: 'flowStep', content: [{ type: 'paragraph' }] }).setTextSelection(pos + 2).focus().run()
  }
  return (
    <NodeViewWrapper className="flow-wrap">
      <NodeViewContent className="flow" />
      {editor.isEditable && <button type="button" contentEditable={false} className="flow-add" onClick={add} aria-label="흐름도 단계 추가" title="단계 추가"><Plus size={16} /></button>}
    </NodeViewWrapper>
  )
}

export function ImageView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const { path, alt, width } = node.attrs
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const retried = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const load = () => {
    setError(false)
    ;(wiki.shared ? wiki.shared.image(path) : wiki.store.imageUrl(path)).then(setUrl, () => setError(true))
  }
  useEffect(load, [path])
  const resize = (e: React.PointerEvent) => {
    e.preventDefault()
    const el = box.current!
    const start = { x: e.clientX, w: el.offsetWidth }
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const move = (m: Event) => void (el.style.width = Math.max(120, start.w + (m as PointerEvent).clientX - start.x) + 'px')
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', () => {
      target.removeEventListener('pointermove', move)
      updateAttributes({ width: Math.round(el.offsetWidth) })
    }, { once: true })
  }
  return (
    <NodeViewWrapper as="figure" className={'wiki-image' + (selected ? ' selected' : '')}>
      <div ref={box} className="img-box" style={{ width: width ? `${Number(width)}px` : undefined }} contentEditable={false}>
        {error ? (
          <div className="img-error">이미지를 불러오지 못했습니다. <button type="button" className="link" onClick={load}>다시 불러오기</button></div>
        ) : url ? (
          <button type="button" className="zoom" aria-label={(alt || '이미지') + ' 크게 보기'} onClick={() => openLightbox(url, alt)}>
            <img src={url} alt={alt} draggable={false} onError={() => { if (retried.current) return setError(true); retried.current = true; load() }} />
          </button>
        ) : <div className="img-wait" />}
        {editor.isEditable && url && (
          <>
            <span className="img-resize" onPointerDown={resize} title="끌어서 크기 조절" />
            <div className="img-tools">
              <button type="button" onClick={() => updateAttributes({ width: 300 })}>작게</button>
              <button type="button" onClick={() => updateAttributes({ width: 440 })}>중간</button>
              <button type="button" onClick={() => updateAttributes({ width: null })}>전체</button>
              <button type="button" onClick={() => { const v = prompt('이미지 설명(화면 낭독기용)', alt); if (v !== null) updateAttributes({ alt: v.slice(0, 300) }) }}>대체 글</button>
            </div>
          </>
        )}
      </div>
      <NodeViewContent<'figcaption'> as="figcaption" className={node.content.size ? '' : 'empty'} />
    </NodeViewWrapper>
  )
}

function usePage(id: string) {
  const p = useWiki((s) => s.pages).find((x) => x.id === id)
  return p && !p.trashed_at ? p : null
}
const goneText = () => (wiki.shared ? '공유되지 않은 페이지' : '삭제되었거나 볼 수 없는 페이지')
export function MentionView({ node }: NodeViewProps) {
  const p = usePage(node.attrs.page)
  return (
    <NodeViewWrapper as="span" className="mention-wrap">
      {p ? <a className="mention" href={pageHref(p.id)} contentEditable={false}><Icon name={p.icon} size={18} />{titleOf(p)}</a>
        : <span className="mention gone">{goneText()}</span>}
    </NodeViewWrapper>
  )
}
export function PageCardView({ node, editor, updateAttributes }: NodeViewProps) {
  const p = usePage(node.attrs.page)
  const pages = useWiki((s) => s.pages)
  return (
    <NodeViewWrapper className="page-card">
      {p ? <a href={pageHref(p.id)} contentEditable={false}><Icon name={p.icon} size={24} stroke={1.5} /><b>{titleOf(p)}</b></a>
        : editor.isEditable && !node.attrs.page ? (
          <select contentEditable={false} className="field" aria-label="연결할 페이지" value="" onChange={(e) => updateAttributes({ page: e.target.value })}>
            <option value="">연결할 페이지를 고르세요</option>
            {pages.filter((x) => !x.trashed_at).map((x) => <option key={x.id} value={x.id}>{titleOf(x)}</option>)}
          </select>
        ) : <span contentEditable={false} className="gone">{goneText()}</span>}
      <NodeViewContent className={'page-card-desc' + (node.content.size ? '' : ' empty')} />
    </NodeViewWrapper>
  )
}

export function TocView({ editor }: NodeViewProps) {
  const read = () => {
    const out: { pos: number; text: string; level: number }[] = []
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === 'heading' && n.textContent) out.push({ pos, text: n.textContent, level: n.attrs.level })
      return n.type.name !== 'paragraph'
    })
    return out
  }
  const [items, setItems] = useState(read)
  useEffect(() => {
    const f = () => setItems(read())
    f()
    editor.on('update', f)
    return () => void editor.off('update', f)
  }, [editor])
  const top = Math.min(...items.map((i) => i.level))
  const jump = (pos: number) => (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <NodeViewWrapper as="nav" className="toc" contentEditable={false} aria-label="이 페이지 목차">
      {items.length ? items.map((i) => <button type="button" key={i.pos} data-depth={i.level - top} onClick={() => jump(i.pos)}>{i.text}</button>)
        : <span className="muted">제목을 추가하면 목차가 표시됩니다.</span>}
    </NodeViewWrapper>
  )
}
