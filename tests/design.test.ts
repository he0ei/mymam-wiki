// @vitest-environment happy-dom
import { getSchema } from '@tiptap/core'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BASE, contrast, cssVars, PLAIN, warnings } from '../src/design'
import { baseExtensions } from '../src/editor/extensions'
import { ICONS } from '../src/ui/icons'
import { ROLE_NAME } from '../src/store/types'

const sql = readFileSync('supabase/migrations/0006_templates_and_design.sql', 'utf8')
const css = readFileSync('src/styles.css', 'utf8')

describe('화면 디자인', () => {
  it('기본값은 아무 변수도 바꾸지 않고, 화면에 보이는 기본값은 스타일 시트와 같다', () => {
    expect(cssVars(PLAIN)).toEqual({})
    expect(cssVars(null)).toEqual({})
    expect(css).toContain(`--p:${BASE.accent};`)
    expect(css).toContain(`--ink:${BASE.ink};`)
    expect(css).toContain(`--w:${BASE.width}px;`)
    expect(css).toContain('--k:1;')
  })
  it('형식이 틀린 값은 화면에 쓰지 않는다', () => {
    expect(cssVars({ ...PLAIN, accent: 'red;background:url(https://x.test)', ink: '#12345', font_size: 99, width: 10 })).toEqual({})
    expect(cssVars({ ...PLAIN, accent: '#112233', font_size: 20, width: 1000 })).toMatchObject({ '--p': '#112233', '--k': '1.25', '--w': '1000px' })
  })
  it('읽기 어려운 색만 경고한다', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(warnings(PLAIN)).toEqual([])
    expect(warnings({ accent: '#f2c94c', ink: null })).toHaveLength(1)
    expect(warnings({ accent: '#cccccc', ink: '#bbbbbb' })).toHaveLength(2)
  })
})

describe('양식과 권한 마이그레이션', () => {
  it('시작용 양식이 편집기 스키마에 맞다', () => {
    const json = [...sql.matchAll(/\$json\$(.*?)\$json\$/g)].map((m) => JSON.parse(m[1]))
    expect(json).toHaveLength(4)
    const schema = getSchema(baseExtensions())
    for (const doc of [json[1], json[3]]) schema.nodeFromJSON(doc).check()
    for (const props of [json[0], json[2]]) for (const p of props) expect(['text', 'tags', 'date']).toContain(p.type)
    expect(ICONS.book && ICONS.policy).toBeTruthy()
  })
  it('편집자가 하던 일에는 새 역할이 모두 들어가고, 편집자는 양식과 디자인을 고치지 못한다', () => {
    const old = readFileSync('supabase/migrations/0001_wiki.sql', 'utf8')
    const names = [...old.matchAll(/create policy "([^"]+)"[^;]*'editor'[^;]*;/g)].map((m) => m[1])
    expect(names).toHaveLength(3)
    for (const n of names) expect(sql).toMatch(new RegExp(`alter policy "${n}"[^;]*'owner', 'designer', 'editor'`))
    const writes = [...sql.matchAll(/create policy "[^"]+" on public\.(?:page_templates|wiki_design) for (?:insert|update|delete)[^;]*;/g)].map((m) => m[0])
    expect(writes).toHaveLength(4)
    for (const w of writes) { expect(w).toContain("('owner', 'designer')"); expect(w).not.toContain('editor') }
    expect(sql).not.toMatch(/\bto (anon|public)\b/)
    expect(ROLE_NAME.designer).toBe('편집 + 템플릿')
  })
})
