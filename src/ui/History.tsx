import { useEffect, useState } from 'react'
import { PageEditor } from '../editor/Editor'
import type { Saver } from '../saver'
import type { Draft, Version } from '../store/types'
import { titleOf, when, wiki } from '../wiki'
import { Modal } from './common'

const noop = () => {}
export function HistoryPanel({ saver, edit, onClose }: { saver: Saver; edit: boolean; onClose: () => void }) {
  const [list, setList] = useState<Version[] | null>(null)
  const [sel, setSel] = useState<Version | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void wiki.run(async () => {
      await saver.flush()
      const v = await wiki.store.versions(saver.id)
      setList(v)
      setSel(v[0] ?? null)
    }, '버전 기록을 불러오지 못했습니다.')
  }, [])
  useEffect(() => {
    setDraft(null)
    let live = true
    if (sel) void wiki.run(async () => { const d = await wiki.store.getVersion(sel.id); if (live) setDraft(d) }, '버전을 불러오지 못했습니다.')
    return () => { live = false }
  }, [sel])

  const restore = async () => {
    if (!draft || !sel || saver.pending) return wiki.toast('저장이 끝난 뒤 다시 시도해 주세요.')
    setBusy(true)
    await wiki.run(async () => {
      const r = await wiki.store.savePage(saver.id, draft, saver.base, sel.version)
      if (!r.ok) return wiki.toast('다른 사람이 방금 이 페이지를 고쳤습니다. 최신 내용을 확인한 뒤 다시 시도해 주세요.')
      saver.adopt({ ...r.page, ...draft })
      wiki.toast(`${when(sel.saved_at)} 버전으로 되돌렸습니다. 되돌리기 전 내용도 기록에 남아 있습니다.`)
      onClose()
    }, '되돌리지 못했습니다.')
    setBusy(false)
  }
  return (
    <Modal title="버전 기록" onClose={onClose} className="wide-modal">
      <div className="history">
        <div className="history-list">
          {!list ? <p className="muted pad">불러오는 중입니다.</p> : list.map((v, i) => (
            <button type="button" key={v.id} aria-pressed={v === sel} onClick={() => setSel(v)}>
              <b>{when(v.saved_at)}</b><small>{v.saved_by_name ?? '처음 옮긴 내용'}{v.restored_from ? ' · 되돌림' : ''}{i === 0 ? ' · 지금 버전' : ''}</small>
            </button>
          ))}
        </div>
        <div className="history-view">
          {draft ? <><h1>{titleOf(draft)}</h1><PageEditor key={sel!.id} content={draft.content} epoch={0} editable={false} onChange={noop} /></> : <p className="muted">버전을 고르면 내용을 볼 수 있습니다.</p>}
        </div>
      </div>
      {edit && list && sel && sel !== list[0] && <footer><button type="button" className="btn primary" disabled={!draft || busy} onClick={() => void restore()}>이 버전으로 되돌리기</button></footer>}
    </Modal>
  )
}
