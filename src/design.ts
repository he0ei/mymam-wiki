// 화면 디자인. 비어 있는 값은 styles.css 에 적힌 기본 모습 그대로다.
import type { Design } from './store/types'

export const BASE = { accent: '#785186', ink: '#34283b', font_size: 16, width: 880, name: 'MYMAM Wiki' }
export const PLAIN: Design = { accent: null, ink: null, font_size: null, width: null, name: null, logo: null }
export const FONT = { min: 14, max: 20 }
export const WIDTH = { min: 640, max: 1200 }
export const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v)

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mix = (hex: string, other: number, keep: number) =>
  '#' + rgb(hex).map((c) => Math.round(c * keep + other * (1 - keep)).toString(16).padStart(2, '0')).join('')
/** 포인트 색에서 만드는 옅은 배경과 눌렀을 때 색 */
export const tint = (hex: string) => mix(hex, 255, 0.06)
export const shade = (hex: string) => mix(hex, 0, 0.84)

const light = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
/** 잘 읽히지 않는 색이면 이유를 돌려준다. 기준은 본문 글자 명암비 4.5:1 이다. */
export function warnings(d: Pick<Design, 'accent' | 'ink'>): string[] {
  const out: string[] = []
  const accent = d.accent ?? BASE.accent
  const ink = d.ink ?? BASE.ink
  if (Math.min(contrast(accent, '#ffffff'), contrast(accent, tint(accent))) < 4.5) out.push('포인트 색이 밝아서 링크와 버튼 글자가 잘 안 읽힐 수 있어요. 더 진한 색을 골라 주세요.')
  if (Math.min(contrast(ink, '#ffffff'), contrast(ink, tint(accent))) < 4.5) out.push('글자 색이 밝아서 본문이 잘 안 읽힐 수 있어요. 더 진한 색을 골라 주세요.')
  return out
}

/** 정해진 항목만 CSS 변수로 옮긴다. null 이면 모두 지워 기본 모습으로 돌린다. */
export function cssVars(d: Design | null): Record<string, string> {
  const v: Record<string, string> = {}
  if (isColor(d?.accent)) Object.assign(v, { '--p': d.accent, '--ph': shade(d.accent), '--ps': tint(d.accent) })
  if (isColor(d?.ink)) v['--ink'] = d.ink
  if (d?.font_size && d.font_size >= FONT.min && d.font_size <= FONT.max) v['--k'] = String(d.font_size / BASE.font_size)
  if (d?.width && d.width >= WIDTH.min && d.width <= WIDTH.max) v['--w'] = `${d.width}px`
  return v
}
export function applyDesign(d: Design | null) {
  const s = document.documentElement.style
  for (const k of ['--p', '--ph', '--ps', '--ink', '--k', '--w']) s.removeProperty(k)
  for (const [k, x] of Object.entries(cssVars(d))) s.setProperty(k, x)
}
