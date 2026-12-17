import { Copy, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PageEditor } from '../editor/Editor'
import { applyDesign } from '../design'
import type { PublicPage } from '../store/types'
import { pageHref, titleOf, useWiki, wiki, wikiName } from '../wiki'
import { Modal } from './common'
import { msg } from './Gate'
import { Icon } from './icons'
import { Props } from './PageView'

const noop = () => {}
const FRESH = 4 * 60_000 // 이미지 주소는 5분 동안만 열린다

type Who = 'login' | 'pending' | 'none'

/** 멤버가 아닌 사람이 문서 주소를 열었을 때. 그 문서 하나만 보이고 사이드바, 검색, 다른 페이지로 가는 길은 없다. */
export function PublicScreen({ id, who, onGate, onSignOut }: { id: string; who: Who; onGate: (g: 'login' | 'signup') => void; onSignOut: () => void }) {
  const [page, setPage] = useState<PublicPage | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    let at = 0
    let images: Promise<Record<string, string>> = Promise.resolve({})
    const load = () => {
      at = Date.now()
      const p = wiki.store.openPublic(id)
      images = p.then((x) => x.images)
      images.catch(noop)
      return p
    }
    wiki.shared = {
      image: async (path) => {
        if (Date.now() - at > FRESH) void load().catch(noop)
        const url = (await images)[path]
        if (!url) throw new Error('이미지 없음')
        return url
      },
    }
    load().then((p) => { if (live) { setPage(p); applyDesign(p.design ?? null); document.title = `${titleOf(p)} · ${wikiName(p.design)}` } }, (e) => live && setError(msg(e)))
    return () => { live = false; wiki.shared = null; applyDesign(null); document.title = 'MYMAM Wiki' }
  }, [id])

  return (
    <div className="body">
      <div className="top">
        <span className="crumb brand">{page?.design?.logo && <img src={page.design.logo} alt="" onError={(e) => { e.currentTarget.hidden = true }} />}<span>{wikiName(page?.design)}</span></span>
        {who === 'login' ? (
          <><button type="button" className="btn" onClick={() => onGate('login')}>로그인</button><button type="button" className="btn primary" onClick={() => onGate('signup')}>회원가입</button></>
        ) : <button type="button" className="btn" onClick={onSignOut}>로그아웃</button>}
      </div>
      {who !== 'login' && <div className="banner" role="status"><div>{who === 'pending' ? <><b>편집은 승인 대기 중입니다.</b> 소유자가 승인하면 이 화면이 편집 화면으로 바뀝니다.</> : <><b>이 계정에는 편집 권한이 없습니다.</b> 신청이 거절되었거나 멤버에서 빠진 계정일 수 있습니다. 소유자에게 문의해 주세요.</>}</div></div>}
      <main>
        {error ? <div className="empty-state"><h1 className="small-title">볼 수 없는 문서</h1><p role="alert">{error}</p></div>
          : !page ? <p className="muted">불러오는 중입니다.</p> : (
            <article>
              <div className="page-icon"><Icon name={page.icon} size={32} stroke={1.3} /></div>
              <h1>{titleOf(page)}</h1>
              <Props value={page.props} edit={false} onChange={noop} />
              <PageEditor content={page.content} epoch={0} editable={false} onChange={noop} />
            </article>
          )}
      </main>
    </div>
  )
}

export function ShareButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="btn share-btn" aria-label="공유" onClick={() => setOpen(true)}><Share2 size={16} /><span>공유</span></button>
      {open && <ShareDialog id={id} onClose={() => setOpen(false)} />}
    </>
  )
}

function ShareDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const hidden = useWiki((s) => s.hidden).includes(id)
  const owner = useWiki((s) => s.me)?.role === 'owner'
  const [busy, setBusy] = useState(false)
  const out = useRef<HTMLInputElement>(null)
  const url = `${location.origin}${location.pathname}${pageHref(id)}`
  const set = async (on: boolean) => {
    setBusy(true)
    await wiki.run(async () => { await wiki.store.setMemberOnly(id, on); wiki.set({ hidden: await wiki.store.memberOnly() }) }, '공개 범위를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.')
    setBusy(false)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); wiki.toast('문서 링크를 복사했습니다.') } catch { out.current?.select(); wiki.toast('자동으로 복사하지 못했습니다. 선택된 주소를 직접 복사해 주세요.') }
  }
  return (
    <Modal title="이 문서 공유" onClose={onClose}>
      <p className="share-state" role="status">{hidden ? '로그인한 멤버만 볼 수 있습니다.' : '링크가 있는 사람은 로그인 없이 볼 수 있습니다.'} 편집은 승인받은 멤버만 합니다.</p>
      <div className="share-link"><input ref={out} className="field" readOnly value={url} aria-label="문서 링크" onFocus={(e) => e.target.select()} /><button type="button" className="btn primary" onClick={() => void copy()}><Copy size={16} />링크 복사</button></div>
      <label className="switch"><input type="checkbox" role="switch" checked={hidden} disabled={busy || !owner} onChange={(e) => void set(e.target.checked)} /><span><b>멤버만 보기</b><small>{owner ? '켜면 로그인하지 않은 사람에게는 없는 문서처럼 보입니다.' : '소유자만 바꿀 수 있습니다.'}</small></span></label>
      <ul className="share-notes">
        <li>링크로는 이 문서 하나만 보입니다. 하위 페이지의 공개 범위는 그 페이지에서 따로 정합니다.</li>
        <li>로그인하지 않은 사람에게는 문서 안의 다른 페이지 링크와 카드가 열리지 않고 제목도 보이지 않습니다.</li>
      </ul>
    </Modal>
  )
}
