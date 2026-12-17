import { Extension, type Editor as Ed, type JSONContent, type Range } from '@tiptap/core'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import { NodeSelection, PluginKey } from '@tiptap/pm/state'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import Suggestion, { type SuggestionProps } from '@tiptap/suggestion'
import { Bold, ChevronDown, Code, CornerDownLeft, GripVertical, Highlighter, Italic, Link2, MoveDown, MoveUp, Plus, Redo2, Strikethrough, Trash2, Underline, Undo2 } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { titleOf, wiki } from '../wiki'
import { Icon } from '../ui/icons'
import { Popover } from '../ui/common'
import { addImages, BLOCKS, currentBlock, deleteBlock, duplicateBlock, moveBlock } from './blocks'
import { baseExtensions, isSafeUrl, TONES } from './extensions'

type Item = { id: string; name: string; hint: string; icon?: string; run: (e: Ed, r: Range) => void }
type Menu = { items: Item[]; index: number; rect: DOMRect | null; props: SuggestionProps<Item> }

const match = (q: string, ...t: string[]) => t.join(' ').toLowerCase().replace(/\s/g, '').includes(q.toLowerCase().replace(/\s/g, ''))
const slashItems = (q: string): Item[] =>
  BLOCKS.filter((b) => match(q, b.name, b.keys)).map((b) => ({ ...b, run: (e, r) => { e.chain().focus().deleteRange(r).run(); b.run(e) } }))
const livePages = () => wiki.state.pages.filter((p) => !p.trashed_at)
const pageItems = (q: string): Item[] =>
  livePages().filter((p) => match(q, titleOf(p))).slice(0, 12).map((p) => ({
    id: p.id, name: titleOf(p), hint: '', icon: p.icon,
    run: (e, r) => void e.chain().focus().insertContentAt(r, [{ type: 'pageMention', attrs: { page: p.id } }, { type: 'text', text: ' ' }]).run(),
  }))

const TONE_NAME: Record<string, string> = { gray: '회색', plain: '테두리', green: '초록', red: '빨강', yellow: '노랑', purple: '퍼플' }

type Props = { content: JSONContent; epoch: number; editable: boolean; onChange: (c: JSONContent) => void; onReady?: (e: Ed | null) => void }

export const PageEditor = memo(function PageEditor({ content, epoch, editable, onChange, onReady }: Props) {
  const [menu, setMenuState] = useState<Menu | null>(null)
  const menuRef = useRef<Menu | null>(null)
  const setMenu = (m: Menu | null) => { menuRef.current = m; setMenuState(m) }
  const change = useRef(onChange)
  change.current = onChange

  const extensions = useMemo(() => {
    const suggest = (name: string, char: string, items: (q: string) => Item[]) =>
      Extension.create({
        name,
        addProseMirrorPlugins() {
          return [Suggestion<Item>({
            editor: this.editor,
            char,
            pluginKey: new PluginKey(name),
            allow: ({ editor, state, range }) => editor.isEditable && state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
            items: ({ query }) => items(query),
            command: ({ editor, range, props }) => props.run(editor, range),
            render: () => {
              const show = (p: SuggestionProps<Item>) => setMenu({ items: p.items, index: 0, rect: p.clientRect?.() ?? null, props: p })
              return {
                onStart: show,
                onUpdate: show,
                onExit: () => setMenu(null),
                onKeyDown: ({ event }) => {
                  const m = menuRef.current
                  if (!m) return false
                  if (event.key === 'Escape') { setMenu(null); return true }
                  if (!m.items.length) return false
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    setMenu({ ...m, index: (m.index + (event.key === 'ArrowDown' ? 1 : -1) + m.items.length) % m.items.length })
                    return true
                  }
                  if (event.key === 'Enter' || event.key === 'Tab') { m.props.command(m.items[m.index]); return true }
                  return false
                },
              }
            },
          })]
        },
      })
    return [
      ...baseExtensions(),
      suggest('slash', '/', slashItems),
      suggest('mention', '@', pageItems),
    ]
  }, [])

  const editor = useEditor({
    extensions,
    content,
    editable,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: 'doc', 'aria-label': '본문', spellcheck: 'false' },
      handlePaste: (_v, e) => {
        const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        if (!files.length || e.clipboardData?.getData('text/html').includes('<table')) return false
        void addImages(editorRef.current!, files)
        return true
      },
      handleDrop: (v, e, _s, moved) => {
        const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        if (moved || !files.length) return false
        e.preventDefault()
        const at = v.posAtCoords({ left: e.clientX, top: e.clientY })
        const $p = at && v.state.doc.resolve(at.pos)
        void addImages(editorRef.current!, files, $p ? ($p.depth ? $p.after(1) : $p.pos) : undefined)
        return true
      },
      handleClick: (_v, _p, e) => {
        const a = (e.target as HTMLElement).closest('a')
        const href = a?.getAttribute('href')
        if (!a || !href) return false
        if (href.startsWith('#/p/')) { location.hash = href.slice(1); e.preventDefault(); return true }
        if (isSafeUrl(href) && (!editorRef.current?.isEditable || e.metaKey || e.ctrlKey)) { window.open(href, '_blank', 'noopener,noreferrer'); return true }
        return false
      },
    },
    onUpdate: ({ editor: e, transaction }) => { if (transaction.docChanged && e.isEditable) change.current(e.getJSON()) },
  })
  const editorRef = useRef<Ed | null>(null)
  editorRef.current = editor

  useEffect(() => { onReady?.(editor); return () => onReady?.(null) }, [editor, onReady])
  useEffect(() => { editor?.setEditable(editable, false) }, [editor, editable])
  const seen = useRef(epoch)
  useEffect(() => {
    if (!editor || seen.current === epoch) return
    seen.current = epoch
    editor.commands.setContent(content, { emitUpdate: false })
  }, [editor, epoch, content])

  if (!editor) return null
  return (
    <div className="editor">
      <EditorContent editor={editor} />
      {editable && (
        <>
          <Handle editor={editor} />
          <Bubble editor={editor} />
          <TableTools editor={editor} />
          <MobileBar editor={editor} />
        </>
      )}
      {menu && menu.rect && <SuggestMenu menu={menu} />}
    </div>
  )
})

function SuggestMenu({ menu }: { menu: Menu }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }), [menu.index])
  const r = menu.rect!
  const vh = window.visualViewport?.height ?? innerHeight
  const below = vh - r.bottom > 260 || r.top < 260
  return (
    <div ref={ref} className="menu suggest" role="listbox" aria-label="블록 고르기"
      style={{ left: Math.max(8, Math.min(r.left, innerWidth - 292)), ...(below ? { top: r.bottom + 6, maxHeight: Math.max(140, vh - r.bottom - 16) } : { bottom: innerHeight - r.top + 6 }) }}>
      {menu.items.length ? menu.items.map((it, i) => (
        <button type="button" key={it.id} role="option" aria-selected={i === menu.index} onMouseDown={(e) => { e.preventDefault(); menu.props.command(it) }}>
          {it.icon && <Icon name={it.icon} />}<span>{it.name}</span>{it.hint && <small>{it.hint}</small>}
        </button>
      )) : <p className="muted">맞는 항목이 없습니다.</p>}
    </div>
  )
}

function Handle({ editor }: { editor: Ed }) {
  const [at, setAt] = useState(-1)
  const [open, setOpen] = useState<DOMRect | null>(null)
  // 핸들이 알려 주는 위치는 글이 바뀌면 낡을 수 있어, 누르는 순간 화면 높이로 블록을 다시 찾는다.
  const blockBeside = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const y = r.top + r.height / 2
    let best = -1
    let gap = Infinity
    editor.state.doc.forEach((_n, offset) => {
      const b = (editor.view.nodeDOM(offset) as HTMLElement | null)?.getBoundingClientRect?.()
      if (!b) return
      const d = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0
      if (d < gap) { gap = d; best = offset }
    })
    return best
  }
  const close = () => { setOpen(null); editor.commands.setMeta('hideDragHandle', true) } // 잠금도 함께 풀리고 위치를 새로 잡는다
  const act = (f: (p: number) => void) => () => { f(at); close() }
  const turn = (b: (typeof BLOCKS)[number]) => act((p) => {
    const n = editor.state.doc.nodeAt(p)
    if (!n) return
    editor.chain().focus().setTextSelection({ from: p + 1, to: p + n.nodeSize - 1 }).run()
    b.run(editor)
    editor.commands.setTextSelection(editor.state.selection.to)
  })
  return (
    <>
      <DragHandle editor={editor} className="handle">
        <button type="button" tabIndex={-1} aria-label="아래에 블록 추가" title="아래에 블록 추가" onClick={(e) => {
          const p = blockBeside(e.currentTarget)
          const n = p < 0 ? null : editor.state.doc.nodeAt(p)
          if (!n) return
          const to = p + n.nodeSize
          editor.chain().insertContentAt(to, { type: 'paragraph' }).setTextSelection(to + 1).focus().insertContent('/').run()
        }}><Plus size={18} /></button>
        <button type="button" tabIndex={-1} className="grip" aria-label="블록 메뉴, 끌어서 옮기기" title="끌어서 옮기기 · 눌러서 메뉴" onClick={(e) => {
          const p = blockBeside(e.currentTarget)
          if (p < 0) return
          setAt(p)
          setOpen(e.currentTarget.getBoundingClientRect())
          editor.commands.setMeta('lockDragHandle', true)
          const n = editor.state.doc.nodeAt(p)
          if (n && NodeSelection.isSelectable(n)) editor.commands.setNodeSelection(p)
        }}><GripVertical size={18} /></button>
      </DragHandle>
      {open && (
        <Popover rect={open} onClose={close} label="블록 메뉴">
          <button type="button" onClick={act((p) => moveBlock(editor, p, -1))}><MoveUp size={16} />위로 옮기기</button>
          <button type="button" onClick={act((p) => moveBlock(editor, p, 1))}><MoveDown size={16} />아래로 옮기기</button>
          <button type="button" onClick={act((p) => duplicateBlock(editor, p))}><CornerDownLeft size={16} />복제</button>
          <button type="button" className="danger" onClick={act((p) => deleteBlock(editor, p))}><Trash2 size={16} />삭제</button>
          {editor.state.doc.nodeAt(at)?.isTextblock || ['bulletList', 'orderedList', 'taskList', 'blockquote'].includes(editor.state.doc.nodeAt(at)?.type.name ?? '') ? (
            <>
              <div className="menu-title">다른 블록으로 바꾸기</div>
              {BLOCKS.filter((b) => b.turn).map((b) => <button type="button" key={b.id} onClick={turn(b)}>{b.name}</button>)}
            </>
          ) : null}
        </Popover>
      )}
    </>
  )
}

function Bubble({ editor }: { editor: Ed }) {
  const [mode, setMode] = useState<'' | 'link' | 'turn' | 'tag'>('')
  const [url, setUrl] = useState('')
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'), code: e.isActive('code'),
      highlight: e.isActive('highlight'), link: (e.getAttributes('link').href as string) ?? '', tag: e.isActive('tag'), from: e.state.selection.from, to: e.state.selection.to,
    }),
  })
  useEffect(() => setMode(''), [s.from, s.to])
  const b = (on: boolean, label: string, icon: React.ReactNode, run: () => void) => (
    <button type="button" aria-pressed={on} aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</button>
  )
  const c = () => editor.chain().focus()
  const applyLink = () => {
    let u = url.trim()
    if (!u) c().extendMarkRange('link').unsetLink().run()
    else {
      if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = /^[^\s@/]+@[^\s@/]+\.[a-z]+$/i.test(u) ? 'mailto:' + u : 'https://' + u
      if (!isSafeUrl(u)) return wiki.toast('http, https, mailto 주소만 연결할 수 있습니다.')
      c().extendMarkRange('link').setLink({ href: u }).run()
    }
    setMode('')
  }
  return (
    <BubbleMenu editor={editor} className="bubble" options={{ placement: 'top', offset: 8, flip: true, shift: { padding: 8 } }}
      shouldShow={({ editor: e, state, from, to }) => {
        const n = state.selection
        return e.isEditable && from !== to && !(n instanceof NodeSelection) && !('$anchorCell' in n) && !e.isActive('codeBlock') && !!state.doc.textBetween(from, to, ' ').trim()
      }}>
      <div className="bubble-row">
        <button type="button" className="wide" aria-expanded={mode === 'turn'} onMouseDown={(e) => e.preventDefault()} onClick={() => setMode(mode === 'turn' ? '' : 'turn')}>블록 바꾸기<ChevronDown size={14} /></button>
        {b(s.bold, '굵게 (⌘B)', <Bold size={16} />, () => c().toggleBold().run())}
        {b(s.italic, '기울임 (⌘I)', <Italic size={16} />, () => c().toggleItalic().run())}
        {b(s.underline, '밑줄 (⌘U)', <Underline size={16} />, () => c().toggleUnderline().run())}
        {b(s.strike, '취소선', <Strikethrough size={16} />, () => c().toggleStrike().run())}
        {b(s.code, '코드', <Code size={16} />, () => c().toggleCode().run())}
        {b(s.highlight, '형광펜', <Highlighter size={16} />, () => c().toggleHighlight().run())}
        {b(!!s.link, '링크', <Link2 size={16} />, () => { setUrl(s.link); setMode(mode === 'link' ? '' : 'link') })}
        <button type="button" className="wide" aria-pressed={s.tag} aria-expanded={mode === 'tag'} onMouseDown={(e) => e.preventDefault()} onClick={() => setMode(mode === 'tag' ? '' : 'tag')}>상태 태그<ChevronDown size={14} /></button>
      </div>
      {mode === 'link' && (
        <form className="bubble-row" onSubmit={(e) => { e.preventDefault(); applyLink() }}>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" aria-label="링크 주소" onKeyDown={(e) => e.key === 'Escape' && (setMode(''), editor.commands.focus())} />
          <button type="submit" className="wide">적용</button>
          {s.link && <button type="button" className="wide" onClick={() => { c().extendMarkRange('link').unsetLink().run(); setMode('') }}>링크 해제</button>}
        </form>
      )}
      {mode === 'turn' && <div className="bubble-grid">{BLOCKS.filter((x) => x.turn).map((x) => <button type="button" key={x.id} onMouseDown={(e) => e.preventDefault()} onClick={() => { x.run(editor); setMode('') }}>{x.name}</button>)}</div>}
      {mode === 'tag' && (
        <div className="bubble-grid">
          {TONES.map((t) => <button type="button" key={t} onMouseDown={(e) => e.preventDefault()} onClick={() => { c().setMark('tag', { tone: t }).run(); setMode('') }}><span className="tag" data-tone={t}>{TONE_NAME[t]}</span></button>)}
          {s.tag && <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { c().extendMarkRange('tag').unsetMark('tag').run(); setMode('') }}>태그 해제</button>}
        </div>
      )}
    </BubbleMenu>
  )
}

function TableTools({ editor }: { editor: Ed }) {
  const on = useEditorState({ editor, selector: ({ editor: e }) => e.isActive('table') && e.isFocused })
  const c = () => editor.chain().focus()
  const b = (t: string, run: () => void) => <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={run}>{t}</button>
  if (!on) return null
  return (
    <div className="table-tools" role="toolbar" aria-label="표 편집">
      {b('행 추가', () => c().addRowAfter().run())}
      {b('열 추가', () => c().addColumnAfter().run())}
      {b('행 삭제', () => c().deleteRow().run())}
      {b('열 삭제', () => c().deleteColumn().run())}
      {b('머리글 행', () => c().toggleHeaderRow().run())}
      {b('셀 합치기/나누기', () => c().mergeOrSplit().run())}
      {b('표 삭제', () => c().deleteTable().run())}
    </div>
  )
}

/** 손가락으로는 드래그 핸들을 쓸 수 없으므로 키보드 위에 작은 도구 모음을 둔다 */
function MobileBar({ editor }: { editor: Ed }) {
  const focused = useEditorState({ editor, selector: ({ editor: e }) => e.isFocused })
  const [bottom, setBottom] = useState(0)
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const f = () => setBottom(Math.max(0, innerHeight - v.height - v.offsetTop))
    f()
    v.addEventListener('resize', f)
    v.addEventListener('scroll', f)
    return () => { v.removeEventListener('resize', f); v.removeEventListener('scroll', f) }
  }, [])
  if (!focused) return null
  const b = (label: string, icon: React.ReactNode, run: () => void) => <button type="button" aria-label={label} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={run}>{icon}</button>
  const move = (d: -1 | 1) => {
    const at = currentBlock(editor)
    const offset = editor.state.selection.from - at
    const to = moveBlock(editor, at, d)
    editor.chain().setTextSelection(to + offset).focus().run()
  }
  return (
    <div className="mobile-bar" role="toolbar" aria-label="편집 도구" style={{ bottom }}>
      {b('블록 추가', <Plus size={20} />, () => {
        const { $from } = editor.state.selection
        if ($from.parent.content.size || $from.parent.type.name !== 'paragraph') {
          const at = $from.after(1)
          editor.chain().insertContentAt(at, { type: 'paragraph' }).setTextSelection(at + 1).run()
        }
        editor.chain().focus().insertContent('/').run()
      })}
      {b('굵게', <Bold size={20} />, () => editor.chain().focus().toggleBold().run())}
      {b('위로 옮기기', <MoveUp size={20} />, () => move(-1))}
      {b('아래로 옮기기', <MoveDown size={20} />, () => move(1))}
      {b('실행 취소', <Undo2 size={20} />, () => editor.chain().focus().undo().run())}
      {b('다시 실행', <Redo2 size={20} />, () => editor.chain().focus().redo().run())}
      {b('블록 삭제', <Trash2 size={20} />, () => deleteBlock(editor, currentBlock(editor)))}
    </div>
  )
}
