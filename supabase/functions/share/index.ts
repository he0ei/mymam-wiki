import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

// 로그인하지 않은 사람이 부르는 함수라 verify_jwt 는 끈다. 문서 ID 하나로 그 문서만 내보낸다.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

Deno.serve(async (req: Request) => {
  try {
    return await handle(req, {
      getPage: async (id) => {
        const { data, error } = await admin.rpc('get_public_page', { p_id: id })
        return { data: data?.[0] ?? null, error }
      },
      getDesign: async () => (await admin.from('wiki_design').select('accent,ink,font_size,width,name,logo').maybeSingle()).data,
      sign: async (paths, seconds) => {
        const { data } = await admin.storage.from('wiki-images').createSignedUrls(paths, seconds)
        return Object.fromEntries((data ?? []).filter((x) => x.path && x.signedUrl).map((x) => [x.path, x.signedUrl]))
      },
    })
  } catch {
    return new Response('{"error":"SERVER"}', { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
})
