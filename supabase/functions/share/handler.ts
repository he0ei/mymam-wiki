// 로그인하지 않은 사람에게 문서 하나를 읽어 준다. 문서 ID 를 알아야 하고 목록은 없다. 다른 페이지의 제목·ID, 수정한 사람, 버전 기록은 응답에 넣지 않는다.

export type Deps = {
  getPage: (id: string) => Promise<{ data: { title: string; icon: string; props: unknown; content: any } | null; error: unknown }>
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

// 위키 안쪽 주소(#/p/, #/invite/). 글자로 적혀 있어도 뒤의 ID·토큰을 지운다.
const INNER = /(#|%23)(\/|%2f)(p|invite)(\/|%2f)[\w-]+/gi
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
  body.images = paths.size ? await deps.sign([...paths], IMAGE_SECONDS) : {}
  return reply(200, body)
}
