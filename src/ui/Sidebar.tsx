import { ChevronRight, Ellipsis, LayoutTemplate, Lock, LogOut, Palette, Plus, Search, Trash2, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ROLE_NAME, type PageMeta } from '../store/types'
import { ancestors, buildTree, flatten, isInside, positionAt, type Node } from '../store/tree'
import { go, pageHref, savers, titleOf, useWiki, wiki } from '../wiki'
import { Brand } from './Brand'
import { MenuButton, Modal } from './common'
import { Icon } from './icons'

const OPEN_KEY = 'mymam-wiki-open'
const readOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') } catch { return {} } }

/** 양식이 있으면 고르는 창을 열고, 없으면 바로 빈 문서를 만든다 */
export function newPage(parent_id: string | null) {
  if (wiki.state.templates.length) wiki.set({ creating: { parent_id } })
  else void createPage(parent_id)
}
/** 양식은 만드는 순간의 내용을 복사한다. 제목은 비워 두어 바로 쓰게 한다. */
export async function createPage(parent_id: string | null, template?: string) {
  const sib = wiki.state.pages.filter((p) => p.parent_id === parent_id && !p.trashed_at).sort((a, b) => a.position - b.position)
  const id = crypto.randomUUID()
  return wiki.run(async () => {
    const t = template ? await wiki.store.getTemplate(template) : null
    const page = await wiki.store.createPage({ id, parent_id, position: positionAt(sib, sib.length), ...(t && { draft: { title: '', icon: t.icon, props: t.props, content: t.content } }) })
    wiki.set({ pages: [...wiki.state.pages, page] })
    go(id)
  }, '페이지를 만들지 못했습니다.')
}
export async function renamePage(p: PageMeta, title: string) {
  if (title === p.title) return
  await wiki.run(async () => {
    const open = savers.get(p.id)
    if (open) { open.edit({ title }); wiki.patchPage(p.id, { title }); return }
    const full = await wiki.store.getPage(p.id)
    const r = await wiki.store.savePage(p.id, { title, icon: full.icon, props: full.props, content: full.content }, full.version)
    if (r.ok) wiki.patchPage(p.id, r.page)
    else wiki.toast('다른 사람이 방금 이 페이지를 고쳤습니다. 다시 시도해 주세요.')
  }, '이름을 바꾸지 못했습니다.')
}
export async function trashPage(p: PageMeta) {
  await wiki.run(async () => {
    await savers.get(p.id)?.flush()
    await wiki.store.trashPage(p.id, true)
    const here = location.hash.slice(4)
    const inside = isInside(wiki.state.pages, here, p.id)
    wiki.patchPage(p.id, { trashed_at: new Date().toISOString() })
    if (inside) { const next = buildTree(wiki.state.pages)[0]; if (next) go(next.id); else location.hash = '/' }
    wiki.toast(`‘${titleOf(p)}’ 페이지를 휴지통으로 옮겼습니다.`)
  }, '휴지통으로 옮기지 못했습니다.')
}
async function move(id: string, parent: string | null, index: number, sib: PageMeta[]) {
  const position = positionAt(sib, index)
  if (await wiki.run(() => wiki.store.movePage(id, parent, position), '페이지를 옮기지 못했습니다.')) wiki.patchPage(id, { parent_id: parent, position })
}

type Drop = { id: string; zone: 'before' | 'inside' | 'after' } | null

export function Sidebar({ current, onSearch, onMembers, onTrash, onDesign, onSignOut }: { current: string; onSearch: () => void; onMembers: () => void; onDesign: () => void; onTrash: () => void; onSignOut: () => void }) {
  const pages = useWiki((s) => s.pages)
  const me = useWiki((s) => s.me)!
  const hidden = useWiki((s) => s.hidden)
  const requests = useWiki((s) => s.requests)
  const edit = wiki.canEdit
  const tree = useMemo(() => buildTree(pages), [pages])
  const [open, setOpen] = useState(readOpen)
  const [drag, setDrag] = useState<string | null>(null)
  const [drop, setDrop] = useState<Drop>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [moving, setMoving] = useState<PageMeta | null>(null)
  const toggle = (id: string, v: boolean) => setOpen((o) => { const n = { ...o, [id]: v }; try { localStorage.setItem(OPEN_KEY, JSON.stringify(n)) } catch { /* 저장 못 해도 화면은 동작한다 */ } return n })
  const isOpen = (id: string) => open[id] ?? true

  const dropOn = (n: Node, siblings: Node[]) => {
    const d = drop
    const id = drag
    setDrag(null); setDrop(null)
    if (!id || !d || isInside(pages, n.id, id)) return
    if (d.zone === 'inside') { toggle(n.id, true); return void move(id, n.id, n.children.filter((c) => c.id !== id).length, n.children.filter((c) => c.id !== id)) }
    const sib = siblings.filter((s) => s.id !== id)
    const i = sib.findIndex((s) => s.id === n.id)
    void move(id, n.parent_id, d.zone === 'before' ? i : i + 1, sib)
  }

  const row = (n: Node, siblings: Node[], depth: number) => {
    const i = siblings.indexOf(n)
    const opened = isOpen(n.id)
    return (
      <li key={n.id}>
        <div className={'row' + (n.id === current ? ' on' : '') + (drop?.id === n.id ? ' drop-' + drop.zone : '') + (drag === n.id ? ' dragging' : '')} style={{ paddingLeft: 12 + depth * 16 }}
          draggable={edit && renaming !== n.id}
          onDragStart={(e) => { setDrag(n.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', titleOf(n)) }}
          onDragEnd={() => { setDrag(null); setDrop(null) }}
          onDragOver={(e) => {
            if (!drag || isInside(pages, n.id, drag)) return
            e.preventDefault()
            const b = e.currentTarget.getBoundingClientRect()
            const y = (e.clientY - b.top) / b.height
            const zone = y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'
            if (drop?.id !== n.id || drop.zone !== zone) setDrop({ id: n.id, zone })
          }}
          onDrop={(e) => { e.preventDefault(); dropOn(n, siblings) }}>
          {n.children.length ? <button type="button" className="twist" aria-label={opened ? '하위 페이지 접기' : '하위 페이지 펼치기'} aria-expanded={opened} onClick={() => toggle(n.id, !opened)}><ChevronRight size={16} /></button> : <span className="twist" />}
          {renaming === n.id ? (
            <input autoFocus defaultValue={n.title} maxLength={200} aria-label="페이지 이름" onFocus={(e) => e.target.select()}
              onBlur={(e) => { setRenaming(null); void renamePage(n, e.target.value.trim()) }}
              onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = n.title; e.currentTarget.blur() } }} />
          ) : (
            <a href={pageHref(n.id)} draggable={false} aria-current={n.id === current ? 'page' : undefined} onDoubleClick={() => edit && setRenaming(n.id)}><Icon name={n.icon} /><span>{titleOf(n)}</span>{hidden.includes(n.id) && <i className="lock-mark" role="img" aria-label="멤버만 보기" title="멤버만 보기"><Lock size={14} /></i>}</a>
          )}
          {edit && renaming !== n.id && (
            <span className="row-tools">
              <MenuButton label={`${titleOf(n)} 메뉴`} icon={<Ellipsis size={16} />}>
                {(close) => (
                  <>
                    <button type="button" onClick={() => { close(); setRenaming(n.id) }}>이름 바꾸기</button>
                    <button type="button" onClick={() => { close(); toggle(n.id, true); newPage(n.id) }}>하위 페이지 추가</button>
                    <button type="button" disabled={i === 0} onClick={() => { close(); const s = siblings.filter((x) => x !== n); void move(n.id, n.parent_id, i - 1, s) }}>위로 옮기기</button>
                    <button type="button" disabled={i === siblings.length - 1} onClick={() => { close(); const s = siblings.filter((x) => x !== n); void move(n.id, n.parent_id, i + 1, s) }}>아래로 옮기기</button>
                    <button type="button" onClick={() => { close(); setMoving(n) }}>다른 페이지 아래로 옮기기</button>
                    <button type="button" className="danger" onClick={() => { close(); void trashPage(n) }}>휴지통으로 옮기기</button>
                  </>
                )}
              </MenuButton>
              <button type="button" className="icon-btn" aria-label={`${titleOf(n)} 아래에 페이지 추가`} title="하위 페이지 추가" onClick={() => { toggle(n.id, true); newPage(n.id) }}><Plus size={16} /></button>
            </span>
          )}
        </div>
        {opened && n.children.length > 0 && <ul>{n.children.map((c) => row(c, n.children, depth + 1))}</ul>}
      </li>
    )
  }

  return (
    <>
      <Brand />
      <button type="button" className="find" onClick={onSearch}><Search size={18} /><span>페이지 검색</span><kbd>{/Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd></button>
      <div className="sec"><span>페이지</span>{edit && <button type="button" className="icon-btn" aria-label="새 페이지" title="새 페이지" onClick={() => newPage(null)}><Plus size={16} /></button>}</div>
      <nav className="tree" aria-label="페이지"><ul>{tree.map((n) => row(n, tree, 0))}</ul>{!tree.length && <p className="muted pad">아직 페이지가 없습니다.</p>}</nav>
      <div className="side-foot">
        {edit && <button type="button" onClick={onTrash}><Trash2 size={18} />휴지통</button>}
        {wiki.canDesign && <button type="button" aria-current={current === 'templates' ? 'page' : undefined} onClick={() => { location.hash = '/t' }}><LayoutTemplate size={18} />문서 양식</button>}
        {wiki.canDesign && <button type="button" onClick={onDesign}><Palette size={18} />화면 디자인</button>}
        {me.role === 'owner' && <button type="button" onClick={onMembers}><Users size={18} />멤버 관리{requests.length > 0 && <span className="count" aria-label={`가입 신청 ${requests.length}건`}>{requests.length}</span>}</button>}
        <div className="who"><span><b>{me.display_name}</b><small>{ROLE_NAME[me.role]}</small></span><button type="button" className="icon-btn" aria-label="로그아웃" title="로그아웃" onClick={onSignOut}><LogOut size={18} /></button></div>
      </div>
      {moving && (
        <Modal title={`‘${titleOf(moving)}’ 옮기기`} onClose={() => setMoving(null)}>
          <div className="pick-list">
            {[null, ...flatten(tree).filter((p) => !isInside(pages, p.id, moving.id))].map((t) => (
              <button type="button" key={t?.id ?? 'root'} disabled={moving.parent_id === (t?.id ?? null)} onClick={() => {
                const sib = (t ? t.children : tree).filter((s) => s.id !== moving.id)
                if (t) toggle(t.id, true)
                void move(moving.id, t?.id ?? null, sib.length, sib)
                setMoving(null)
              }}>{t ? <><Icon name={t.icon} />{[...ancestors(pages, t.id), t].map(titleOf).join(' / ')}</> : '맨 위 단계로'}</button>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
