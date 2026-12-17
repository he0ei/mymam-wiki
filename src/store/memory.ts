// 개발 전용 인메모리 저장소. main.tsx 가 import.meta.env.DEV 일 때만 불러오므로 배포 빌드에는 들어가지 않는다.
// 주소 예: http://localhost:5199/mymam-wiki/?role=viewer
import { checkImage, UserError, type Invite, type JoinRequest, type Member, type Page, type Role, type Store, type Version, type Draft } from './types'

import { handle } from '../../supabase/functions/share/handler'

export const DEMO_MARK = 'mymam-wiki-in-memory-demo-store'
const seeds = import.meta.glob<{ default: any[] }>('../../.local/seed.json', { eager: true })
const images = import.meta.glob<string>('../../.local/img/*', { eager: true, query: '?url', import: 'default' })
const text = (t: string) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })
const wait = () => new Promise((r) => setTimeout(r, 120))
const clone = <T,>(x: T): T => structuredClone(x)

export function createMemoryStore(): Store {
  const query = new URLSearchParams(location.search)
  const role = (query.get('role') ?? 'owner') as Role
  const now = () => new Date().toISOString()
  const meta = { trashed_at: null, updated_at: now(), updated_by_name: null, version: 1, props: [] }
  const sample: Page[] = [
    { ...meta, id: 'p1', parent_id: null, position: 1, title: '예시 홈', icon: 'home', content: { type: 'doc', content: [text('첫 문단입니다.'), text('둘째 문단입니다.')] } },
    { ...meta, id: 'p2', parent_id: null, position: 2, title: '예시 가이드', icon: 'book', content: { type: 'doc', content: [text('가이드 내용')] } },
    { ...meta, id: 'p3', parent_id: 'p2', position: 1, title: '하위 페이지', icon: 'file', content: { type: 'doc', content: [text('하위 내용')] } },
  ]
  const seed = Object.values(seeds)[0]?.default
  const pages: Page[] = seed ? seed.map((p) => ({ ...meta, ...p })) : sample
  let versions: (Version & Draft & { page_id: string })[] = []
  let vid = 1
  const snap = (p: Page, restored: number | null = null) =>
    versions.unshift({ id: vid++, page_id: p.id, version: p.version, title: p.title, icon: p.icon, props: clone(p.props), content: clone(p.content), restored_from: restored, saved_by_name: p.updated_by_name, saved_at: now() })
  pages.forEach((p) => snap(p))
  let members: Member[] = [
    { user_id: 'me', email: 'me@example.test', display_name: '나', role, created_at: now() },
    { user_id: 'u2', email: 'editor@example.test', display_name: '편집자', role: 'editor', created_at: now() },
  ]
  let invites: Invite[] = []
  const blobs = new Map<string, string>()
  let failing = false
  let signedIn = !query.has('login')
  // ?pending 승인 대기, ?outsider 멤버 아님, ?requests 가입 신청 두 건, ?shared 홈 공유
  let standing: 'member' | 'pending' | 'outsider' = query.has('pending') ? 'pending' : query.has('outsider') ? 'outsider' : 'member'
  let requests: JoinRequest[] = query.has('requests') ? ['가람', '나래'].map((n, i) => ({ user_id: 'r' + i, email: `r${i}@example.test`, display_name: n, created_at: now() })) : []
  const tokens = new Map<string, string>(query.has('shared') ? [[pages[0].id, 'demo'.padEnd(43, 's')]] : [])
  const newToken = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '').slice(0, 43)
  const ownerOnly = () => { if (role !== 'owner') throw new UserError('이 작업을 할 권한이 없습니다.') }
  const find = (id: string) => pages.find((p) => p.id === id) ?? (() => { throw new UserError('페이지를 찾을 수 없습니다.') })()
  const write = () => {
    if (failing) throw new Error('offline')
    if (role === 'viewer') throw new UserError('이 작업을 할 권한이 없습니다.')
  }
  const demo = {
    tokens,
    stand: (s: typeof standing) => (standing = s),
    get members() { return members },
    mark: DEMO_MARK,
    pages,
    fail: (on: boolean) => (failing = on),
    remoteEdit(id: string, t = '다른 사람이 쓴 문단') {
      const p = find(id)
      p.content = clone(p.content)
      p.content.content!.push(text(t))
      Object.assign(p, { version: p.version + 1, updated_by_name: '편집자', updated_at: now() })
      snap(p)
    },
  }
  ;(window as any).demo = demo

  return {
    signedIn: async () => signedIn,
    onSignedOut() {},
    async signIn() { await wait(); signedIn = true },
    async signOut() { signedIn = false },
    me: async () => (signedIn && standing === 'member' ? members[0] : null),
    waiting: async () => signedIn && standing === 'pending',
    async signUp() { await wait(); standing = 'pending' },
    shares: async () => [...tokens.keys()],
    async shareToken(id) { ownerOnly(); return tokens.get(id) ?? null },
    async setShare(id, on) { await wait(); ownerOnly(); if (on) tokens.set(id, newToken()); else tokens.delete(id) },
    async renewShare(id) { await wait(); ownerOnly(); tokens.set(id, newToken()) },
    // 운영과 같은 처리 코드를 지나게 해서 응답에 다른 페이지 정보가 없는지 그대로 본다.
    async openShared(token) {
      const res = await handle(new Request('https://x.test', { method: 'POST', body: JSON.stringify({ token }), headers: { authorization: 'Bearer eyJdemo' } }), {
        getPage: async (t) => {
          const p = pages.find((x) => tokens.get(x.id) === t)
          let up: Page | undefined = p
          while (up && !up.trashed_at) up = pages.find((x) => x.id === up!.parent_id)
          return { data: p && !up ? { page_id: p.id, ...clone(p) } : null, error: null }
        },
        sign: async (paths) => Object.fromEntries(paths.map((x) => [x, blobs.get(x) ?? Object.entries(images).find(([k]) => k.endsWith('/' + x))?.[1] ?? ''])),
        isMember: async () => signedIn && standing === 'member',
      })
      const body = await res.json()
      ;(demo as any).sharedResponse = body
      if (!res.ok) throw new UserError('공유가 꺼졌거나 링크가 바뀐 문서입니다. 링크를 보낸 사람에게 새 링크를 요청해 주세요.')
      return body
    },
    requests: async () => clone(requests),
    async approve(id, r) { await wait(); ownerOnly(); const q = requests.find((x) => x.user_id === id)!; members.push({ ...q, role: r }); requests = requests.filter((x) => x !== q) },
    async reject(id) { await wait(); ownerOnly(); requests = requests.filter((x) => x.user_id !== id) },
    listPages: async () => clone(pages),
    async getPage(id) { await wait(); return clone(find(id)) },
    async createPage({ draft, ...p }) {
      await wait(); write()
      const blank: Draft = { title: '', icon: 'file', props: [], content: { type: 'doc', content: [{ type: 'paragraph' }] } }
      const page: Page = { ...meta, ...clone(draft ?? blank), ...p, updated_by_name: '나', updated_at: now() }
      pages.push(page); snap(page)
      return clone(page)
    },
    async savePage(id, draft, base, restored) {
      await wait(); write()
      const p = find(id)
      if (p.version !== base) return { ok: false, remote: clone(p) }
      Object.assign(p, clone(draft), { version: base + 1, updated_by_name: '나', updated_at: now() })
      snap(p, restored ?? null)
      return { ok: true, page: clone(p) }
    },
    async movePage(id, parent_id, position) { await wait(); write(); Object.assign(find(id), { parent_id, position }) },
    async trashPage(id, t) { await wait(); write(); find(id).trashed_at = t ? now() : null },
    async search(q) {
      await wait()
      return pages.filter((p) => !p.trashed_at && (p.title + JSON.stringify(p.content)).includes(q)).map((p) => ({ id: p.id, title: p.title, icon: p.icon, snippet: '' }))
    },
    versions: async (id) => versions.filter((v) => v.page_id === id),
    async getVersion(id) { const { title, icon, props, content } = versions.find((v) => v.id === id)!; return clone({ title, icon, props, content }) },
    async uploadImage(f) { checkImage(f); await wait(); write(); const k = crypto.randomUUID() + '.png'; blobs.set(k, URL.createObjectURL(f)); return k },
    async imageUrl(p) {
      const u = blobs.get(p) ?? Object.entries(images).find(([k]) => k.endsWith('/' + p))?.[1]
      if (!u) throw new UserError('이미지를 불러오지 못했습니다.')
      return u
    },
    members: async () => clone(members),
    async setRole(id, r) {
      if (id === 'me' && r !== 'owner') throw new UserError('마지막 소유자는 내보내거나 역할을 바꿀 수 없습니다.')
      members = members.map((m) => (m.user_id === id ? { ...m, role: r } : m))
    },
    async removeMember(id) { members = members.filter((m) => m.user_id !== id) },
    invites: async () => clone(invites),
    async createInvite(p) {
      const r = 'reset' in p
      invites.unshift({ id: crypto.randomUUID(), kind: r ? 'reset' : 'invite', role: r ? null : p.role, target_user: r ? p.reset : null, label: r ? null : p.label, created_at: now(), expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), used_at: null, revoked_at: null })
      return 'demo'.padEnd(43, 'x')
    },
    async revokeInvite(id) { invites = invites.filter((i) => i.id !== id) },
    peekInvite: async (t) => { if (!t.startsWith('demo')) throw new UserError('이미 사용했거나 만료·취소된 링크입니다.'); return { kind: 'invite', role: 'editor', email: null, expires_at: now() } },
    async acceptInvite() { await wait() },
  }
}
