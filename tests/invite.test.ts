import { describe, expect, it } from 'vitest'
import { handle, type Deps } from '../supabase/functions/invite/handler'

const TOKEN = 'a'.repeat(43)
// DB 함수와 같은 규칙을 흉내 낸 대역. 실제 SQL 은 별도로 롤백 시험한다.
function fake(kind: 'invite' | 'reset' = 'invite', over: Partial<Deps> = {}) {
  const s = { claimed: null as string | null, used: false, members: [] as string[], users: [] as string[], log: [] as string[] }
  const row = { kind, role: 'editor', email: kind === 'reset' ? 'v@t.test' : null }
  const deps: Deps = {
    rpc: async (fn, a: any) => {
      s.log.push(fn)
      if (fn === 'peek_invite') return { data: s.used ? [] : [row], error: null }
      if (fn === 'claim_invite') {
        if (s.used || s.claimed) return { data: [], error: null }
        s.claimed = 'c1'
        return { data: [{ invite_id: 'i', claim_id: 'c1', kind, target_user: 'u0' }], error: null }
      }
      if (fn === 'release_invite') { s.claimed = null; return { data: null, error: null } }
      if (fn === 'clear_orphan_account') return { data: a.p_email === 'dup@t.test' ? 'member' : 'clear', error: null }
      if (fn === 'finish_invite') { s.used = true; s.members.push(a.p_user); return { data: null, error: null } }
      if (fn === 'finish_reset') { s.used = true; return { data: null, error: null } }
      throw new Error(fn)
    },
    createUser: async (email) => { s.users.push(email); return { id: 'u-' + email } },
    setPassword: async () => ({}),
    deleteUser: async () => { s.users.pop() },
    ...over,
  }
  return { s, deps }
}
const call = (deps: Deps, body: unknown) =>
  handle(new Request('https://x/invite', { method: 'POST', body: JSON.stringify(body) }), deps)
const ok = { action: 'accept', token: TOKEN, email: 'A@t.test', name: '가', password: 'longpassword' }

describe('초대 처리', () => {
  it('정상 수락 후 재사용은 거절한다', async () => {
    const { s, deps } = fake()
    expect((await call(deps, ok)).status).toBe(200)
    expect(s.members).toEqual(['u-a@t.test'])
    expect((await call(deps, ok)).status).toBe(404)
    expect(s.members.length).toBe(1)
  })
  it('동시에 두 번 눌러도 한 명만 만든다', async () => {
    const { s, deps } = fake()
    const r = await Promise.all([call(deps, ok), call(deps, { ...ok, email: 'b@t.test' })])
    expect(r.filter((x) => x.status === 200).length).toBe(1)
    expect(s.members.length).toBe(1)
  })
  it('입력 오류는 링크를 소모하지 않는다', async () => {
    const { s, deps } = fake()
    expect((await call(deps, { ...ok, password: 'short' })).status).toBe(400)
    expect((await call(deps, { ...ok, email: 'nope' })).status).toBe(400)
    expect((await call(deps, { ...ok, name: ' ' })).status).toBe(400)
    expect(s.log).not.toContain('claim_invite')
  })
  it('이미 멤버인 이메일이면 링크를 되돌려 둔다', async () => {
    const { s, deps } = fake()
    expect((await call(deps, { ...ok, email: 'dup@t.test' })).status).toBe(409)
    expect(s.claimed).toBeNull()
    expect(s.users).toEqual([])
  })
  it('멤버십을 못 만들면 계정도 지운다', async () => {
    const { s, deps } = fake()
    const rpc = deps.rpc
    deps.rpc = async (fn, a) => (fn === 'finish_invite' ? { data: null, error: 'x' } : rpc(fn, a))
    expect((await call(deps, ok)).status).toBe(409)
    expect(s.users).toEqual([])
  })
  it('재설정 링크는 비밀번호만 바꾸고 한 번만 쓴다', async () => {
    const { s, deps } = fake('reset')
    expect((await call(deps, { action: 'accept', token: TOKEN, password: 'longpassword' })).status).toBe(200)
    expect(s.users).toEqual([])
    expect((await call(deps, { action: 'accept', token: TOKEN, password: 'longpassword' })).status).toBe(404)
  })
  it('형식이 다른 토큰과 메서드는 DB 조회 없이 거절한다', async () => {
    const { s, deps } = fake()
    expect((await call(deps, { action: 'peek', token: 'x' })).status).toBe(404)
    expect((await handle(new Request('https://x', { method: 'GET' }), deps)).status).toBe(405)
    expect(s.log).toEqual([])
  })
})
