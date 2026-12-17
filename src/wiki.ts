// 화면 전체가 함께 쓰는 상태. 편집기 안의 블록(페이지 링크, 이미지)도 여기서 읽는다.
import { useSyncExternalStore } from 'react'
import { Saver } from './saver'
import { UserError, type JoinRequest, type Member, type PageMeta, type Store } from './store/types'

type State = { pages: PageMeta[]; hidden: string[]; requests: JoinRequest[]; me: Member | null; toast: { id: number; text: string } | null }
let state: State = { pages: [], hidden: [], requests: [], me: null, toast: null }
const subs = new Set<() => void>()
let store!: Store
export const savers = new Map<string, Saver>()

export const wiki = {
  /** 로그인 없이 문서를 볼 때만 채워진다. 이미지를 로그인 없이 받은 짧은 주소로 보여 준다. */
  shared: null as null | { image: (path: string) => Promise<string> },
  get store() { return store },
  set store(s: Store) { store = s },
  get state() { return state },
  set(patch: Partial<State>) {
    state = { ...state, ...patch }
    subs.forEach((f) => f())
  },
  get canEdit() { return state.me?.role === 'owner' || state.me?.role === 'editor' },
  patchPage(id: string, p: Partial<PageMeta>) {
    wiki.set({ pages: state.pages.map((x) => (x.id === id ? { ...x, ...p } : x)) })
  },
  async refresh() {
    const [pages, hidden, requests] = await Promise.all([store.listPages(), store.memberOnly(), state.me?.role === 'owner' ? store.requests() : []])
    // 아직 저장 중인 제목·아이콘은 내 화면 것을 유지한다.
    wiki.set({ hidden, requests, pages: pages.map((p) => { const s = savers.get(p.id); return s?.pending ? { ...p, title: s.draft.title, icon: s.draft.icon } : p }) })
  },
  /** 로그아웃하거나 권한을 잃으면 받아 둔 내용을 모두 비운다 */
  clear() {
    savers.clear()
    wiki.set({ me: null, pages: [], hidden: [], requests: [] })
  },
  toast(text: string) {
    const id = Date.now() + Math.random()
    wiki.set({ toast: { id, text } })
    setTimeout(() => state.toast?.id === id && wiki.set({ toast: null }), 5000)
  },
  /** 실패를 화면에 알린다. 성공하면 true */
  async run(job: () => Promise<unknown>, fallback = '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.') {
    try {
      await job()
      return true
    } catch (e) {
      wiki.toast(e instanceof UserError ? e.message : fallback)
      return false
    }
  },
}
export function useWiki<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((cb) => (subs.add(cb), () => void subs.delete(cb)), () => pick(state))
}

// 주소는 #/p/<id> 꼴이다. GitHub Pages 하위 경로에서도 새로고침이 그대로 된다.
export const pageHref = (id: string) => `#/p/${id}`
export const go = (id: string) => void (location.hash = `/p/${id}`)
export const useHash = () => useSyncExternalStore((cb) => (addEventListener('hashchange', cb), () => removeEventListener('hashchange', cb)), () => location.hash)

export const titleOf = (p?: { title: string } | null) => p?.title || '제목 없음'
export const when = (iso: string) => {
  const d = new Date(iso)
  const n = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}.${n(d.getMonth() + 1)}.${n(d.getDate())} ${n(d.getHours())}:${n(d.getMinutes())}`
}
