import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const API = 'https://zbcjubxocqtkykiozfgs.supabase.co'
const csp = [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
  "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
  `img-src 'self' blob: ${API}`, `connect-src 'self' ${API}`,
].join('; ')

export default defineConfig(({ command }) => ({
  base: '/mymam-wiki/',
  plugins: [
    react(),
    // 개발 서버는 HMR 때문에 인라인 스크립트를 쓰므로 배포 빌드에만 CSP 를 넣는다.
    command === 'build' && {
      name: 'csp',
      transformIndexHtml: () => [
        { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' as const },
      ],
    },
  ],
  build: { assetsInlineLimit: 0, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1500 },
  server: { port: 5199 },
}))
