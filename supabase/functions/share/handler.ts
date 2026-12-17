// 로그인하지 않은 사람에게 문서 하나를 읽어 준다. 문서 ID 를 알아야 하고 목록은 없다. 다른 페이지의 제목·ID, 수정한 사람, 버전 기록은 응답에 넣지 않는다.

export type Deps = {
  getPage: (id: string) => Promise<{ data: { title: string; icon: string; props: unknown; content: any } | null; error: unknown }>
  /** 화면 디자인 한 줄 */
  getDesign: () => Promise<Record<string, unknown> | null>
  /** 경로별 짧은 서명 주소 */
  sign: (paths: string[], seconds: number) => Promise<Record<string, string>>
}

export const ORIGIN = 'https://he0ei.github.io'
export const IMAGE_SECONDS = 300
const IMAGE_PATH = /^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/
const headers = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json',
  'X-Robots-Tag': 'noindex, nofollow',
  Vary: 'Origin',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
const fail = (status: number, code: string) => reply(status, { error: code })

// 위키 안쪽 주소(#/p/, #/t/, #/invite/). 글자로 적혀 있어도 뒤의 ID·토큰을 지운다.
const INNER = /(#|%23)(\/|%2f)(p|t|invite)(\/|%2f)[\w-]+/gi
const clean = (s: string) => s.replace(INNER, '#/비공개')

/** 본문에서 다른 페이지로 이어지는 정보를 지우고, 쓰는 이미지 경로를 모은다 */
export function redact(x: any, images: Set<string>): any {
  if (typeof x === 'string') return clean(x)
  if (Array.isArray(x)) return x.map((v) => redact(v, images))
  if (!x || typeof x !== 'object') return x
  // 카드 설명은 연결된 페이지를 소개하는 글이라 함께 뺀다.
  if (x.type === 'pageMention' || x.type === 'pageCard') return { type: x.type }
  if (x.type === 'wikiImage' && typeof x.attrs?.path === 'string' && IMAGE_PATH.test(x.attrs.path)) images.add(x.attrs.path)
  const out: any = {}
  for (const [k, v] of Object.entries(x)) {
    out[k] = k === 'marks' && Array.isArray(v)
      ? v.filter((m: any) => !(m?.type === 'link' && String(m.attrs?.href ?? '').search(INNER) >= 0)).map((m) => redact(m, images))
      : redact(v, images)
  }
  return out
}

const DESIGN = {
  accent: (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v),
  ink: (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v),
  font_size: (v: unknown) => Number.isInteger(v),
  width: (v: unknown) => Number.isInteger(v),
  name: (v: unknown) => typeof v === 'string',
  logo: (v: unknown) => typeof v === 'string' && IMAGE_PATH.test(v),
}
/** 정해진 디자인 항목만 남긴다. 누가 언제 고쳤는지는 내보내지 않는다. */
export function pickDesign(row: Record<string, unknown> | null) {
  return Object.fromEntries(Object.entries(DESIGN).map(([k, ok]) => [k, row && ok(row[k]) ? row[k] : null])) as Record<keyof typeof DESIGN, any>
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return fail(405, 'METHOD')
  let id: unknown
  try {
    const raw = await req.text()
    if (raw.length > 500) return fail(413, 'TOO_LARGE')
    id = JSON.parse(raw)?.page
  } catch {
    return fail(400, 'BAD_REQUEST')
  }
  // 없는 문서, 멤버 전용, 휴지통, 형식이 틀린 ID 는 모두 같은 응답이다.
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return fail(404, 'NOT_VISIBLE')
  const { data: page, error } = await deps.getPage(id)
  if (error) return fail(500, 'SERVER')
  if (!page) return fail(404, 'NOT_VISIBLE')

  const paths = new Set<string>()
  const body: Record<string, unknown> = {
    title: clean(page.title), icon: page.icon, props: redact(page.props, new Set()), content: redact(page.content, paths),
  }
  // 디자인을 못 읽어도 문서는 기본 모습으로 보여 준다.
  const design = pickDesign(await deps.getDesign().catch(() => null))
  const all = design.logo ? [...new Set([...paths, design.logo])] : [...paths]
  const signed = all.length ? await deps.sign(all, IMAGE_SECONDS) : {}
  body.images = Object.fromEntries(Object.entries(signed).filter(([k]) => paths.has(k)))
  body.design = { ...design, logo: design.logo ? signed[design.logo] ?? null : null }
  return reply(200, body)
}
