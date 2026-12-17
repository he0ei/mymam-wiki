import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

// 로그인 전 사람이 부르는 함수라 verify_jwt 는 끈다. 횟수 제한은 DB 함수가 한다.
const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SECRET, { auth: { persistSession: false, autoRefreshToken: false } })
const bytes = (s: string) => new TextEncoder().encode(s)

Deno.serve(async (req: Request) => {
  try {
    return await handle(req, {
      minMs: 1500,
      rpc: async (fn, args) => await admin.rpc(fn, args),
      createUser: async (email, password) => {
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
        return { id: data.user?.id, exists: error?.code === 'email_exists' || /already/i.test(error?.message ?? '') }
      },
      deleteUser: (id) => admin.auth.admin.deleteUser(id),
      hashIp: async (ip) => {
        const key = await crypto.subtle.importKey('raw', bytes(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
        const sig = await crypto.subtle.sign('HMAC', key, bytes('signup-ip:' + ip))
        return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
      },
    })
  } catch {
    return new Response('{"error":"SERVER"}', { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
})
