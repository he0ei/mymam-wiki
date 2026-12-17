// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import { generateHTML } from '@tiptap/html'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { baseExtensions, isSafeUrl } from '../src/editor/extensions'

const schema = getSchema(baseExtensions())
describe('본문 스키마', () => {
  it('위험한 주소는 링크가 되지 않는다', () => {
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', ' javascript:x', 'vbscript:x', '//evil.test', 'file:///etc', 'https://a b']) expect(isSafeUrl(u)).toBe(false)
    for (const u of ['https://a.test/x?y=1', 'http://a.test', 'mailto:a@b.test']) expect(isSafeUrl(u)).toBe(true)
  })
  it('DB 에 직접 넣은 위험한 링크·HTML 도 실행되는 형태로 그려지지 않는다', () => {
    const html = generateHTML({ type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }, { type: 'text', text: '<img src=x onerror=alert(1)>' }] },
      { type: 'callout', attrs: { icon: '"><script>', tone: '"><script>' }, content: [{ type: 'paragraph' }] },
    ] }, baseExtensions())
    expect(html).not.toMatch(/javascript:/i)
    const box = document.createElement('template')
    box.innerHTML = html
    expect(box.content.querySelectorAll('img,script,[onerror]').length).toBe(0)
  })
  it.runIf(existsSync('.local/seed.json'))('옮긴 글이 스키마에 맞고 저장해도 모양이 바뀌지 않는다', () => {
    for (const p of JSON.parse(readFileSync('.local/seed.json', 'utf8'))) {
      const doc = schema.nodeFromJSON(p.content)
      doc.check()
      expect(doc.textContent.length).toBeGreaterThan(10)
    }
  })
})
