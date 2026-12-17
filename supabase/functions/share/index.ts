import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

// 로그인하지 않은 사람이 부르는 함수라 verify_jwt 는 끈다. 공유 토큰이 유일한 열쇠다.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

Deno.serve(async (req: Request) => {
  try {
    return await handle(req, {
      getPage: async (token) => {
        const { data, error } = await admin.rpc('get_shared_page', { p_token: token })
        return { data: data?.[0] ?? null, error }
      },
      sign: async (paths, seconds) => {
        const { data } = await admin.storage.from('wiki-images').createSignedUrls(paths, seconds)
        return Object.fromEntries((data ?? []).filter((x) => x.path && x.signedUrl).map((x) => [x.path, x.signedUrl]))
      },
      isMember: async (jwt) => {
        const { data } = await admin.auth.getUser(jwt)
        if (!data.user) return false
        const { data: m } = await admin.from('members').select('user_id').eq('user_id', data.user.id).maybeSingle()
        return !!m
      },
    })
  } catch {
    return new Response('{"error":"SERVER"}', { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
})
