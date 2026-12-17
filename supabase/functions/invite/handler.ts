// 초대·비밀번호 재설정 링크 처리. 토큰 원문은 저장하지도, 로그에 남기지도 않는다.
// deps 를 주입받아 로컬에서 그대로 시험할 수 있다 (tests/invite.test.ts).

export type Deps = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: unknown }>
  createUser: (email: string, password: string) => Promise<{ id?: string; error?: string }>
  setPassword: (userId: string, password: string) => Promise<{ error?: string }>
  deleteUser: (userId: string) => Promise<unknown>
}

export const ORIGIN = 'https://he0ei.github.io'

const headers = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
  Vary: 'Origin',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
const fail = (status: number, code: string) => reply(status, { error: code })

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return fail(405, 'METHOD')

  let body: any
  try {
    const raw = await req.text()
    if (raw.length > 4000) return fail(413, 'TOO_LARGE')
    body = JSON.parse(raw)
  } catch {
    return fail(400, 'BAD_REQUEST')
  }
  const token = body?.token
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return fail(404, 'INVITE_INVALID')
  const hash = await sha256(token)

  if (body.action === 'peek') {
    const { data, error } = await deps.rpc('peek_invite', { p_hash: hash })
    if (error) return fail(500, 'SERVER')
    return data?.[0] ? reply(200, data[0]) : fail(404, 'INVITE_INVALID')
  }
  if (body.action !== 'accept') return fail(400, 'BAD_REQUEST')

  const password = body.password
  if (typeof password !== 'string' || password.length < 10 || new TextEncoder().encode(password).length > 72) {
    return fail(400, 'WEAK_PASSWORD')
  }

  // 입력값 검사는 링크를 붙잡기 전에 끝낸다. 잘못 입력했다고 링크가 소모되지 않는다.
  const peek = await deps.rpc('peek_invite', { p_hash: hash })
  if (peek.error) return fail(500, 'SERVER')
  if (!peek.data?.[0]) return fail(404, 'INVITE_INVALID')
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (peek.data[0].kind === 'invite') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return fail(400, 'BAD_EMAIL')
    if (!name || name.length > 40) return fail(400, 'BAD_NAME')
  }

  const claimed = await deps.rpc('claim_invite', { p_hash: hash })
  if (claimed.error) return fail(500, 'SERVER')
  const claim = claimed.data?.[0]
  if (!claim) return fail(409, 'INVITE_BUSY')
  const ids = { p_invite: claim.invite_id, p_claim: claim.claim_id }
  const release = () => deps.rpc('release_invite', ids)

  if (claim.kind === 'reset') {
    const r = await deps.setPassword(claim.target_user, password)
    if (r.error) {
      await release()
      return fail(400, /password/i.test(r.error) ? 'WEAK_PASSWORD' : 'SERVER')
    }
    const done = await deps.rpc('finish_reset', ids)
    return done.error ? fail(500, 'SERVER') : reply(200, { ok: true, kind: 'reset' })
  }

  const orphan = await deps.rpc('clear_orphan_account', { p_email: email })
  if (orphan.error || orphan.data === 'member') {
    await release()
    return orphan.error ? fail(500, 'SERVER') : fail(409, 'ALREADY_MEMBER')
  }
  const user = await deps.createUser(email, password)
  if (!user.id) {
    await release()
    const weak = /password/i.test(user.error ?? '')
    return fail(weak ? 400 : 500, weak ? 'WEAK_PASSWORD' : 'SERVER')
  }
  const done = await deps.rpc('finish_invite', { ...ids, p_user: user.id, p_name: name })
  if (done.error) {
    // 멤버십을 만들지 못하면 계정도 남기지 않는다.
    await deps.deleteUser(user.id)
    await release()
    return fail(409, 'INVITE_INVALID')
  }
  return reply(200, { ok: true, kind: 'invite' })
}
