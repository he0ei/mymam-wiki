import type { Editor } from '@tiptap/core'
import { Check, CircleAlert, CloudUpload, Ellipsis, History, Lock, Menu as MenuIcon, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { PageEditor } from '../editor/Editor'
import { Saver } from '../saver'
import { ancestors } from '../store/tree'
import { UserError, type Draft, type Page, type PageMeta, type Prop, type Store, type Tone } from '../store/types'
import { TONES } from '../editor/extensions'
import { pageHref, savers, titleOf, useWiki, when, wiki, wikiName } from '../wiki'
import { MenuButton } from './common'
import { HistoryPanel } from './History'
import { Icon, ICONS } from './icons'
import { ShareButton } from './Public'
import { newPage, trashPage } from './Sidebar'

/** 편집 화면이 다루는 대상. 문서와 양식이 같은 편집기와 저장 방식을 쓴다. */
export type Source = {
  noun: string
  get: (id: string) => Promise<Page>
  store: Pick<Store, 'savePage'>
  href: (id: string) => string
  patch: (id: string, p: Partial<PageMeta>) => void
}
const PAGE: Source = {
  noun: '페이지',
  get: (id) => wiki.store.getPage(id),
  store: { savePage: (...a) => wiki.store.savePage(...a) },
  href: pageHref,
  patch: (id, p) => wiki.patchPage(id, p),
}

export function useSaver(id: string, source: Source) {
  const [saver, setSaver] = useState<Saver | null>(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    setError('')
    const kept = savers.get(id)
    if (kept?.pending) { setSaver(kept); return } // 저장하지 못한 내용이 남아 있으면 그것부터 보여 준다
    source.get(id).then(
      (p) => {
        if (!live) return
        const s = new Saver(source.store, id, p, (m) => source.patch(id, m))
        savers.set(id, s)
        setSaver(s)
      },
      (e) => live && setError(e instanceof UserError ? e.message : `${source.noun === '양식' ? '양식을' : '페이지를'} 불러오지 못했습니다.`),
    )
    return () => {
      live = false
      const s = savers.get(id)
      if (!s) return
      void s.flush().then(() => {
        if (s.pending) wiki.toast(`‘${titleOf(s.draft)}’ ${source.noun}에 저장하지 못한 내용이 있습니다. 다시 열어 확인해 주세요.`)
        else if (savers.get(id) === s && location.hash !== source.href(id)) savers.delete(id)
      })
    }
  }, [id, tick])
  return { saver: saver?.id === id ? saver : null, error, retry: () => setTick((t) => t + 1) }
}

export function PageView({ id, onMenu }: { id: string; onMenu: () => void }) {
  const { saver, error, retry } = useSaver(id, PAGE)
  if (saver && !error) return <Loaded key={id} saver={saver} onMenu={onMenu} />
  return (
    <>
      <div className="top"><MenuBtn onMenu={onMenu} /></div>
      <main>{error ? <div className="empty-state"><p>{error}</p><button type="button" className="btn" onClick={retry}>다시 불러오기</button></div> : <p className="muted">불러오는 중입니다.</p>}</main>
    </>
  )
}
export const MenuBtn = ({ onMenu }: { onMenu: () => void }) => <button type="button" className="icon-btn menu-btn" aria-label="페이지 목록 열기" onClick={onMenu}><MenuIcon size={20} /></button>

function Loaded({ saver, onMenu }: { saver: Saver; onMenu: () => void }) {
  const id = saver.id
  const pages = useWiki((s) => s.pages)
  const meta = pages.find((p) => p.id === id)
  const edit = wiki.canEdit && !meta?.trashed_at && !!meta
  const hidden = useWiki((s) => s.hidden).includes(id)
  const [history, setHistory] = useState(false)
  return (
    <>
      <DocBody saver={saver} source={PAGE} edit={edit} version={meta?.version} placeholder="제목 없음" top={(draft) => (
        <>
          <div className="top">
            <MenuBtn onMenu={onMenu} />
            <nav className="crumb" aria-label="현재 위치">{ancestors(pages, id).map((p) => <span key={p.id}><a href={pageHref(p.id)}>{titleOf(p)}</a> / </span>)}<b>{titleOf(draft)}</b></nav>
            <SaveBadge saver={saver} edit={edit} />
            {hidden && <span className="badge share-badge" title="로그인한 멤버만 볼 수 있습니다"><Lock size={14} /><span>멤버만 보기</span></span>}
            {!meta?.trashed_at && <ShareButton key={id} id={id} />}
            <button type="button" className="icon-btn" aria-label="버전 기록" title="버전 기록" onClick={() => setHistory(true)}><History size={18} /></button>
            {edit && meta && (
              <MenuButton label="페이지 메뉴" icon={<Ellipsis size={18} />}>
                {(close) => (
                  <>
                    <button type="button" onClick={() => { close(); newPage(id) }}>하위 페이지 추가</button>
                    <button type="button" onClick={() => { close(); setHistory(true) }}>버전 기록</button>
                    <button type="button" className="danger" onClick={() => { close(); void trashPage(meta) }}>휴지통으로 옮기기</button>
                  </>
                )}
              </MenuButton>
            )}
          </div>
          <ConflictBanner saver={saver} noun="페이지" />
          {meta?.trashed_at && <div className="banner"><div>휴지통에 있는 페이지입니다. 복구하면 고칠 수 있습니다.</div></div>}
        </>
      )} />
      {history && <HistoryPanel saver={saver} edit={edit} onClose={() => setHistory(false)} />}
    </>
  )
}

export function ConflictBanner({ saver, noun }: { saver: Saver; noun: '페이지' | '양식' }) {
  if (saver.state !== 'conflict') return null
  return (
    <div className="banner" role="alert">
      <CircleAlert size={20} />
      <div><b>{saver.remote?.updated_by_name ?? '다른 사람'}님이 먼저 이 {noun}{noun === '양식' ? '을' : '를'} 고쳤습니다.</b> 아직 덮어쓰지 않았으니 어느 내용을 남길지 골라 주세요. {noun === '양식' ? '양식은 버전 기록이 없어서, 내 내용으로 저장하면 상대가 쓴 내용은 사라져요.' : '내 내용으로 저장해도 상대가 쓴 내용은 버전 기록에 남습니다.'}</div>
      <div className="banner-btns">
        <button type="button" className="btn" onClick={() => { if (confirm('내가 저장하지 못한 수정은 사라집니다. 최신 내용을 불러올까요?')) saver.adopt(saver.remote!) }}>최신 내용 불러오기</button>
        <button type="button" className="btn primary" onClick={() => void saver.keepMine()}>내 내용으로 저장</button>
      </div>
    </div>
  )
}

/** 아이콘, 제목, 속성, 본문. top 은 저장 상태가 바뀔 때마다 함께 다시 그려진다. */
export function DocBody({ saver, source, edit, version, placeholder, top }: { saver: Saver; source: Source; edit: boolean; version?: number; placeholder: string; top: (draft: Draft) => ReactNode }) {
  useSyncExternalStore(saver.subscribe, saver.snapshot)
  const id = saver.id
  const editor = useRef<Editor | null>(null)
  const setEditor = useCallback((e: Editor | null) => { editor.current = e }, [])
  const onContent = useCallback((content: Page['content']) => saver.edit({ content }), [saver])
  const name = useWiki((s) => wikiName(s.design))
  const { draft } = saver

  useEffect(() => { document.title = `${titleOf(draft)} · ${name}` }, [draft.title, name])
  // 다른 사람이 고친 내용: 내가 고치는 중이 아니면 바로 반영하고, 고치는 중이면 저장할 때 충돌로 알린다.
  useEffect(() => {
    if (!version || saver.pending || version <= saver.base) return
    source.get(id).then((p) => { if (!saver.pending && p.version > saver.base) saver.adopt(p) }, () => {})
  }, [version])

  const title = (t: string) => { saver.edit({ title: t }); source.patch(id, { title: t }) }
  const icon = (i: string) => { saver.edit({ icon: i }); source.patch(id, { icon: i }) }
  return (
    <>
      {top(draft)}
      <main>
        <article>
          {edit ? (
            <MenuButton label="페이지 아이콘 바꾸기" className="page-icon" icon={<Icon name={draft.icon} size={32} stroke={1.3} />}>
              {(close) => <div className="icon-grid">{Object.entries(ICONS).map(([k, [, name]]) => <button type="button" key={k} title={name} aria-label={name} aria-pressed={k === draft.icon} onClick={() => { close(); icon(k) }}><Icon name={k} size={20} /></button>)}</div>}
            </MenuButton>
          ) : <div className="page-icon"><Icon name={draft.icon} size={32} stroke={1.3} /></div>}
          {edit ? <TitleInput value={draft.title} placeholder={placeholder} onChange={title} onEnter={() => { editor.current?.view.focus(); editor.current?.commands.focus('start') }} /> : <h1>{titleOf(draft)}</h1>}
          <Props value={draft.props} edit={edit} onChange={(props) => saver.edit({ props })} />
          <PageEditor content={draft.content} epoch={saver.epoch} editable={edit} onChange={onContent} onReady={setEditor} />
          <div className="foot">마지막 수정 {when(saver.updated.at)}{saver.updated.by ? ` · ${saver.updated.by}` : ''}</div>
        </article>
      </main>
    </>
  )
}

export function SaveBadge({ saver, edit }: { saver: Saver; edit: boolean }) {
  if (!edit) return <span className="badge">보기 전용</span>
  const s = saver.state
  return (
    <span className={'save ' + s} role="status" aria-live="polite">
      {s === 'saved' ? <><Check size={16} />저장됨</> : s === 'conflict' ? <><CircleAlert size={16} />충돌</> : s === 'error' ? (
        <><CircleAlert size={16} /><span title={saver.message}>{saver.message}</span><button type="button" className="link" onClick={() => void saver.flush()}>다시 저장</button></>
      ) : <><CloudUpload size={16} />저장 중</>}
    </span>
  )
}

function TitleInput({ value, placeholder, onChange, onEnter }: { value: string; placeholder: string; onChange: (v: string) => void; onEnter: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = () => { const e = ref.current; if (e) { e.style.height = 'auto'; e.style.height = e.scrollHeight + 'px' } }
  useEffect(fit, [value])
  useEffect(() => { addEventListener('resize', fit); if (!value) ref.current?.focus(); return () => removeEventListener('resize', fit) }, [])
  return <textarea ref={ref} className="title" rows={1} maxLength={200} placeholder={placeholder} aria-label={placeholder === '양식 이름' ? placeholder : '페이지 제목'} value={value}
    onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
    onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter() } }} />
}

const TYPE_NAME = { text: '글', tags: '태그', date: '날짜' } as const
const PRESETS: Prop[] = [
  { key: '메뉴 위치', type: 'text', value: '' }, { key: '대상', type: 'tags', value: [] }, { key: '최종 확인', type: 'date', value: '' },
  { key: '적용 범위', type: 'text', value: '' }, { key: '상태', type: 'tags', value: [] }, { key: '분류', type: 'tags', value: [] },
]
export function Props({ value, edit, onChange }: { value: Prop[]; edit: boolean; onChange: (p: Prop[]) => void }) {
  if (!edit && !value.length) return null
  const set = (i: number, p: Prop) => onChange(value.map((x, j) => (j === i ? p : x)))
  return (
    <div className="props">
      {value.map((p, i) => (
        <div className="prop" key={i}>
          {edit ? <input className="prop-key" value={p.key} maxLength={40} aria-label="속성 이름" onChange={(e) => set(i, { ...p, key: e.target.value })} /> : <span className="prop-key">{p.key}</span>}
          <div className="prop-val">
            {p.type === 'tags' ? <Tags value={p.value} edit={edit} label={p.key} onChange={(v) => set(i, { ...p, value: v })} />
              : edit ? <input type={p.type === 'date' ? 'date' : 'text'} value={p.value} maxLength={500} placeholder="비어 있음" aria-label={p.key} onChange={(e) => set(i, { ...p, value: e.target.value })} />
              : <span>{(p.type === 'date' ? p.value.replaceAll('-', '.') : p.value) || '—'}</span>}
          </div>
          {edit && <button type="button" className="icon-btn prop-x" aria-label={`${p.key} 속성 삭제`} onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={16} /></button>}
        </div>
      ))}
      {edit && (
        <MenuButton label="속성 추가" className="prop-add" icon={<><Plus size={16} />속성 추가</>}>
          {(close) => (
            <>
              {PRESETS.filter((q) => !value.some((p) => p.key === q.key)).map((q) => <button type="button" key={q.key} onClick={() => { close(); onChange([...value, q]) }}>{q.key}<small>{TYPE_NAME[q.type]}</small></button>)}
              <div className="menu-title">직접 만들기</div>
              {(['text', 'tags', 'date'] as const).map((t) => <button type="button" key={t} onClick={() => { close(); onChange([...value, (t === 'tags' ? { key: '새 속성', type: t, value: [] } : { key: '새 속성', type: t, value: '' }) as Prop]) }}>{TYPE_NAME[t]}</button>)}
            </>
          )}
        </MenuButton>
      )}
    </div>
  )
}
function Tags({ value, edit, label, onChange }: { value: { text: string; tone: Tone }[]; edit: boolean; label: string; onChange: (v: { text: string; tone: Tone }[]) => void }) {
  const [text, setText] = useState('')
  const add = () => { const t = text.trim().slice(0, 40); if (t && !value.some((v) => v.text === t)) onChange([...value, { text: t, tone: 'gray' }]); setText('') }
  return (
    <>
      {value.map((t, i) => (
        <span className="tag" data-tone={t.tone} key={t.text}>
          {edit ? <button type="button" title="색 바꾸기" onClick={() => onChange(value.map((x, j) => (j === i ? { ...x, tone: TONES[(TONES.indexOf(x.tone) + 1) % TONES.length] } : x)))}>{t.text}</button> : t.text}
          {edit && <button type="button" className="tag-x" aria-label={`${t.text} 태그 빼기`} onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={12} /></button>}
        </span>
      ))}
      {edit ? <input value={text} placeholder="태그 추가" aria-label={`${label} 태그 추가`} onChange={(e) => setText(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } }} /> : !value.length && '—'}
    </>
  )
}
