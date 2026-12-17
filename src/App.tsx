import { useCallback, useEffect, useRef, useState } from 'react'
import { buildTree } from './store/tree'
import { applyDesign } from './design'
import { savers, useHash, useWiki, wiki } from './wiki'
import { MembersDialog, SearchDialog, TrashDialog } from './ui/Dialogs'
import { DesignPanel } from './ui/Design'
import { Entrance, InviteScreen, NoAccess, Waiting } from './ui/Gate'
import { PageView } from './ui/PageView'
import { PublicScreen } from './ui/Public'
import { newPage, Sidebar } from './ui/Sidebar'
import { NewPageDialog, TemplateList, TemplateView } from './ui/Templates'

type Phase = 'loading' | 'login' | 'pending' | 'none' | 'ready' | 'error'

export function App() {
  const hash = useHash()
  const invite = /^#\/invite\/([A-Za-z0-9_-]+)$/.exec(hash)?.[1]
  const doc = /^#\/p\/([\w-]+)$/.exec(hash)?.[1]
  // 문서를 보다가 누른 로그인·회원가입. 주소는 그대로라 로그인하면 보던 문서로 돌아온다.
  const [gate, setGate] = useState<'login' | 'signup' | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const toast = useWiki((s) => s.toast)

  const boot = useCallback(async () => {
    try {
      if (!(await wiki.store.signedIn())) return setPhase('login')
      const me = await wiki.store.me()
      if (!me) {
        const waiting = await wiki.store.waiting()
        wiki.clear() // 화면 전환과 같은 순간에 비워야 열려 있던 화면이 빈 상태를 읽지 않는다
        return setPhase(waiting ? 'pending' : 'none')
      }
      wiki.set({ me })
      await wiki.refresh()
      setPhase('ready')
    } catch { setPhase('error') }
  }, [])
  useEffect(() => { void boot(); wiki.store.onSignedOut(() => { wiki.clear(); setPhase('login') }) }, [boot])
  // 승인을 기다리는 동안 주기적으로 확인해, 승인되면 바로 들어간다.
  useEffect(() => {
    if (phase !== 'pending') return
    const check = () => { if (!document.hidden) void boot() }
    const t = setInterval(check, 20_000)
    addEventListener('focus', check)
    return () => { clearInterval(t); removeEventListener('focus', check) }
  }, [phase, boot])

  useEffect(() => setGate(null), [hash])

  const signOut = async () => {
    await Promise.all([...savers.values()].map((s) => s.flush()))
    if ([...savers.values()].some((s) => s.pending) && !confirm('저장하지 못한 내용이 있습니다. 로그아웃하면 사라집니다. 로그아웃할까요?')) return
    savers.clear()
    await wiki.store.signOut()
    wiki.clear()
    setPhase('login')
  }

  const enter = () => { setGate(null); setPhase('loading'); void boot() }
  return (
    <>
      {invite ? <InviteScreen token={invite} onDone={() => { setPhase('loading'); void boot() }} />
        : phase === 'login' && gate ? <Entrance start={gate} onDone={enter} onBack={() => setGate(null)} />
        : doc && (phase === 'login' || phase === 'pending' || phase === 'none') ? <PublicScreen key={doc} id={doc} who={phase} onGate={setGate} onSignOut={() => void signOut()} />
        : phase === 'login' ? <Entrance onDone={enter} />
        : phase === 'pending' ? <Waiting onCheck={boot} onSignOut={() => void signOut()} />
        : phase === 'none' ? <NoAccess onSignOut={() => void signOut()} />
        : phase === 'error' ? <div className="empty-state full"><p>위키를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.</p><button type="button" className="btn" onClick={() => { setPhase('loading'); void boot() }}>다시 불러오기</button></div>
        : phase === 'ready' ? <Workspace hash={hash} onSignOut={() => void signOut()} onLost={() => void boot()} />
        : <div className="empty-state full muted">불러오는 중입니다.</div>}
      <div className="toast-wrap" role="status" aria-live="polite">{toast && <div className="toast">{toast.text}</div>}</div>
    </>
  )
}

function Workspace({ hash, onSignOut, onLost }: { hash: string; onSignOut: () => void; onLost: () => void }) {
  const pages = useWiki((s) => s.pages)
  useWiki((s) => s.me) // 권한이 바뀌면 바로 다시 그린다
  const creating = useWiki((s) => s.creating)
  const design = useWiki((s) => s.preview ?? s.design)
  useEffect(() => applyDesign(design), [design])
  useEffect(() => () => applyDesign(null), []) // 로그인 화면은 늘 기본 모습이다
  const [designing, setDesigning] = useState(false)
  const [dialog, setDialog] = useState<'' | 'search' | 'members' | 'trash'>('')
  const [side, setSide] = useState(false)
  const aside = useRef<HTMLElement>(null)
  const inHash = /^#\/p\/([\w-]+)$/.exec(hash)?.[1]
  // #/t 는 양식 목록, #/t/<id> 는 양식 편집. 고칠 권한이 없으면 첫 문서로 간다.
  const template = wiki.canDesign ? /^#\/t(?:\/([\w-]+))?$/.exec(hash) : null
  const id = inHash ?? buildTree(pages)[0]?.id
  // 첫 페이지를 주소에 고정한다. 그러지 않으면 순서를 바꿀 때 보던 페이지가 바뀐다.
  useEffect(() => { if (!inHash && !template && id) location.replace('#/p/' + id) }, [inHash, !template, id])

  useEffect(() => { setSide(false); scrollTo(0, 0) }, [template ? template[0] : id])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setDialog('search') }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); savers.forEach((s) => void s.flush()) }
      if (e.key === 'Escape') setSide(false)
    }
    const leave = (e: BeforeUnloadEvent) => { if ([...savers.values()].some((s) => s.pending)) e.preventDefault() }
    // 다른 사람의 수정과 내 권한 변화를 주기적으로 확인한다.
    const check = async () => {
      if (document.hidden) return
      try {
        const me = await wiki.store.me()
        if (!me) return (await wiki.store.signedIn()) ? onLost() : undefined
        if (me.role !== wiki.state.me?.role) wiki.set({ me })
        await wiki.refresh()
      } catch { /* 잠깐 끊긴 것이면 다음 차례에 다시 확인한다 */ }
    }
    const t = setInterval(() => void check(), 20_000)
    const focus = () => void check()
    document.addEventListener('keydown', key, true)
    addEventListener('beforeunload', leave)
    addEventListener('focus', focus)
    return () => { clearInterval(t); document.removeEventListener('keydown', key, true); removeEventListener('beforeunload', leave); removeEventListener('focus', focus) }
  }, [])

  return (
    <div className="app">
      <aside ref={aside} className={side ? 'open' : ''}>
        <Sidebar current={template ? 'templates' : id ?? ''} onSearch={() => { setSide(false); setDialog('search') }} onMembers={() => { setSide(false); setDialog('members') }} onTrash={() => { setSide(false); setDialog('trash') }} onDesign={() => { setSide(false); setDesigning(true) }} onSignOut={onSignOut} />
      </aside>
      {side && <button type="button" className="scrim" aria-label="페이지 목록 닫기" onClick={() => setSide(false)} />}
      <div className="body">
        {template ? (template[1] ? <TemplateView key={template[1]} id={template[1]} onMenu={() => setSide(true)} /> : <TemplateList onMenu={() => setSide(true)} />)
          : id ? <PageView id={id} onMenu={() => setSide(true)} /> : <div className="empty-state full"><p>아직 페이지가 없습니다.</p>{wiki.canEdit && <button type="button" className="btn primary" onClick={() => newPage(null)}>첫 페이지 만들기</button>}</div>}
      </div>
      {creating && wiki.canEdit && <NewPageDialog parent_id={creating.parent_id} onClose={() => wiki.set({ creating: null })} />}
      {designing && wiki.canDesign && <DesignPanel onClose={() => setDesigning(false)} />}
      {dialog === 'search' && <SearchDialog onClose={() => setDialog('')} />}
      {dialog === 'members' && <MembersDialog onClose={() => setDialog('')} />}
      {dialog === 'trash' && <TrashDialog onClose={() => setDialog('')} />}
    </div>
  )
}
