import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ROLE_NAME, UserError, type InviteInfo } from '../store/types'
import { wiki } from '../wiki'

const Shell = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="gate"><div className="gate-in"><div className="ws"><b>M</b>MYMAM Wiki</div><h1>{title}</h1>{children}</div></div>
)
export const msg = (e: unknown) => (e instanceof UserError ? e.message : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')

/** 로그인하지 않은 사람의 첫 화면. 로그인과 회원가입을 따로 둔다. */
export function Entrance({ onDone, start = 'login', onBack }: { onDone: () => void; start?: 'login' | 'signup'; onBack?: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup' | 'sent'>(start)
  const [email, setEmail] = useState('')
  if (mode === 'signup') return <SignUp email={email} onEmail={setEmail} onSent={() => setMode('sent')} onLogin={() => setMode('login')} onBack={onBack} />
  if (mode === 'sent') return (
    <Shell title="승인을 기다려 주세요">
      <p>가입 신청을 보냈습니다. 위키 소유자가 승인하면 방금 정한 이메일과 비밀번호로 로그인할 수 있습니다.</p>
      <p className="note">승인 알림 메일은 가지 않으니 소유자에게 신청했다고 알려 주세요. 이미 가입했거나 신청한 이메일이면 새로 접수되지 않습니다. 그때는 처음 정한 비밀번호로 로그인해 주세요.</p>
      <button type="button" className="btn big" onClick={() => setMode('login')}>로그인 화면으로</button>
      <Back onBack={onBack} />
    </Shell>
  )
  return <Login email={email} onEmail={setEmail} onDone={onDone} onSignUp={() => setMode('signup')} onBack={onBack} />
}

const Back = ({ onBack }: { onBack?: () => void }) => (onBack ? <p className="note"><button type="button" className="link" onClick={onBack}>보던 문서로 돌아가기</button></p> : null)

function Login({ email, onEmail, onDone, onSignUp, onBack }: { onBack?: () => void; email: string; onEmail: (v: string) => void; onDone: () => void; onSignUp: () => void }) {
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
      <p className="muted">문서를 편집하려면 로그인해 주세요. 보기는 받은 문서 링크로 로그인 없이 할 수 있습니다.</p>
      <form onSubmit={(e) => void submit(e)}>
        <label>이메일<input className="field" type="email" name="email" autoComplete="username" required value={email} onChange={(e) => onEmail(e.target.value)} /></label>
        <label>비밀번호<input className="field" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? '로그인 중' : '로그인'}</button>
      </form>
      <div className="gate-alt">
        <p className="muted">편집 권한이 필요하면 가입을 신청해 주세요. 소유자가 승인하면 편집할 수 있습니다.</p>
        <button type="button" className="btn big" onClick={onSignUp}>회원가입</button>
      </div>
      <p className="note">비밀번호를 잊었다면 위키 소유자에게 비밀번호 재설정 링크를 요청해 주세요. 재설정 메일은 자동으로 가지 않습니다.</p>
      <Back onBack={onBack} />
    </Shell>
  )
}

function SignUp({ email, onEmail, onSent, onLogin, onBack }: { onLogin: () => void; email: string; onEmail: (v: string) => void; onSent: () => void; onBack?: () => void }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== again) return setError('두 비밀번호가 서로 다릅니다.')
    setBusy(true)
    try { await wiki.store.signUp({ email, name, password }); onSent() } catch (x) { setError(msg(x)); setBusy(false) }
  }
  return (
    <Shell title="회원가입">
      <p className="muted">편집하려면 가입한 뒤 소유자의 승인이 필요합니다. 보기는 가입 없이 할 수 있습니다.</p>
      <form onSubmit={(e) => void submit(e)}>
        <label>이메일<input className="field" type="email" name="email" autoComplete="username" required maxLength={254} value={email} onChange={(e) => onEmail(e.target.value)} /></label>
        <label>이름<input className="field" name="name" autoComplete="name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="소유자가 알아볼 수 있는 이름" /></label>
        <label>비밀번호<input className="field" type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="10자 이상" /></label>
        <label>비밀번호 확인<input className="field" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? '신청 중' : '가입 신청하기'}</button>
      </form>
      <p className="note">이미 계정이 있나요? <button type="button" className="link" onClick={onLogin}>로그인</button></p>
      <Back onBack={onBack} />
    </Shell>
  )
}

export function Waiting({ onCheck, onSignOut }: { onCheck: () => Promise<unknown>; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Shell title="승인 대기 중">
      <p>가입 신청이 접수되었습니다. 위키 소유자가 승인하면 편집할 수 있고, 이 화면이 위키로 바뀝니다. 그동안에도 받은 문서 링크로 볼 수는 있습니다.</p>
      <p className="note">오래 걸리면 소유자에게 직접 알려 주세요.</p>
      <div className="banner-btns"><button type="button" className="btn primary" disabled={busy} onClick={() => { setBusy(true); void onCheck().finally(() => setBusy(false)) }}>{busy ? '확인 중' : '승인 확인'}</button><button type="button" className="btn" onClick={onSignOut}>로그아웃</button></div>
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
  <Shell title="편집 권한이 없습니다"><p className="muted">이 계정은 위키 멤버가 아닙니다. 신청이 거절되었거나 멤버에서 빠진 계정일 수 있습니다. 로그아웃한 뒤 다시 신청하거나 소유자에게 문의해 주세요.</p><button type="button" className="btn" onClick={onSignOut}>로그아웃</button></Shell>
)
