import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle } from './handler.ts'

// 로그인 전 사람이 부르는 함수라 verify_jwt 는 끈다. 대신 일회용 토큰을 직접 검증한다.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

Deno.serve(async (req: Request) => {
  try {
    return await handle(req, {
      rpc: async (fn, args) => await admin.rpc(fn, args),
      createUser: async (email, password) => {
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
        return { id: data.user?.id, error: error?.message }
      },
      setPassword: async (id, password) => {
        const { error } = await admin.auth.admin.updateUserById(id, { password })
        return { error: error?.message }
      },
      deleteUser: (id) => admin.auth.admin.deleteUser(id),
    })
  } catch {
    return new Response('{"error":"SERVER"}', { status: 500, headers: { 'Content-Type': 'application/json' } })
  }
})
