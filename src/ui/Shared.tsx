import { Copy, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PageEditor } from '../editor/Editor'
import type { SharedPage } from '../store/types'
import { pageHref, titleOf, useWiki, wiki } from '../wiki'
import { Modal } from './common'
import { msg, Shell } from './Gate'
import { Icon } from './icons'
import { Props } from './PageView'

const noop = () => {}
const FRESH = 4 * 60_000 // 이미지 주소는 5분 동안만 열린다

/** 공유 링크로 연 문서 하나. 사이드바, 검색, 다른 페이지로 가는 길은 없다. */
export function SharedScreen({ token }: { token: string }) {
  const [page, setPage] = useState<SharedPage | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    let at = 0
    let images: Promise<Record<string, string>> = Promise.resolve({})
    const fetchPage = () => {
      at = Date.now()
      const p = wiki.store.openShared(token)
      images = p.then((x) => x.images)
      images.catch(noop)
      return p
    }
    wiki.shared = {
      image: async (path) => {
        if (Date.now() - at > FRESH) void fetchPage()
        const url = (await images)[path]
        if (!url) throw new Error('이미지 없음')
        return url
      },
    }
    fetchPage().then((p) => { if (live) { setPage(p); document.title = `${titleOf(p)} · MYMAM Wiki` } }, (e) => live && setError(msg(e)))
    return () => { live = false; wiki.shared = null; document.title = 'MYMAM Wiki' }
  }, [token])

  if (error) return <Shell title="열 수 없는 문서"><p className="error" role="alert">{error}</p></Shell>
  if (!page) return <div className="empty-state full muted">불러오는 중입니다.</div>
  return (
    <div className="body">
      <div className="top">
        <span className="crumb">MYMAM Wiki</span>
        <span className="badge">보기 전용</span>
        {page.page_id && <a className="btn" href={pageHref(page.page_id)}>위키에서 열기</a>}
      </div>
      <main>
        <article>
          <div className="page-icon"><Icon name={page.icon} size={32} stroke={1.3} /></div>
          <h1>{titleOf(page)}</h1>
          <Props value={page.props} edit={false} onChange={noop} />
          <PageEditor content={page.content} epoch={0} editable={false} onChange={noop} />
        </article>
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
  const on = useWiki((s) => s.shares).includes(id)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(true)
  const out = useRef<HTMLInputElement>(null)
  const act = async (job?: () => Promise<unknown>) => {
    setBusy(true)
    await wiki.run(async () => {
      await job?.()
      const [token, shares] = await Promise.all([wiki.store.shareToken(id), wiki.store.shares()])
      setUrl(token ? `${location.origin}${location.pathname}#/s/${token}` : '')
      wiki.set({ shares })
    }, '공유 설정을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    setBusy(false)
  }
  useEffect(() => void act(), [])
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); wiki.toast('공유 링크를 복사했습니다.') } catch { out.current?.select(); wiki.toast('자동으로 복사하지 못했습니다. 선택된 주소를 직접 복사해 주세요.') }
  }
  return (
    <Modal title="이 문서 공유" onClose={onClose}>
      <label className="switch"><input type="checkbox" role="switch" checked={on} disabled={busy} onChange={(e) => { const v = e.target.checked; void act(() => wiki.store.setShare(id, v)) }} /><span><b>링크가 있는 사람은 로그인 없이 보기</b><small>이 문서의 지금 내용만 읽기 전용으로 보입니다. 이후 고친 내용도 바로 반영됩니다.</small></span></label>
      {on && url && (
        <div className="made">
          <div><input ref={out} className="field" readOnly value={url} aria-label="공유 링크" onFocus={(e) => e.target.select()} /><button type="button" className="btn primary" disabled={busy} onClick={() => void copy()}><Copy size={16} />링크 복사</button></div>
          <button type="button" className="link" disabled={busy} onClick={() => confirm('새 링크로 바꿀까요? 이미 보낸 링크는 바로 열리지 않게 됩니다.') && void act(async () => { await wiki.store.renewShare(id); wiki.toast('새 링크로 바꿨습니다. 이전 링크는 더 이상 열리지 않습니다.') })}>새 링크로 바꾸기</button>
        </div>
      )}
      <ul className="share-notes">
        <li>하위 페이지는 공유되지 않습니다.</li>
        <li>문서 안의 다른 페이지 링크와 카드는 열리지 않고 제목도 보이지 않습니다.</li>
        <li>문서를 휴지통으로 옮기면 열리지 않고, 복구하면 같은 링크로 다시 열립니다.</li>
      </ul>
    </Modal>
  )
}
