// 공유 링크로 문서 하나만 읽어 준다. 다른 페이지의 제목·ID, 수정한 사람, 버전 기록은 응답에 넣지 않는다.

export type Deps = {
  getPage: (token: string) => Promise<{ data: { page_id: string; title: string; icon: string; props: unknown; content: any } | null; error: unknown }>
  /** 경로별 짧은 서명 주소 */
  sign: (paths: string[], seconds: number) => Promise<Record<string, string>>
  isMember: (jwt: string) => Promise<boolean>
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

// 위키 안쪽 주소(#/p/, #/s/, #/invite/). 글자로 적혀 있어도 뒤의 ID·토큰을 지운다.
const INNER = /(#|%23)(\/|%2f)(p|s|invite)(\/|%2f)[\w-]+/gi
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
  let token: unknown
  try {
    const raw = await req.text()
    if (raw.length > 500) return fail(413, 'TOO_LARGE')
    token = JSON.parse(raw)?.token
  } catch {
    return fail(400, 'BAD_REQUEST')
  }
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return fail(404, 'SHARE_INVALID')
  const { data: page, error } = await deps.getPage(token)
  if (error) return fail(500, 'SERVER')
  if (!page) return fail(404, 'SHARE_INVALID')

  const paths = new Set<string>()
  const body: Record<string, unknown> = {
    title: clean(page.title), icon: page.icon, props: redact(page.props, new Set()), content: redact(page.content, paths),
  }
  body.images = paths.size ? await deps.sign([...paths], IMAGE_SECONDS) : {}
  // 멤버에게만 원래 페이지로 가는 길을 알려 준다.
  const jwt = /^Bearer (eyJ\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1]
  if (jwt && (await deps.isMember(jwt))) body.page_id = page.page_id
  return reply(200, body)
}
