import { createClient, type PostgrestError } from '@supabase/supabase-js'
import { checkImage, IMAGE_TYPES, UserError, type Design, type Hit, type Invite, type JoinRequest, type Member, type Page, type PageMeta, type PublicPage, type Store, type Version } from './types'

// 공개용(publishable) 키다. 이 키만으로는 아무것도 읽을 수 없고, 권한은 DB 의 RLS 가 정한다.
const URL = 'https://zbcjubxocqtkykiozfgs.supabase.co'
const KEY = 'sb_publishable_emxLbLu0HFL8KFzexQ-vrQ_70uRcZmC'

const META = 'id,parent_id,position,title,icon,version,trashed_at,updated_at,updated_by_name'
const FULL = META + ',props,content'
const T_META = 'id,position,title,icon,version,updated_at,updated_by_name'
const asPage = <T extends object>(t: T) => ({ ...t, parent_id: null, trashed_at: null })
const DESIGN = 'accent,ink,font_size,width,name,logo'

const ERRORS: Record<string, string> = {
  INVITE_INVALID: '이미 사용했거나 만료·취소된 링크입니다. 소유자에게 새 링크를 요청해 주세요.',
  INVITE_BUSY: '이 링크를 처리하고 있습니다. 잠시 후 다시 시도해 주세요.',
  WEAK_PASSWORD: '비밀번호를 10자 이상으로 더 어렵게 정해 주세요.',
  BAD_EMAIL: '이메일 주소를 확인해 주세요.',
  BAD_NAME: '이름을 1~40자로 입력해 주세요.',
  ALREADY_MEMBER: '이미 이 위키의 멤버인 이메일입니다. 로그인해 주세요.',
  SIGNUP_LIMITED: '지금은 가입 신청을 더 받을 수 없습니다. 한 시간쯤 뒤에 다시 시도하거나 위키 소유자에게 문의해 주세요.',
  NOT_VISIBLE: '없는 문서이거나 멤버만 볼 수 있는 문서입니다. 멤버라면 로그인해 주세요.',
}

function unwrap<T>(r: { data: T | null; error: PostgrestError | null }): T {
  if (r.error) {
    if (r.error.message === 'LAST_OWNER') throw new UserError('마지막 소유자는 내보내거나 역할을 바꿀 수 없습니다.')
    if (r.error.message === 'PAGE_CYCLE') throw new UserError('하위 페이지 아래로는 옮길 수 없습니다.')
    if (r.error.code === '42501') throw new UserError('이 작업을 할 권한이 없습니다.')
    if (r.error.code === '23514') throw new UserError('내용이 너무 길어 저장할 수 없습니다. 페이지를 나눠 주세요.')
    throw new Error(r.error.message)
  }
  return r.data as T
}
/** 권한이 없으면 RLS 때문에 오류 없이 0건이 바뀐다. 그 경우를 성공으로 오인하지 않는다. */
function changed(rows: unknown[]) {
  if (!rows.length) throw new UserError('이 작업을 할 권한이 없거나 대상이 없습니다.')
}

export function randomToken() {
  const b = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}
export async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function createSupabaseStore(): Store {
  const db = createClient(URL, KEY, { auth: { detectSessionInUrl: false, storageKey: 'mymam-wiki-auth' } })
  const urls = new Map<string, { url: Promise<string>; until: number }>()

  async function call(name: 'invite' | 'signup' | 'share', body: object) {
    let res: Response
    try {
      res = await fetch(URL + '/functions/v1/' + name, {
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: KEY },
        body: JSON.stringify(body),
      })
    } catch {
      throw new UserError('서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.')
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new UserError(ERRORS[data.error] ?? '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    return data
  }

  return {
    async signedIn() {
      return !!(await db.auth.getSession()).data.session
    },
    onSignedOut(cb) {
      db.auth.onAuthStateChange((e) => e === 'SIGNED_OUT' && cb())
    },
    async signIn(email, password) {
      const { error } = await db.auth.signInWithPassword({ email: email.trim(), password })
      if (!error) return
      if (error.status === 400) throw new UserError('이메일 또는 비밀번호가 맞지 않습니다. 비밀번호를 잊었다면 위키 소유자에게 비밀번호 재설정 링크를 요청해 주세요.')
      if (error.status === 429) throw new UserError('로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.')
      throw new UserError('로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    },
    async signOut() {
      urls.clear()
      await db.auth.signOut({ scope: 'local' })
    },
    async me() {
      const id = (await db.auth.getSession()).data.session?.user.id
      if (!id) return null
      return unwrap(await db.from('members').select('user_id,email,display_name,role,created_at').eq('user_id', id).maybeSingle<Member>())
    },

    async waiting() {
      const id = (await db.auth.getSession()).data.session?.user.id
      return !!id && !!unwrap(await db.from('join_requests').select('user_id').eq('user_id', id).maybeSingle())
    },
    signUp: async (p) => void (await call('signup', p)),

    async listPages() {
      return unwrap(await db.from('pages').select(META).order('position').returns<PageMeta[]>())
    },
    async getPage(id) {
      const p = unwrap(await db.from('pages').select(FULL).eq('id', id).maybeSingle<Page>())
      if (!p) throw new UserError('페이지를 찾을 수 없습니다.')
      return p
    },
    async createPage({ id, parent_id, position, draft }) {
      return unwrap(await db.from('pages').insert({ id, parent_id, position, ...draft }).select(META).single<PageMeta>())
    },
    async savePage(id, draft, base, restoredFrom) {
      const rows = unwrap(
        await db.from('pages').update({ ...draft, restored_from: restoredFrom ?? null }).eq('id', id).eq('version', base).select(META).returns<PageMeta[]>(),
      )
      if (rows.length) return { ok: true, page: rows[0] }
      const remote = await this.getPage(id)
      if (remote.version === base) throw new UserError('이 페이지를 고칠 권한이 없습니다.')
      return { ok: false, remote }
    },
    async movePage(id, parent_id, position) {
      changed(unwrap(await db.from('pages').update({ parent_id, position }).eq('id', id).select('id')))
    },
    async trashPage(id, trashed) {
      changed(unwrap(await db.from('pages').update({ trashed_at: trashed ? new Date().toISOString() : null }).eq('id', id).select('id')))
    },
    async search(q) {
      return unwrap(await db.rpc('search_pages', { q })) as Hit[]
    },
    async versions(pageId) {
      return unwrap(
        await db.from('page_versions').select('id,version,title,restored_from,saved_by_name,saved_at').eq('page_id', pageId)
          .order('version', { ascending: false }).limit(200).returns<Version[]>(),
      )
    },
    async getVersion(id) {
      return unwrap(await db.from('page_versions').select('title,icon,props,content').eq('id', id).single())
    },

    async memberOnly() {
      return unwrap(await db.from('member_only_pages').select('page_id').returns<{ page_id: string }[]>()).map((r) => r.page_id)
    },
    async setMemberOnly(pageId, on) {
      if (!on) return changed(unwrap(await db.from('member_only_pages').delete().eq('page_id', pageId).select('page_id')))
      const r = await db.from('member_only_pages').insert({ page_id: pageId })
      if (r.error?.code !== '23505') unwrap(r) // 다른 창에서 이미 바꿨으면 그대로 둔다
    },
    openPublic: (pageId) => call('share', { page: pageId }) as Promise<PublicPage>,

    async templates() {
      return unwrap(await db.from('page_templates').select(T_META).order('position').order('created_at').returns<PageMeta[]>()).map(asPage)
    },
    async getTemplate(id) {
      const t = unwrap(await db.from('page_templates').select(T_META + ',props,content').eq('id', id).maybeSingle<Page>())
      if (!t) throw new UserError('양식을 찾을 수 없어요. 다른 사람이 지웠을 수 있어요.')
      return asPage(t)
    },
    async createTemplate(p) {
      return asPage(unwrap(await db.from('page_templates').insert(p).select(T_META).single<PageMeta>()))
    },
    async saveTemplate(id, draft, base) {
      const rows = unwrap(await db.from('page_templates').update({ ...draft }).eq('id', id).eq('version', base).select(T_META).returns<PageMeta[]>())
      if (rows.length) return { ok: true, page: asPage(rows[0]) }
      const remote = await this.getTemplate(id)
      if (remote.version === base) throw new UserError('양식을 고칠 권한이 없어요.')
      return { ok: false, remote }
    },
    async removeTemplate(id) {
      changed(unwrap(await db.from('page_templates').delete().eq('id', id).select('id')))
    },
    async design() {
      return unwrap(await db.from('wiki_design').select(DESIGN).single<Design>())
    },
    async saveDesign({ accent, ink, font_size, width, name, logo }) {
      const r = await db.from('wiki_design').update({ accent, ink, font_size, width, name, logo }).eq('id', true).select('id')
      if (r.error?.code === '23514') throw new UserError('쓸 수 없는 값이 있어요. 이름은 30자까지이고 < > 는 쓸 수 없어요.')
      changed(unwrap(r))
    },

    async uploadImage(file) {
      checkImage(file)
      const path = `${crypto.randomUUID()}.${IMAGE_TYPES[file.type]}`
      const { error } = await db.storage.from('wiki-images').upload(path, file, { contentType: file.type, cacheControl: '3600' })
      if (error) throw new UserError('이미지를 올리지 못했습니다. 권한과 연결을 확인해 주세요.')
      return path
    },
    imageUrl(path) {
      const hit = urls.get(path)
      if (hit && hit.until > Date.now()) return hit.url
      const url = db.storage.from('wiki-images').createSignedUrl(path, 3600).then(({ data, error }) => {
        if (error || !data) {
          urls.delete(path)
          throw new UserError('이미지를 불러오지 못했습니다.')
        }
        return data.signedUrl
      })
      urls.set(path, { url, until: Date.now() + 50 * 60_000 })
      return url
    },

    async members() {
      return unwrap(await db.from('members').select('user_id,email,display_name,role,created_at').order('created_at').returns<Member[]>())
    },
    async setRole(userId, role) {
      changed(unwrap(await db.from('members').update({ role }).eq('user_id', userId).select('user_id')))
    },
    async removeMember(userId) {
      changed(unwrap(await db.from('members').delete().eq('user_id', userId).select('user_id')))
    },
    async requests() {
      return unwrap(await db.from('join_requests').select('user_id,email,display_name,created_at').order('created_at').returns<JoinRequest[]>())
    },
    async approve(userId, role) {
      changed(unwrap(await db.from('join_requests').update({ approved_role: role }).eq('user_id', userId).select('user_id')))
    },
    async reject(userId) {
      changed(unwrap(await db.from('join_requests').delete().eq('user_id', userId).select('user_id')))
    },
    async invites() {
      return unwrap(
        await db.from('invites').select('id,kind,role,target_user,label,created_at,expires_at,used_at,revoked_at')
          .is('used_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false }).returns<Invite[]>(),
      )
    },
    async createInvite(p) {
      const token = randomToken()
      const token_hash = await sha256(token)
      const row: Record<string, unknown> = 'reset' in p ? { token_hash, kind: 'reset', target_user: p.reset } : { token_hash, kind: 'invite', role: p.role, label: p.label || null }
      unwrap(await db.from('invites').insert(row))
      return token
    },
    async revokeInvite(id) {
      changed(unwrap(await db.from('invites').update({ revoked_at: new Date().toISOString() }).eq('id', id).select('id')))
    },
    peekInvite: (token) => call('invite', { action: 'peek', token }),
    acceptInvite: async (p) => void (await call('invite', { action: 'accept', ...p })),
  }
}
