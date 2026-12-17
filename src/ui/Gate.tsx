import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ROLE_NAME, UserError, type InviteInfo } from '../store/types'
import { wiki } from '../wiki'

const Shell = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="gate"><div className="gate-in"><div className="ws"><b>M</b>MYMAM Wiki</div><h1>{title}</h1>{children}</div></div>
)
const msg = (e: unknown) => (e instanceof UserError ? e.message : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')

export function Login({ onDone, email: preset = '' }: { onDone: () => void; email?: string }) {
  const [email, setEmail] = useState(preset)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await wiki.store.signIn(email, password); onDone() } catch (x) { setError(msg(x)); setBusy(false) }
  }
  return (
    <Shell title="로그인">
      <p className="muted">초대받은 사람만 볼 수 있는 위키입니다.</p>
      <form onSubmit={(e) => void submit(e)}>
        <label>이메일<input className="field" type="email" name="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>비밀번호<input className="field" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? '로그인 중' : '로그인'}</button>
      </form>
      <p className="note">비밀번호를 잊었거나 초대가 필요하면 위키 소유자에게 링크를 요청해 주세요.</p>
    </Shell>
  )
}

export function InviteScreen({ token, onDone }: { token: string; onDone: () => void }) {
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { wiki.store.peekInvite(token).then((i) => { setInfo(i); if (i.email) setEmail(i.email) }, (e) => setError(msg(e))) }, [token])
  const reset = info?.kind === 'reset'
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== again) return setError('두 비밀번호가 서로 다릅니다.')
    setBusy(true)
    try {
      await wiki.store.signOut() // 다른 계정으로 로그인돼 있으면 먼저 나간다
      await wiki.store.acceptInvite(reset ? { token, password } : { token, email, name, password })
    } catch (x) { setError(msg(x)); return setBusy(false) }
    history.replaceState(null, '', '#/') // 쓴 토큰을 주소에서 지운다
    try { await wiki.store.signIn(email, password) } catch { /* 로그인 화면에서 이어서 한다 */ }
    onDone()
  }
  if (!info) return (
    <Shell title={error ? '사용할 수 없는 링크' : '링크 확인 중'}>
      <p className={error ? 'error' : 'muted'} role="status">{error || '잠시만 기다려 주세요.'}</p>
      {error && <button type="button" className="btn" onClick={() => { location.hash = '/' }}>로그인 화면으로</button>}
    </Shell>
  )
  return (
    <Shell title={reset ? '새 비밀번호 정하기' : '위키 참여하기'}>
      {!reset && <p className="muted"><b>{ROLE_NAME[info.role!]}</b> 권한으로 초대받았습니다. 로그인에 쓸 이메일과 비밀번호를 정해 주세요.</p>}
      <form onSubmit={(e) => void submit(e)}>
        <label>이메일<input className="field" type="email" autoComplete="username" required readOnly={reset} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {!reset && <label>이름<input className="field" autoComplete="name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="수정 기록에 표시됩니다" /></label>}
        <label>비밀번호<input className="field" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="10자 이상" /></label>
        <label>비밀번호 확인<input className="field" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? '처리 중' : reset ? '비밀번호 바꾸기' : '참여하기'}</button>
      </form>
    </Shell>
  )
}

export const NoAccess = ({ onSignOut }: { onSignOut: () => void }) => (
  <Shell title="접근 권한이 없습니다"><p className="muted">이 계정은 위키 멤버가 아닙니다. 소유자에게 초대 링크를 요청해 주세요.</p><button type="button" className="btn" onClick={onSignOut}>로그아웃</button></Shell>
)
