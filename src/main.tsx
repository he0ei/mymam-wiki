import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createSupabaseStore } from './store/supabase'
import { wiki } from './wiki'

// 다른 사이트가 이 화면을 틀 안에 숨겨 클릭을 가로채지 못하게 한다(GitHub Pages 는 헤더를 설정할 수 없다).
if (window.top !== window.self) {
  document.body.textContent = 'MYMAM Wiki는 새 창에서 열어 주세요.'
} else {
  // 인메모리 저장소는 개발 서버에서만 불러온다. 배포 빌드에서는 이 분기가 통째로 사라진다.
  if (import.meta.env.DEV) wiki.store = (await import('./store/memory')).createMemoryStore()
  else wiki.store = createSupabaseStore()
  createRoot(document.getElementById('root')!).render(<App />)
}
