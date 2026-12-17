// 공개 레포에 올라가면 안 되는 것을 찾는다. 커밋 대상 파일과 전체 커밋 기록, 빌드 결과를 모두 본다.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 })
const rules = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'Supabase 비밀 키'],
  [/eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/, 'JWT 키'],
  [/gh[pousr]_[A-Za-z0-9]{20,}/, 'GitHub 토큰'],
  [/#\/(invite|s)\/[A-Za-z0-9_-]{43}/, '초대·공유 링크'],
  [/[A-Za-z0-9._%+-]+@(?!users\.noreply\.github\.com|anthropic\.com|[a-z.]*\.test\b|t\.test\b|example\.)[A-Za-z0-9-]+\.(com|net|org|kr|co\.kr|io)\b/, '이메일'],
]
// 위키 본문이 섞였는지: 로컬 원본이 있으면 12자 넘는 문장을 모두 대조한다.
const sentences = []
if (existsSync('.local/seed.json')) {
  const walk = (x) => { if (x && typeof x === 'object') { if (typeof x.text === 'string' && x.text.trim().length > 12) sentences.push(x.text.trim()); Object.values(x).forEach(walk) } }
  walk(JSON.parse(readFileSync('.local/seed.json', 'utf8')))
}
const bad = []
const scan = (name, text, body = true) => {
  for (const [re, why] of rules) { const m = re.exec(text); if (m) bad.push(`${name}: ${why}`) }
  if (body) for (const s of sentences) if (text.includes(s)) bad.push(`${name}: 위키 본문 "${s.slice(0, 20)}…"`)
}
const files = git('ls-files', '-co', '--exclude-standard').trim().split('\n').filter(existsSync)
for (const f of files) {
  if (/\.(jpe?g|png|gif|webp)$/i.test(f)) bad.push(`${f}: 이미지 파일`)
  if (f !== 'package-lock.json') scan(f, readFileSync(f, 'utf8'))
}
try { scan('커밋 기록', git('log', '--all', '-p', '--format=%an %ae %cn %ce %B', '--', '.', ':!package-lock.json', ':!assets')) } catch { /* 아직 커밋이 없다 */ }
if (existsSync('dist')) {
  for (const f of readdirSync('dist', { recursive: true })) {
    if (!/\.(js|css|html|map)$/.test(f)) continue
    const t = readFileSync(join('dist', f), 'utf8')
    scan('dist/' + f, t)
    if (t.includes('mymam-wiki-in-memory-demo-store')) bad.push(`dist/${f}: 개발용 인메모리 저장소`)
  }
}
if (bad.length) { console.error('올리면 안 되는 내용이 있습니다.\n' + [...new Set(bad)].join('\n')); process.exit(1) }
console.log(`검사 통과: 파일 ${files.length}개, 본문 대조 ${sentences.length}문장`)
