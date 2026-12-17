// dist 를 gh-pages 브랜치로 올린다. 배포용 토큰은 GH_TOKEN 환경 변수로만 받는다.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const REPO = 'he0ei/mymam-wiki'
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }).trim()
if (!process.env.GH_TOKEN) throw new Error('GH_TOKEN 이 필요합니다. 예: GH_TOKEN=$(gh auth token -u he0ei) npm run deploy')

run('node', ['scripts/check-secrets.mjs'])
const head = run('git', ['rev-parse', '--short', 'HEAD'])
const name = run('git', ['config', 'user.name'])
const email = run('git', ['config', 'user.email'])
if (!email.endsWith('@users.noreply.github.com')) throw new Error('커밋 이메일이 GitHub noreply 주소가 아닙니다.')

const dir = mkdtempSync(join(tmpdir(), 'mymam-wiki-'))
try {
  cpSync('dist', dir, { recursive: true })
  writeFileSync(join(dir, '.nojekyll'), '')
  copyFileSync(join(dir, 'index.html'), join(dir, '404.html'))
  run('git', ['init', '-q', '-b', 'gh-pages'], dir)
  run('git', ['add', '-A'], dir)
  run('git', ['-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', `배포: ${head}\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`], dir)
  // 토큰은 명령줄 인자에 남기지 않고 환경 변수를 읽는 도우미로 전달한다.
  run('git', ['-c', 'credential.helper=', '-c', 'credential.helper=!f() { echo username=x-access-token; echo "password=$GH_TOKEN"; }; f', 'push', '-q', '-f', `https://github.com/${REPO}.git`, 'gh-pages'], dir)
  console.log('gh-pages 브랜치에 올렸습니다. 1~2분 뒤 https://he0ei.github.io/mymam-wiki/ 에 반영됩니다.')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
