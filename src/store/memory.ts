// 개발 전용 인메모리 저장소. main.tsx 가 import.meta.env.DEV 일 때만 불러오므로 배포 빌드에는 들어가지 않는다.
// 주소 예: http://localhost:5199/mymam-wiki/?role=viewer
import { PLAIN } from '../design'
import { checkImage, UserError, type Design, type Invite, type JoinRequest, type Member, type Page, type Role, type Store, type Template, type Version, type Draft } from './types'

import starters from '../../supabase/migrations/0006_templates_and_design.sql?raw'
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
  // ?pending 승인 대기, ?outsider 멤버 아님, ?requests 가입 신청 두 건, ?hidden 홈은 멤버만
  let standing: 'member' | 'pending' | 'outsider' = query.has('pending') ? 'pending' : query.has('outsider') ? 'outsider' : 'member'
  let requests: JoinRequest[] = query.has('requests') ? ['가람', '나래'].map((n, i) => ({ user_id: 'r' + i, email: `r${i}@example.test`, display_name: n, created_at: now() })) : []
  // 운영에 넣는 시작용 양식을 마이그레이션에서 그대로 읽는다. ?notemplates 는 양식이 없는 위키다.
  const json = [...starters.matchAll(/\$json\$(.*?)\$json\$/g)].map((m) => JSON.parse(m[1]))
  let templates: Template[] = query.has('notemplates') ? [] : ['사용 가이드', '정책서'].map((title, i) => ({ ...meta, id: 't' + (i + 1), parent_id: null, position: i + 1, title, icon: ['book', 'policy'][i], props: json[i * 2], content: json[i * 2 + 1] }))
  let design: Design = { ...PLAIN }
  const template = (id: string) => templates.find((t) => t.id === id) ?? (() => { throw new UserError('양식을 찾을 수 없어요. 다른 사람이 지웠을 수 있어요.') })()
  const designer = () => { write(); if (role !== 'owner' && role !== 'designer') throw new UserError('이 작업을 할 권한이 없습니다.') }
  const hidden = new Set<string>(query.has('hidden') ? [pages[0].id] : [])
  const ownerOnly = () => { if (role !== 'owner') throw new UserError('이 작업을 할 권한이 없습니다.') }
  const find = (id: string) => pages.find((p) => p.id === id) ?? (() => { throw new UserError('페이지를 찾을 수 없습니다.') })()
  const write = () => {
    if (failing) throw new Error('offline')
    if (role === 'viewer') throw new UserError('이 작업을 할 권한이 없습니다.')
  }
  const demo = {
    hidden,
    stand: (s: typeof standing) => (standing = s),
    get members() { return members },
    mark: DEMO_MARK,
    pages,
    get templates() { return templates },
    get design() { return design },
    setDesign: (d: Partial<Design>) => (design = { ...design, ...d }),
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
    memberOnly: async () => [...hidden],
    async setMemberOnly(id, on) { await wait(); ownerOnly(); if (on) hidden.add(id); else hidden.delete(id) },
    // 운영과 같은 처리 코드를 지나게 해서 응답에 다른 페이지 정보가 없는지 그대로 본다.
    async openPublic(id) {
      const res = await handle(new Request('https://x.test', { method: 'POST', body: JSON.stringify({ page: id }) }), {
        getPage: async (i) => {
          const p = hidden.has(i) ? undefined : pages.find((x) => x.id === i)
          let up: Page | undefined = p
          while (up && !up.trashed_at) up = pages.find((x) => x.id === up!.parent_id)
          return { data: p && !up ? clone(p) : null, error: null }
        },
        getDesign: async () => clone(design),
        sign: async (paths) => Object.fromEntries(paths.map((x) => [x, blobs.get(x) ?? Object.entries(images).find(([k]) => k.endsWith('/' + x))?.[1] ?? ''])),
      })
      const body = await res.json()
      ;(demo as any).response = body
      if (!res.ok) throw new UserError('없는 문서이거나 멤버만 볼 수 있는 문서입니다. 멤버라면 로그인해 주세요.')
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
    templates: async () => { if (role === 'viewer') return []; return clone(templates) },
    async getTemplate(id) { await wait(); return clone(template(id)) },
    async createTemplate(p) {
      await wait(); designer()
      const t: Template = { ...meta, ...p, parent_id: null, title: '', icon: 'file', props: [], content: { type: 'doc', content: [{ type: 'paragraph' }] }, updated_by_name: '나', updated_at: now() }
      templates.push(t)
      return clone(t)
    },
    async saveTemplate(id, draft, base) {
      await wait(); designer()
      const t = template(id)
      if (t.version !== base) return { ok: false, remote: clone(t) }
      Object.assign(t, clone(draft), { version: base + 1, updated_by_name: '나', updated_at: now() })
      return { ok: true, page: clone(t) }
    },
    async removeTemplate(id) { await wait(); designer(); templates = templates.filter((t) => t.id !== id) },
    design: async () => clone(design),
    async saveDesign(d) { await wait(); designer(); design = clone(d) },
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
