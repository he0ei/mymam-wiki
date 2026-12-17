import { expect, it, vi } from 'vitest'
import { Saver } from '../src/saver'
import { buildTree, flatten, isInside, positionAt } from '../src/store/tree'
import type { Page } from '../src/store/types'

const page = (o: Partial<Page> = {}): Page => ({ id: 'a', parent_id: null, position: 1, title: 't', icon: 'file', version: 1, trashed_at: null, updated_at: '', updated_by_name: null, props: [], content: { type: 'doc' }, ...o })

it('저장 중에 더 쓴 내용도 이어서 저장한다', async () => {
  let v = 1
  const seen: string[] = []
  const s = new Saver({ savePage: async (_i, d, b) => { expect(b).toBe(v); seen.push(d.title); await Promise.resolve(); return { ok: true, page: page({ version: ++v }) } } }, 'a', page())
  s.edit({ title: '1' })
  const f = s.flush()
  s.edit({ title: '2' })
  await f
  expect(seen).toEqual(['1', '2'])
  expect(s.state).toBe('saved')
})
it('충돌이면 덮어쓰지 않고 멈추고, 선택한 뒤에만 저장한다', async () => {
  const save = vi.fn().mockResolvedValueOnce({ ok: false, remote: page({ version: 5, title: '남' }) }).mockResolvedValue({ ok: true, page: page({ version: 6 }) })
  const s = new Saver({ savePage: save }, 'a', page())
  s.edit({ title: '나' })
  await s.flush()
  expect(s.state).toBe('conflict')
  s.edit({ title: '나2' })
  await s.flush()
  expect(save).toHaveBeenCalledTimes(1)
  await s.keepMine()
  expect(save.mock.calls[1].slice(1, 3)).toEqual([expect.objectContaining({ title: '나2' }), 5])
  expect(s.state).toBe('saved')
})
it('연결 오류는 내용을 유지한 채 다시 시도한다', async () => {
  vi.useFakeTimers()
  const save = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ ok: true, page: page({ version: 2 }) })
  const s = new Saver({ savePage: save }, 'a', page())
  s.edit({ title: '나' })
  await vi.advanceTimersByTimeAsync(900)
  expect(s.state).toBe('error')
  expect(s.draft.title).toBe('나')
  await vi.advanceTimersByTimeAsync(5100)
  expect(s.state).toBe('saved')
  vi.useRealTimers()
})
it('트리: 휴지통 하위는 숨기고, 순서와 포함 관계를 계산한다', () => {
  const ps = [page({ id: 'a', position: 2 }), page({ id: 'b', position: 1 }), page({ id: 'c', parent_id: 'a' }), page({ id: 'd', parent_id: 'b', trashed_at: 'x' }), page({ id: 'e', parent_id: 'd' })]
  expect(flatten(buildTree(ps)).map((n) => n.id)).toEqual(['b', 'a', 'c'])
  expect(isInside(ps, 'e', 'b')).toBe(true)
  expect(isInside(ps, 'a', 'c')).toBe(false)
  expect([positionAt([], 0), positionAt(ps.slice(0, 1), 0), positionAt(ps.slice(0, 1), 1)]).toEqual([1, 1, 3])
})
