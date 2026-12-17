import type { JSONContent } from '@tiptap/core'

export type Role = 'owner' | 'designer' | 'editor' | 'viewer'
/** 소유자가 가입을 승인하며 줄 수 있는 역할 */
export type JoinRole = Exclude<Role, 'owner'>
export const ROLE_NAME: Record<Role, string> = { owner: '소유자', designer: '편집 + 템플릿', editor: '편집', viewer: '보기만' }

export type Tone = 'gray' | 'plain' | 'green' | 'red' | 'yellow' | 'purple'
export type Prop =
  | { key: string; type: 'text'; value: string }
  | { key: string; type: 'date'; value: string }
  | { key: string; type: 'tags'; value: { text: string; tone: Tone }[] }

export type PageMeta = {
  id: string
  parent_id: string | null
  position: number
  title: string
  icon: string
  version: number
  trashed_at: string | null
  updated_at: string
  updated_by_name: string | null
}
export type Draft = { title: string; icon: string; props: Prop[]; content: JSONContent }
export type Page = PageMeta & Draft
/** 새 문서 양식. 문서와 같은 편집 화면과 저장 방식을 쓰려고 모양을 맞춘다(상위 페이지와 휴지통은 늘 비어 있다). */
export type TemplateMeta = PageMeta
export type Template = Page
/** 화면 디자인. null 은 기본값이다. */
export type Design = { accent: string | null; ink: string | null; font_size: number | null; width: number | null; name: string | null; logo: string | null }
export type Version = {
  id: number
  version: number
  title: string
  restored_from: number | null
  saved_by_name: string | null
  saved_at: string
}
export type Member = { user_id: string; email: string; display_name: string; role: Role; created_at: string }
export type Invite = {
  id: string
  kind: 'invite' | 'reset'
  role: Role | null
  target_user: string | null
  label: string | null
  created_at: string
  expires_at: string
  used_at: string | null
  revoked_at: string | null
}
export type Hit = { id: string; title: string; icon: string; snippet: string }
export type SaveResult = { ok: true; page: PageMeta } | { ok: false; remote: Page }
export type JoinRequest = { user_id: string; email: string; display_name: string; created_at: string }
/** 로그인 없이 받은 문서 */
/** design.logo 는 저장 경로가 아니라 바로 열 수 있는 주소다 */
export type PublicPage = Draft & { images: Record<string, string>; design?: Design | null }
export type InviteInfo = { kind: 'invite' | 'reset'; role: Role | null; email: string | null; expires_at: string }

/** 화면에 그대로 보여 줄 수 있는 오류 */
export class UserError extends Error {}

export interface Store {
  signedIn(): Promise<boolean>
  onSignedOut(cb: () => void): void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  me(): Promise<Member | null>

  /** 승인을 기다리는 중이면 true */
  waiting(): Promise<boolean>
  signUp(p: { email: string; name: string; password: string }): Promise<void>

  listPages(): Promise<PageMeta[]>
  getPage(id: string): Promise<Page>
  createPage(p: { id: string; parent_id: string | null; position: number; draft?: Draft }): Promise<PageMeta>
  /** base 버전이 서버의 현재 버전과 다르면 저장하지 않고 서버 내용을 돌려준다 */
  savePage(id: string, draft: Draft, base: number, restoredFrom?: number): Promise<SaveResult>
  movePage(id: string, parent_id: string | null, position: number): Promise<void>
  trashPage(id: string, trashed: boolean): Promise<void>
  search(q: string): Promise<Hit[]>
  versions(pageId: string): Promise<Version[]>
  getVersion(id: number): Promise<Draft>

  /** 멤버만 볼 수 있게 한 페이지 ID. 나머지는 주소를 아는 사람이면 볼 수 있다. */
  memberOnly(): Promise<string[]>
  setMemberOnly(pageId: string, on: boolean): Promise<void>
  openPublic(pageId: string): Promise<PublicPage>

  /** 편집 권한이 있는 사람만 읽는다 */
  templates(): Promise<TemplateMeta[]>
  getTemplate(id: string): Promise<Template>
  createTemplate(p: { id: string; position: number }): Promise<TemplateMeta>
  saveTemplate(id: string, draft: Draft, base: number): Promise<SaveResult>
  removeTemplate(id: string): Promise<void>
  design(): Promise<Design>
  saveDesign(d: Design): Promise<void>

  uploadImage(file: File): Promise<string>
  imageUrl(path: string): Promise<string>

  members(): Promise<Member[]>
  setRole(userId: string, role: Role): Promise<void>
  removeMember(userId: string): Promise<void>
  requests(): Promise<JoinRequest[]>
  approve(userId: string, role: JoinRole): Promise<void>
  reject(userId: string): Promise<void>
  invites(): Promise<Invite[]>
  /** 만든 링크의 토큰 원문. 다시 볼 수 없다. */
  createInvite(p: { role: Role; label: string } | { reset: string }): Promise<string>
  revokeInvite(id: string): Promise<void>
  peekInvite(token: string): Promise<InviteInfo>
  acceptInvite(p: { token: string; email?: string; name?: string; password: string }): Promise<void>
}

export const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }
export function checkImage(file: File) {
  if (!IMAGE_TYPES[file.type]) throw new UserError('PNG, JPG, GIF, WebP 이미지만 올릴 수 있습니다.')
  if (file.size > 10 * 1024 * 1024) throw new UserError('이미지는 한 장에 10MB까지 올릴 수 있습니다.')
}
