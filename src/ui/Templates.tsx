import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TemplateMeta } from '../store/types'
import { savers, templateHref, titleOf, useWiki, when, wiki } from '../wiki'
import { Modal } from './common'
import { Icon } from './icons'
import { ConflictBanner, DocBody, MenuBtn, SaveBadge, useSaver, type Source } from './PageView'
import { createPage } from './Sidebar'

const SOURCE: Source = {
  noun: '양식',
  get: (id) => wiki.store.getTemplate(id),
  store: { savePage: (id, draft, base) => wiki.store.saveTemplate(id, draft, base) },
  href: templateHref,
  patch: (id, p) => wiki.patchTemplate(id, p),
}

/** 새 문서를 빈 문서로 시작할지 양식으로 시작할지 고른다 */
export function NewPageDialog({ parent_id, onClose }: { parent_id: string | null; onClose: () => void }) {
  const templates = useWiki((s) => s.templates)
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => first.current?.focus(), [])
  const make = async (template?: string) => { setBusy(true); if (await createPage(parent_id, template)) onClose(); else setBusy(false) }
  return (
    <Modal title="새 문서" onClose={onClose}>
      <div className="pick-list">
        <button ref={first} type="button" disabled={busy} onClick={() => void make()}><Icon name="file" />빈 문서</button>
        <div className="menu-title">양식으로 시작하기</div>
        {templates.map((t) => <button type="button" key={t.id} disabled={busy} onClick={() => void make(t.id)}><Icon name={t.icon} />{titleOf(t)}</button>)}
        {wiki.canDesign && <><hr /><button type="button" disabled={busy} onClick={() => { onClose(); location.hash = '/t' }}><Icon name="settings" />양식 고치기</button></>}
      </div>
    </Modal>
  )
}

async function remove(t: { id: string; title: string }) {
  if (!confirm(`‘${titleOf(t)}’ 양식을 지울까요? 지운 양식은 되돌릴 수 없어요. 이 양식으로 만든 문서는 그대로 남아요.`)) return
  await wiki.run(async () => {
    await savers.get(t.id)?.flush()
    await wiki.store.removeTemplate(t.id)
    savers.delete(t.id)
    wiki.set({ templates: wiki.state.templates.filter((x) => x.id !== t.id) })
    if (location.hash === templateHref(t.id)) location.hash = '/t'
    wiki.toast(`‘${titleOf(t)}’ 양식을 지웠어요.`)
  }, '양식을 지우지 못했어요.')
}

export function TemplateList({ onMenu }: { onMenu: () => void }) {
  const templates = useWiki((s) => s.templates)
  const [busy, setBusy] = useState(false)
  useEffect(() => { document.title = '문서 양식' }, [])
  const add = async () => {
    setBusy(true)
    await wiki.run(async () => {
      const t = await wiki.store.createTemplate({ id: crypto.randomUUID(), position: Math.max(0, ...templates.map((x) => x.position)) + 1 })
      wiki.set({ templates: [...wiki.state.templates, t] })
      location.hash = templateHref(t.id).slice(1)
    }, '양식을 만들지 못했어요.')
    setBusy(false)
  }
  return (
    <>
      <div className="top"><MenuBtn onMenu={onMenu} /><span className="crumb"><b>문서 양식</b></span></div>
      <main>
        <article className="templates">
          <h1>문서 양식</h1>
          <p className="muted">새 문서를 만들 때 고르는 양식이에요. 고르면 내용이 복사돼서, 나중에 양식을 고쳐도 이미 만든 문서는 바뀌지 않아요.</p>
          <div className="rows">
            {templates.map((t: TemplateMeta) => (
              <div className="line" key={t.id}>
                <Icon name={t.icon} />
                <a className="line-main" href={templateHref(t.id)}><b>{titleOf(t)}</b><small>{when(t.updated_at)} 수정{t.updated_by_name ? ` · ${t.updated_by_name}` : ''}</small></a>
                <a className="btn" href={templateHref(t.id)}>고치기</a>
                <button type="button" className="btn danger" aria-label={`${titleOf(t)} 양식 지우기`} onClick={() => void remove(t)}>지우기</button>
              </div>
            ))}
            {!templates.length && <p className="muted">아직 양식이 없어요. 양식이 없으면 새 문서는 바로 빈 문서로 시작해요.</p>}
          </div>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void add()}><Plus size={16} />새 양식</button>
        </article>
      </main>
    </>
  )
}

export function TemplateView({ id, onMenu }: { id: string; onMenu: () => void }) {
  const { saver, error, retry } = useSaver(id, SOURCE)
  const meta = useWiki((s) => s.templates).find((t) => t.id === id)
  if (!saver || error) return (
    <>
      <div className="top"><MenuBtn onMenu={onMenu} /><span className="crumb"><a href={templateHref()}>문서 양식</a></span></div>
      <main>{error ? <div className="empty-state"><p>{error}</p><button type="button" className="btn" onClick={retry}>다시 불러오기</button></div> : <p className="muted">불러오는 중이에요.</p>}</main>
    </>
  )
  return <Loaded key={id} saver={saver} meta={meta} onMenu={onMenu} />
}

function Loaded({ saver, meta, onMenu }: { saver: NonNullable<ReturnType<typeof useSaver>['saver']>; meta?: TemplateMeta; onMenu: () => void }) {
  return (
    <DocBody saver={saver} source={SOURCE} edit version={meta?.version} placeholder="양식 이름"
      top={(draft) => (
        <>
          <div className="top">
            <MenuBtn onMenu={onMenu} />
            <nav className="crumb" aria-label="현재 위치"><a href={templateHref()}>문서 양식</a> / <b>{titleOf(draft)}</b></nav>
            <SaveBadge saver={saver} edit />
            <button type="button" className="icon-btn" aria-label="양식 지우기" title="양식 지우기" onClick={() => void remove({ id: saver.id, title: draft.title })}><Trash2 size={18} /></button>
          </div>
          <ConflictBanner saver={saver} noun="양식" />
        </>
      )} />
  )
}
