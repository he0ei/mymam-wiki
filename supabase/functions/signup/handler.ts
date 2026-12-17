// 승인제 회원가입. 계정과 신청만 만들고 권한은 주지 않는다. 역할은 소유자가 승인할 때 정한다.
// 이미 있는 이메일이어도 새 신청과 똑같이 답한다(가입 여부를 알려 주지 않는다). 기존 계정은 건드리지 않는다.

export type Deps = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: any; error: unknown }>
  createUser: (email: string, password: string) => Promise<{ id?: string; exists?: boolean }>
  deleteUser: (userId: string) => Promise<unknown>
  hashIp: (ip: string) => Promise<string>
  /** 응답 시간 차이로 가입 여부가 드러나지 않게 맞추는 최소 시간(ms) */
  minMs: number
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
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const password = body?.password
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return fail(400, 'BAD_EMAIL')
  if (!name || name.length > 40) return fail(400, 'BAD_NAME')
  if (typeof password !== 'string' || password.length < 10 || new TextEncoder().encode(password).length > 72) return fail(400, 'WEAK_PASSWORD')

  const started = Date.now()
  const res = await apply(email, name, password, req, deps)
  await new Promise((r) => setTimeout(r, Math.max(0, deps.minMs - (Date.now() - started))))
  return res
}

async function apply(email: string, name: string, password: string, req: Request, deps: Deps) {
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const begin = await deps.rpc('begin_signup', { p_email: email, p_ip: await deps.hashIp(ip) })
  if (begin.error) return fail(500, 'SERVER')
  if (begin.data === 'limited') return fail(429, 'SIGNUP_LIMITED')
  if (begin.data !== 'ok') return reply(200, { ok: true })
  const user = await deps.createUser(email, password)
  if (user.exists) return reply(200, { ok: true })
  if (!user.id) return fail(500, 'SERVER')
  const done = await deps.rpc('finish_signup', { p_user: user.id, p_name: name })
  if (done.error) {
    // 신청을 남기지 못하면 계정도 남기지 않는다.
    await deps.deleteUser(user.id)
    return fail(500, 'SERVER')
  }
  return reply(200, { ok: true })
}
