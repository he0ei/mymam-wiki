import { UserError, type Draft, type Page, type PageMeta, type Store } from './store/types'

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

/**
 * 페이지 하나의 자동 저장. 화면을 떠나도 저장이 끝날 때까지 살아 있다.
 * 서버 버전이 내가 읽은 버전과 다르면 덮어쓰지 않고 conflict 로 멈춘다.
 */
export class Saver {
  draft: Draft
  base: number
  state: SaveState = 'saved'
  message = ''
  remote: Page | null = null
  updated: { at: string; by: string | null }
  /** 서버 내용을 새로 받아들일 때마다 늘어난다. 편집기는 이 값을 보고 내용을 갈아 끼운다. */
  epoch = 0
  private rev = 0
  private timer?: ReturnType<typeof setTimeout>
  private running: Promise<void> | null = null
  private subs = new Set<() => void>()

  constructor(
    private store: Pick<Store, 'savePage'>,
    readonly id: string,
    page: Page,
    private onSaved: (p: PageMeta) => void = () => {},
    private delay = 800,
  ) {
    this.draft = pick(page)
    this.base = page.version
    this.updated = { at: page.updated_at, by: page.updated_by_name }
  }

  subscribe = (cb: () => void) => (this.subs.add(cb), () => void this.subs.delete(cb))
  snapshot = () => `${this.state}:${this.rev}:${this.epoch}:${this.base}`
  private emit() { this.subs.forEach((f) => f()) }
  private set(s: SaveState, message = '') { this.state = s; this.message = message; this.emit() }

  get pending() { return this.state !== 'saved' }

  edit(patch: Partial<Draft>) {
    this.draft = { ...this.draft, ...patch }
    this.rev++
    if (this.state === 'conflict') return this.emit()
    if (this.state !== 'saving') this.state = 'dirty'
    this.emit()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.delay)
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.running) return this.running
    if (this.state === 'saved' || this.state === 'conflict') return Promise.resolve()
    this.running = this.run().finally(() => { this.running = null })
    return this.running
  }

  private async run() {
    for (;;) {
      const rev = this.rev
      this.set('saving')
      try {
        const r = await this.store.savePage(this.id, this.draft, this.base)
        if (!r.ok) {
          this.remote = r.remote
          return this.set('conflict')
        }
        this.accept(r.page)
      } catch (e) {
        // 연결 문제면 다시 시도한다. 쓰던 내용은 그대로 남아 있다.
        if (!(e instanceof UserError)) this.timer = setTimeout(() => void this.flush(), 5000)
        return this.set('error', e instanceof UserError ? e.message : '저장하지 못했습니다. 연결되면 다시 저장합니다.')
      }
      if (rev === this.rev) return this.set('saved')
    }
  }
  private accept(p: PageMeta) {
    this.base = p.version
    this.updated = { at: p.updated_at, by: p.updated_by_name }
    this.onSaved(p)
  }

  /** 서버의 최신 내용으로 바꾼다. 저장하지 않은 내 수정은 버린다. */
  adopt(page: Page) {
    clearTimeout(this.timer)
    this.draft = pick(page)
    this.accept(page)
    this.remote = null
    this.epoch++
    this.set('saved')
  }
  /** 충돌 때 내 내용을 최신 버전 위에 새 버전으로 저장한다. 상대 내용은 버전 기록에 남는다. */
  keepMine() {
    if (!this.remote) return Promise.resolve()
    this.base = this.remote.version
    this.remote = null
    this.state = 'dirty'
    return this.flush()
  }
}

const pick = (p: Page): Draft => ({ title: p.title, icon: p.icon, props: p.props, content: p.content })
