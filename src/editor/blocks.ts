import type { Editor, JSONContent } from '@tiptap/core'
import { wiki } from '../wiki'

const p = (text = ''): JSONContent => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })

export type Block = { id: string; name: string; hint: string; keys: string; turn?: boolean; run: (e: Editor) => void }

/** 커서가 있는 빈 줄에 블록을 넣는다. 선택 위치는 at 만큼 안쪽으로 옮긴다. */
function insert(e: Editor, node: JSONContent, at = 1) {
  const { $from } = e.state.selection
  const emptyLine = $from.parent.type.name === 'paragraph' && !$from.parent.content.size
  const from = emptyLine ? $from.before() : $from.after()
  e.chain().insertContentAt({ from, to: emptyLine ? $from.after() : from }, node).setTextSelection(from + at).focus().run()
}

export const BLOCKS: Block[] = [
  { id: 'text', name: '본문', hint: '일반 글', keys: 'text paragraph 텍스트 글', turn: true, run: (e) => e.chain().focus().clearNodes().updateAttributes('paragraph', { variant: null }).run() },
  { id: 'h1', name: '제목 1', hint: '큰 제목 · #', keys: 'h1 heading title', turn: true, run: (e) => e.chain().focus().clearNodes().setHeading({ level: 1 }).run() },
  { id: 'h2', name: '제목 2', hint: '중간 제목 · ##', keys: 'h2 heading', turn: true, run: (e) => e.chain().focus().clearNodes().setHeading({ level: 2 }).run() },
  { id: 'h3', name: '제목 3', hint: '작은 제목 · ###', keys: 'h3 heading', turn: true, run: (e) => e.chain().focus().clearNodes().setHeading({ level: 3 }).run() },
  { id: 'bullet', name: '글머리 목록', hint: '- 를 쓰고 띄어쓰기', keys: 'bullet list ul', turn: true, run: (e) => e.chain().focus().clearNodes().toggleBulletList().run() },
  { id: 'number', name: '번호 목록', hint: '1. 을 쓰고 띄어쓰기', keys: 'number ordered list ol', turn: true, run: (e) => e.chain().focus().clearNodes().toggleOrderedList().updateAttributes('orderedList', { variant: null }).run() },
  { id: 'todo', name: '체크리스트', hint: '[] 를 쓰고 띄어쓰기', keys: 'todo check task 할일', turn: true, run: (e) => e.chain().focus().clearNodes().toggleTaskList().run() },
  { id: 'legend', name: '번호 범례', hint: '화면 캡처의 번호 설명', keys: 'legend 화면 번호', turn: true, run: (e) => e.chain().focus().clearNodes().toggleOrderedList().updateAttributes('orderedList', { variant: 'legend' }).run() },
  { id: 'toggle', name: '토글', hint: '접고 펼치는 글', keys: 'toggle details 접기', turn: true, run: (e) => e.chain().focus().clearNodes().setDetails().updateAttributes('details', { open: true }).run() },
  { id: 'callout', name: '콜아웃', hint: '눈에 띄는 안내', keys: 'callout 안내 주의', turn: true, run: (e) => e.chain().focus().clearNodes().wrapIn('callout').run() },
  { id: 'quote', name: '인용', hint: '> 를 쓰고 띄어쓰기', keys: 'quote blockquote', turn: true, run: (e) => e.chain().focus().clearNodes().toggleBlockquote().run() },
  { id: 'code', name: '코드', hint: '``` 를 쓰고 Enter', keys: 'code', turn: true, run: (e) => e.chain().focus().clearNodes().toggleCodeBlock().run() },
  { id: 'note', name: '작은 설명', hint: '회색 작은 글', keys: 'note small 주석', turn: true, run: (e) => e.chain().focus().clearNodes().updateAttributes('paragraph', { variant: 'note' }).run() },
  { id: 'table', name: '표', hint: '행과 열', keys: 'table', run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { id: 'image', name: '이미지', hint: '파일에서 고르기', keys: 'image picture 사진', run: (e) => pickImage(e) },
  { id: 'divider', name: '구분선', hint: '---', keys: 'divider hr line', run: (e) => e.chain().focus().setHorizontalRule().run() },
  { id: 'flow', name: '흐름도', hint: '단계를 화살표로 연결', keys: 'flow step 단계', run: (e) => insert(e, { type: 'flow', content: [{ type: 'flowStep', content: [p()] }, { type: 'flowStep', content: [p()] }, { type: 'flowStep', content: [p()] }] }, 3) },
  { id: 'mention', name: '페이지 링크', hint: '@ 로도 넣을 수 있어요', keys: 'page link mention 페이지', run: (e) => e.chain().focus().insertContent('@').run() },
  { id: 'card', name: '페이지 카드', hint: '다른 페이지로 가는 카드', keys: 'page card 링크', run: (e) => insert(e, { type: 'pageCard', attrs: { page: null } }) },
  { id: 'toc', name: '목차', hint: '이 페이지의 제목 모음', keys: 'toc contents', run: (e) => insert(e, { type: 'toc' }) },
]

export function pickImage(e: Editor) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/png,image/jpeg,image/gif,image/webp'
  input.multiple = true
  input.onchange = () => void addImages(e, [...(input.files ?? [])])
  input.click()
}
export async function addImages(e: Editor, files: File[], at?: number) {
  for (const file of files) {
    await wiki.run(async () => {
      const path = await wiki.store.uploadImage(file)
      const px = await createImageBitmap(file).then((b) => b.width, () => 0)
      if (e.isDestroyed) return
      const { $from } = e.state.selection
      const pos = Math.min(at ?? ($from.depth ? $from.after(1) : $from.pos), e.state.doc.content.size)
      e.chain().insertContentAt(pos, { type: 'wikiImage', attrs: { path, alt: '', width: px && px < 880 ? px : null } }).run()
    }, '이미지를 올리지 못했습니다.')
  }
}

/** pos 에 있는 블록을 같은 부모 안에서 한 칸 옮긴다 */
export function moveBlock(e: Editor, pos: number, dir: -1 | 1) {
  const { state } = e
  const node = state.doc.nodeAt(pos)
  const $pos = state.doc.resolve(pos)
  const i = $pos.index()
  if (!node || i + dir < 0 || i + dir >= $pos.parent.childCount) return pos
  const other = $pos.parent.child(i + dir)
  const to = dir < 0 ? pos - other.nodeSize : pos + other.nodeSize
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(to, node)
  e.view.dispatch(tr.scrollIntoView())
  return to
}
export function currentBlock(e: Editor) {
  const { $from } = e.state.selection
  return $from.depth ? $from.before(1) : $from.pos
}
export function deleteBlock(e: Editor, pos: number) {
  const n = e.state.doc.nodeAt(pos)
  if (n) e.chain().deleteRange({ from: pos, to: pos + n.nodeSize }).focus().run()
}
export function duplicateBlock(e: Editor, pos: number) {
  const n = e.state.doc.nodeAt(pos)
  if (n) e.chain().insertContentAt(pos + n.nodeSize, n.toJSON()).run()
}
