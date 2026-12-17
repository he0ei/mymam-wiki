// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from '../src/editor/extensions'
import { handle, type Deps } from '../supabase/functions/share/handler'

const ID = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222'
const IMG = '33333333-3333-4333-8333-333333333333.png'
const link = (text: string, href: string) => ({ type: 'text', text, marks: [{ type: 'bold' }, { type: 'link', attrs: { href } }] })
const page = {
  id: ID, parent_id: OTHER, title: '문서', icon: 'file', props: [{ key: 'k', type: 'text', value: `https://he0ei.github.io/mymam-wiki/#/p/${OTHER}` }],
  updated_by_name: '이름', content: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'pageMention', attrs: { page: OTHER } }, link('안쪽', `https://x/#/p/${OTHER}`), link(`x #/p/${OTHER}`, 'https://a.test/'), link('밖', 'https://a.test/')] },
    { type: 'details', content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [{ type: 'pageCard', attrs: { page: OTHER }, content: [{ type: 'text', text: '다른 문서 소개' }] }] }] },
    { type: 'wikiImage', attrs: { path: IMG, alt: '', width: null } }, { type: 'wikiImage', attrs: { path: '../secret', alt: '', width: null } },
  ] },
}
const LOGO = '44444444-4444-4444-8444-444444444444.png'
const design = { id: true, accent: '#112233', ink: 'red', font_size: 18, width: null, name: '위키', logo: null as string | null, updated_by_name: '이름', secret: 'x' }
const signed: string[][] = []
const deps = (over: Partial<Deps> = {}): Deps => ({
  getPage: async (t) => ({ data: t === ID ? (page as any) : null, error: null }),
  getDesign: async () => design,
  sign: async (p, sec) => { signed.push(p); expect(sec).toBeLessThanOrEqual(300); return Object.fromEntries(p.map((x) => [x, 'signed'])) },
  ...over,
})
const call = (page: unknown, d = deps()) => handle(new Request('https://x', { method: 'POST', body: JSON.stringify({ page }) }), d)

describe('로그인 없이 보는 문서', () => {
  it('다른 페이지의 ID·설명과 수정자를 내보내지 않는다', async () => {
    const text = await (await call(ID)).text()
    for (const s of [OTHER, ID, '다른 문서 소개', '이름', 'page_id']) expect(text).not.toContain(s)
    const b = JSON.parse(text)
    expect(Object.keys(b).sort()).toEqual(['content', 'design', 'icon', 'images', 'props', 'title'])
    expect(text).toContain('https://a.test/')
    getSchema(baseExtensions()).nodeFromJSON(b.content).check()
  })
  it('문서가 쓰는 올바른 이미지만 서명한다', () => expect(signed[0]).toEqual([IMG]))
  it('디자인은 정해진 항목만 내보내고 형식이 틀린 값은 버린다', async () => {
    expect((await (await call(ID)).json()).design).toEqual({ accent: '#112233', ink: null, font_size: 18, width: null, name: '위키', logo: null })
  })
  it('로고는 경로 대신 짧은 주소로 주고 문서 이미지와 섞지 않는다', async () => {
    const b = await (await call(ID, deps({ getDesign: async () => ({ ...design, logo: LOGO }) }))).json()
    expect(b.design.logo).toBe('signed')
    expect(Object.keys(b.images)).toEqual([IMG])
    expect(JSON.stringify(b)).not.toContain(LOGO)
  })
  it('디자인을 못 읽어도 문서는 열린다', async () => {
    const r = await call(ID, deps({ getDesign: async () => { throw new Error('db') } }))
    expect([r.status, (await r.json()).design.accent]).toEqual([200, null])
  })
  it('없는 문서와 틀린 ID 는 같은 응답으로 거절하고 목록은 주지 않는다', async () => {
    for (const t of [OTHER, OTHER.slice(1), '*', '', null, [ID], { a: 1 }]) {
      const r = await call(t)
      expect([r.status, await r.json()]).toEqual([404, { error: 'NOT_VISIBLE' }])
    }
  })
})
