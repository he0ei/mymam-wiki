import { Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ROLE_NAME, type Hit, type Invite, type JoinRequest, type JoinRole, type Member, type Role } from '../store/types'
import { ancestors } from '../store/tree'
import { go, titleOf, useWiki, when, wiki } from '../wiki'
import { Modal } from './common'
import { Icon } from './icons'

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const pages = useWiki((s) => s.pages)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [i, setI] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setI(0); setFailed(false)
    if (!q.trim()) return setHits(null)
    let live = true
    const t = setTimeout(() => wiki.store.search(q.trim()).then((h) => live && setHits(h), () => live && setFailed(true)), 180)
    return () => { live = false; clearTimeout(t) }
  }, [q])
  const recent: Hit[] = [...pages].filter((p) => !p.trashed_at).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 8).map((p) => ({ id: p.id, title: p.title, icon: p.icon, snippet: '' }))
  // 휴지통에 있는 상위 페이지 아래의 글은 결과에서 뺀다.
  const visible = (h: Hit) => !ancestors(pages, h.id).some((p) => p.trashed_at)
  const list = (q.trim() ? hits ?? [] : recent).filter(visible)
  const open = (h?: Hit) => { if (h) { go(h.id); onClose() } }
  return (
    <Modal title="페이지 검색" onClose={onClose} className="search-modal">
      <input className="field" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목이나 본문 낱말" aria-label="검색어" onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setI((x) => (x + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(1, list.length)) }
        if (e.key === 'Enter') open(list[i])
      }} />
      <div className="pick-list" role="listbox" aria-label="검색 결과">
        {!q.trim() && <div className="menu-title">최근 수정한 페이지</div>}
        {list.map((h, k) => (
          <button type="button" role="option" aria-selected={k === i} key={h.id} onMouseEnter={() => setI(k)} onClick={() => open(h)}>
            <Icon name={h.icon} /><span><b>{titleOf(h)}</b><small>{h.snippet || ancestors(pages, h.id).map(titleOf).join(' / ')}</small></span>
          </button>
        ))}
        {failed ? <p className="muted pad">검색하지 못했습니다. 잠시 후 다시 시도해 주세요.</p> : q.trim() && hits && !list.length && <p className="muted pad">검색 결과가 없습니다. 다른 낱말로 찾아 주세요.</p>}
      </div>
    </Modal>
  )
}

export function TrashDialog({ onClose }: { onClose: () => void }) {
  const pages = useWiki((s) => s.pages)
  const list = pages.filter((p) => p.trashed_at).sort((a, b) => b.trashed_at!.localeCompare(a.trashed_at!))
  const restore = (id: string) => wiki.run(async () => {
    const p = pages.find((x) => x.id === id)!
    await wiki.store.trashPage(id, false)
    const lost = ancestors(pages, id).some((a) => a.trashed_at)
    if (lost) await wiki.store.movePage(id, null, p.position) // 상위 페이지도 휴지통에 있으면 맨 위로 꺼낸다
    wiki.patchPage(id, { trashed_at: null, ...(lost && { parent_id: null }) })
    wiki.toast(`‘${titleOf(p)}’ 페이지를 복구했습니다.`)
  }, '복구하지 못했습니다.')
  return (
    <Modal title="휴지통" onClose={onClose}>
      <p className="muted">하위 페이지도 함께 숨겨지고, 복구하면 함께 돌아옵니다. 휴지통은 자동으로 비워지지 않습니다.</p>
      <div className="rows">
        {list.map((p) => (
          <div className="line" key={p.id}><Icon name={p.icon} /><button type="button" className="line-main link-like" onClick={() => { go(p.id); onClose() }}><b>{titleOf(p)}</b><small>{when(p.trashed_at!)} 이동</small></button><button type="button" className="btn" onClick={() => void restore(p.id)}>복구</button></div>
        ))}
        {!list.length && <p className="muted pad">휴지통이 비어 있습니다.</p>}
      </div>
    </Modal>
  )
}

const inviteUrl = (token: string) => `${location.origin}${location.pathname}#/invite/${token}`

/** 가입은 편집하려고 하는 것이라 편집을 기본으로 둔다. */
function Request({ r, busy, act }: { r: JoinRequest; busy: boolean; act: (job: () => Promise<unknown>) => Promise<void> }) {
  const [role, setRole] = useState<JoinRole>('editor')
  return (
    <div className="line">
      <span className="line-main"><b>{r.display_name}</b><small>{r.email}</small><small>{when(r.created_at)} 신청</small></span>
      <select className="field small" value={role} disabled={busy} aria-label={`${r.display_name} 승인 권한`} onChange={(e) => setRole(e.target.value as typeof role)}>
        {(['editor', 'designer', 'viewer'] as JoinRole[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
      </select>
      <button type="button" className="btn primary" disabled={busy} onClick={() => void act(async () => { await wiki.store.approve(r.user_id, role); wiki.toast(`${r.display_name}님을 ${ROLE_NAME[role]} 권한으로 승인했습니다.`) })}>승인</button>
      <button type="button" className="btn danger" disabled={busy} onClick={() => confirm(`${r.display_name}님의 신청을 거절할까요? 신청과 계정이 삭제됩니다.`) && void act(() => wiki.store.reject(r.user_id))}>거절</button>
    </div>
  )
}

export function MembersDialog({ onClose }: { onClose: () => void }) {
  const me = useWiki((s) => s.me)!
  const requests = useWiki((s) => s.requests)
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<Invite[]>([])
  const [role, setRole] = useState<Role>('editor')
  const [label, setLabel] = useState('')
  const [made, setMade] = useState<{ url: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const out = useRef<HTMLInputElement>(null)
  const load = () => wiki.run(async () => {
    const [m, i, requests] = await Promise.all([wiki.store.members(), wiki.store.invites(), wiki.store.requests()])
    setMembers(m); setInvites(i); wiki.set({ requests })
  }, '멤버를 불러오지 못했습니다.')
  useEffect(() => void load(), [])
  const act = async (job: () => Promise<unknown>) => { setBusy(true); await wiki.run(job); await load(); setBusy(false) }
  const make = (p: Parameters<typeof wiki.store.createInvite>[0], text: string) => act(async () => { setMade({ url: inviteUrl(await wiki.store.createInvite(p)), text }); setLabel('') })
  const copy = async () => {
    try { await navigator.clipboard.writeText(made!.url); wiki.toast('링크를 복사했습니다.') } catch { out.current?.select(); wiki.toast('자동으로 복사하지 못했습니다. 선택된 주소를 직접 복사해 주세요.') }
  }
  const nameOf = (id: string | null) => members?.find((m) => m.user_id === id)?.display_name ?? ''
  return (
    <Modal title="멤버 관리" onClose={onClose} className="members-modal">
      <section>
        <h3>가입 신청{requests.length > 0 && ` ${requests.length}건`}</h3>
        {requests.length > 0 && <p className="notice">이메일은 본인 확인이 되지 않았습니다. 신청한 사람이 맞는지 직접 확인한 뒤 승인해 주세요.</p>}
        {requests.map((r) => <Request key={r.user_id} r={r} busy={busy} act={act} />)}
        {!requests.length && <p className="muted">기다리는 신청이 없습니다.</p>}
      </section>
      <section>
        <h3>초대 링크 만들기</h3>
        <form className="invite-form" onSubmit={(e) => { e.preventDefault(); void make({ role, label: label.trim() }, `${ROLE_NAME[role]} 권한 초대 링크입니다. 7일 안에 한 번만 쓸 수 있습니다.`) }}>
          <label>권한<select className="field" value={role} onChange={(e) => setRole(e.target.value as Role)}>{(['editor', 'designer', 'viewer', 'owner'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</select></label>
          <label>받는 사람 메모<input className="field" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="예: 운영팀 담당자" /></label>
          <button type="submit" className="btn primary" disabled={busy}>링크 만들기</button>
        </form>
        {role === 'designer' && <p className="muted">글 고치기에 더해 문서 양식과 화면 디자인을 바꿀 수 있어요. 멤버 관리와 공개 범위는 바꿀 수 없어요.</p>}
        {role === 'owner' && <p className="muted">소유자는 멤버를 초대하고 내보내며 다른 소유자의 역할도 바꿀 수 있습니다.</p>}
        {made && (
          <div className="made" role="status">
            <p>{made.text} 링크를 가진 사람은 누구나 쓸 수 있으니 받을 사람에게만 직접 전달해 주세요. 이 창을 닫으면 다시 볼 수 없습니다.</p>
            <div><input ref={out} className="field" readOnly value={made.url} aria-label="만든 링크" onFocus={(e) => e.target.select()} /><button type="button" className="btn" onClick={() => void copy()}><Copy size={16} />복사</button></div>
          </div>
        )}
      </section>
      <section>
        <h3>멤버</h3>
        {!members ? <p className="muted">불러오는 중입니다.</p> : members.map((m) => (
          <div className="line" key={m.user_id}>
            <span className="line-main"><b>{m.display_name}{m.user_id === me.user_id && ' (나)'}</b><small>{m.email}</small></span>
            <select className="field small" value={m.role} disabled={busy} aria-label={`${m.display_name} 권한`} onChange={(e) => {
              const r = e.target.value as Role
              if (m.user_id === me.user_id && !confirm('내 권한을 바꾸면 멤버 관리를 할 수 없게 됩니다. 바꿀까요?')) return
              void act(async () => { await wiki.store.setRole(m.user_id, r); if (m.user_id === me.user_id) wiki.set({ me: await wiki.store.me() }) })
            }}>{(['owner', 'designer', 'editor', 'viewer'] as Role[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</select>
            <button type="button" className="btn" disabled={busy} onClick={() => void make({ reset: m.user_id }, `${m.display_name}님의 비밀번호 재설정 링크입니다. 24시간 안에 한 번만 쓸 수 있습니다.`)}>비밀번호 재설정</button>
            <button type="button" className="btn danger" disabled={busy || m.user_id === me.user_id} onClick={() => confirm(`${m.display_name}님을 내보낼까요? 바로 위키를 볼 수 없게 되고 로그인 계정도 삭제됩니다. 쓴 글은 남습니다.`) && void act(() => wiki.store.removeMember(m.user_id))}>내보내기</button>
          </div>
        ))}
      </section>
      <section>
        <h3>아직 쓰지 않은 링크</h3>
        {invites.map((i) => (
          <div className="line" key={i.id}>
            <span className="line-main"><b>{i.kind === 'reset' ? `비밀번호 재설정 · ${nameOf(i.target_user)}` : `${ROLE_NAME[i.role!]} 초대${i.label ? ` · ${i.label}` : ''}`}</b><small>{when(i.expires_at)}까지</small></span>
            <button type="button" className="btn" disabled={busy} onClick={() => void act(() => wiki.store.revokeInvite(i.id))}>취소하기</button>
          </div>
        ))}
        {!invites.length && <p className="muted">대기 중인 링크가 없습니다.</p>}
      </section>
    </Modal>
  )
}
