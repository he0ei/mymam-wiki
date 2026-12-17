import type { JSONContent } from '@tiptap/core'

export type Role = 'owner' | 'editor' | 'viewer'
export const ROLE_NAME: Record<Role, string> = { owner: '소유자', editor: '편집', viewer: '보기만' }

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
/** 공유 링크로 받은 문서. page_id 는 멤버에게만 온다. */
export type SharedPage = Draft & { images: Record<string, string>; page_id?: string }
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

  /** 공유 중인 페이지 ID */
  shares(): Promise<string[]>
  /** 공유 토큰. 소유자만 읽을 수 있고, 꺼져 있으면 null */
  shareToken(pageId: string): Promise<string | null>
  setShare(pageId: string, on: boolean): Promise<void>
  renewShare(pageId: string): Promise<void>
  openShared(token: string): Promise<SharedPage>

  uploadImage(file: File): Promise<string>
  imageUrl(path: string): Promise<string>

  members(): Promise<Member[]>
  setRole(userId: string, role: Role): Promise<void>
  removeMember(userId: string): Promise<void>
  requests(): Promise<JoinRequest[]>
  approve(userId: string, role: 'editor' | 'viewer'): Promise<void>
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
