// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from '../src/editor/extensions'
import { handle, type Deps } from '../supabase/functions/share/handler'

const T = 'k'.repeat(43), ID = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222'
const IMG = '33333333-3333-4333-8333-333333333333.png'
const link = (text: string, href: string) => ({ type: 'text', text, marks: [{ type: 'bold' }, { type: 'link', attrs: { href } }] })
const page = {
  page_id: ID, title: '문서', icon: 'file', props: [{ key: 'k', type: 'text', value: `https://he0ei.github.io/mymam-wiki/#/p/${OTHER}` }],
  updated_by_name: '이름', content: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'pageMention', attrs: { page: OTHER } }, link('안쪽', `https://x/#/p/${OTHER}`), link(`x #/p/${OTHER}`, 'https://a.test/'), link('밖', 'https://a.test/')] },
    { type: 'details', content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [{ type: 'pageCard', attrs: { page: OTHER }, content: [{ type: 'text', text: '다른 문서 소개' }] }] }] },
    { type: 'wikiImage', attrs: { path: IMG, alt: '', width: null } }, { type: 'wikiImage', attrs: { path: '../secret', alt: '', width: null } },
  ] },
}
const signed: string[][] = []
const deps = (over: Partial<Deps> = {}): Deps => ({
  getPage: async (t) => ({ data: t === T ? (page as any) : null, error: null }),
  sign: async (p, sec) => { signed.push(p); expect(sec).toBeLessThanOrEqual(300); return Object.fromEntries(p.map((x) => [x, 'signed'])) },
  isMember: async (j) => j === 'eyJmember', ...over,
})
const call = (token: unknown, auth = '', d = deps()) => handle(new Request('https://x', { method: 'POST', body: JSON.stringify({ token }), headers: auth ? { authorization: auth } : {} }), d)

describe('공유 문서', () => {
  it('다른 페이지의 ID·설명과 수정자를 내보내지 않는다', async () => {
    const text = await (await call(T)).text()
    for (const s of [OTHER, ID, '다른 문서 소개', '이름', 'page_id']) expect(text).not.toContain(s)
    const b = JSON.parse(text)
    expect(Object.keys(b).sort()).toEqual(['content', 'icon', 'images', 'props', 'title'])
    expect(text).toContain('https://a.test/')
    getSchema(baseExtensions()).nodeFromJSON(b.content).check()
  })
  it('문서가 쓰는 올바른 이미지만 서명한다', () => expect(signed[0]).toEqual([IMG]))
  it('멤버에게만 원래 페이지를 알려 준다', async () => {
    expect((await (await call(T, 'Bearer eyJmember')).json()).page_id).toBe(ID)
    expect((await (await call(T, 'Bearer eyJother')).json()).page_id).toBeUndefined()
    expect((await (await call(T, 'Bearer sb_publishable_x')).json()).page_id).toBeUndefined()
  })
  it('틀린 토큰과 페이지 ID 는 같은 응답으로 거절한다', async () => {
    for (const t of ['z'.repeat(43), ID, '', null, { a: 1 }]) {
      const r = await call(t)
      expect([r.status, await r.json()]).toEqual([404, { error: 'SHARE_INVALID' }])
    }
  })
})
