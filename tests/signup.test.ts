import { describe, expect, it } from 'vitest'
import { handle, type Deps } from '../supabase/functions/signup/handler'

function fake(begin = 'ok', over: Partial<Deps> = {}) {
  const s = { log: [] as [string, any][], users: [] as string[] }
  const deps: Deps = {
    minMs: 0,
    hashIp: async (ip) => 'h:' + ip,
    rpc: async (fn, a) => { s.log.push([fn, a]); return { data: fn === 'begin_signup' ? begin : null, error: null } },
    createUser: async (email) => { s.users.push(email); return { id: 'u1' } },
    deleteUser: async () => { s.users.pop() },
    ...over,
  }
  return { s, deps }
}
const call = (deps: Deps, body: unknown, headers = {}) => handle(new Request('https://x', { method: 'POST', body: JSON.stringify(body), headers }), deps)
const good = { email: ' A@t.test ', name: ' 가 ', password: 'longpassword' }

describe('회원가입 신청', () => {
  it('계정과 신청만 만들고 보낸 역할은 무시한다', async () => {
    const { s, deps } = fake()
    expect((await call(deps, { ...good, role: 'owner', approved_role: 'owner' })).status).toBe(200)
    expect(s.users).toEqual(['a@t.test'])
    expect(s.log[1]).toEqual(['finish_signup', { p_user: 'u1', p_name: '가' }])
    expect(JSON.stringify(s.log)).not.toContain('owner')
  })
  it('이미 있는 이메일도 같은 응답이고 계정을 건드리지 않는다', async () => {
    const a = fake(), b = fake('exists'), c = fake('ok', { createUser: async () => ({ exists: true }) })
    const [x, y, z] = await Promise.all([a, b, c].map(async ({ deps }) => { const r = await call(deps, good); return [r.status, await r.text()] }))
    expect(y).toEqual(x)
    expect(z).toEqual(x)
    expect(b.s.users).toEqual([])
    expect(c.s.log.map((l) => l[0])).toEqual(['begin_signup'])
  })
  it('제한에 걸리면 계정을 만들지 않는다', async () => {
    const { s, deps } = fake('limited')
    expect((await call(deps, good)).status).toBe(429)
    expect(s.users).toEqual([])
  })
  it('신청을 남기지 못하면 계정도 지운다', async () => {
    const { s, deps } = fake()
    const rpc = deps.rpc
    deps.rpc = async (fn, a) => (fn === 'finish_signup' ? { data: null, error: 'x' } : rpc(fn, a))
    expect((await call(deps, good)).status).toBe(500)
    expect(s.users).toEqual([])
  })
  it('잘못된 입력은 DB 에 닿기 전에 거절한다', async () => {
    const { s, deps } = fake()
    for (const bad of [{ email: 'x' }, { email: 'a'.repeat(250) + '@t.test' }, { name: ' ' }, { name: 'a'.repeat(41) }, { password: 'short' }, { password: '가'.repeat(25) }, { password: 1 }, { x: 'a'.repeat(4000) }]) {
      expect((await call(deps, { ...good, ...bad })).status).toBeGreaterThanOrEqual(400)
    }
    expect((await call(deps, null)).status).toBe(400)
    expect(s.log).toEqual([])
  })
  it('횟수 제한은 플랫폼이 붙인 주소를 먼저 쓴다', async () => {
    const { s, deps } = fake()
    await call(deps, good, { 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9' })
    expect(s.log[0][1].p_ip).toBe('h:1.1.1.1')
  })
})
