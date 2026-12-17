import { Extension, Mark, mergeAttributes, Node, type Editor } from '@tiptap/core'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { Highlight } from '@tiptap/extension-highlight'
import { OrderedList, TaskItem, TaskList } from '@tiptap/extension-list'
import { Paragraph } from '@tiptap/extension-paragraph'
import { TableKit } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extensions'
import { ReactNodeViewRenderer } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { CalloutView, FlowView, ImageView, MentionView, PageCardView, TocView } from './views'

export const SAFE_URL = /^(https?:\/\/|mailto:)[^\s]+$/i
export const isSafeUrl = (u: unknown): u is string => typeof u === 'string' && SAFE_URL.test(u.trim())
export const IMAGE_PATH = /^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/
export const TONES = ['gray', 'plain', 'green', 'red', 'yellow', 'purple'] as const
const oneOf = (v: unknown, all: readonly string[], d: string) => (all.includes(v as string) ? (v as string) : d)

const data = (name: string, def: unknown = null) => ({
  default: def,
  parseHTML: (el: HTMLElement) => el.getAttribute('data-' + name) ?? def,
  renderHTML: (a: Record<string, unknown>) => (a[name] == null ? {} : { ['data-' + name]: String(a[name]) }),
})

const WikiParagraph = Paragraph.extend({
  addAttributes: () => ({ variant: data('variant') }), // lead: 도입문, note: 작은 설명
})
const WikiOrderedList = OrderedList.extend({
  addAttributes() {
    return { ...this.parent?.(), variant: data('variant') } // legend: 화면 캡처의 번호와 짝을 이루는 퍼플 번호
  },
})

export const TagMark = Mark.create({
  name: 'tag',
  inclusive: false,
  addAttributes: () => ({ tone: { ...data('tone', 'gray'), renderHTML: (a) => ({ 'data-tone': oneOf(a.tone, TONES, 'gray') }) } }),
  parseHTML: () => [{ tag: 'span[data-tag]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-tag': '', class: 'tag' }), 0],
})

const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ icon: data('icon', 'info'), tone: data('tone', 'purple') }),
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '' }), 0],
  addNodeView: () => ReactNodeViewRenderer(CalloutView),
})

const Flow = Node.create({
  name: 'flow',
  group: 'block',
  content: 'flowStep+',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-flow]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-flow': '' }), 0],
  addNodeView: () => ReactNodeViewRenderer(FlowView),
})
const FlowStep = Node.create({
  name: 'flowStep',
  content: 'paragraph+',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-flow-step]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-flow-step': '', class: 'flow-step' }), 0],
  addKeyboardShortcuts() {
    return {
      'Mod-Enter': ({ editor }) => addFlowStep(editor),
      Backspace: ({ editor }) => {
        // 빈 단계에서 지우면 단계를 없앤다.
        const { $from, empty } = editor.state.selection
        const step = $from.node(-1)
        if (!empty || step?.type.name !== 'flowStep' || step.textContent || $from.node(-2).childCount < 2) return false
        return editor.commands.deleteRange({ from: $from.before(-1), to: $from.after(-1) })
      },
    }
  },
})
export function addFlowStep(editor: Editor) {
  const { $from } = editor.state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name !== 'flowStep') continue
    const pos = $from.after(d)
    return editor.chain().insertContentAt(pos, { type: 'flowStep', content: [{ type: 'paragraph' }] }).setTextSelection(pos + 2).focus().run()
  }
  return false
}

const WikiImage = Node.create({
  name: 'wikiImage',
  group: 'block',
  content: 'inline*',
  draggable: true,
  isolating: true,
  addAttributes: () => ({ path: data('path'), alt: data('alt', ''), width: { ...data('width'), parseHTML: (el) => Number(el.getAttribute('data-width')) || null } }),
  // 외부 주소 이미지는 받지 않는다. 우리 비공개 버킷의 경로만 인정한다.
  parseHTML: () => [{ tag: 'figure[data-path]', getAttrs: (el) => IMAGE_PATH.test((el as HTMLElement).dataset.path ?? '') && null }],
  renderHTML: ({ HTMLAttributes }) => ['figure', HTMLAttributes, 0],
  addNodeView: () => ReactNodeViewRenderer(ImageView),
})

const PageMention = Node.create({
  name: 'pageMention',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ page: data('page') }),
  parseHTML: () => [{ tag: 'span[data-page]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes],
  addNodeView: () => ReactNodeViewRenderer(MentionView, { as: 'span' }),
})
const PageCard = Node.create({
  name: 'pageCard',
  group: 'block',
  content: 'inline*',
  isolating: true,
  addAttributes: () => ({ page: data('page') }),
  parseHTML: () => [{ tag: 'div[data-page]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes, 0],
  addNodeView: () => ReactNodeViewRenderer(PageCardView),
})
const Toc = Node.create({
  name: 'toc',
  group: 'block',
  atom: true,
  parseHTML: () => [{ tag: 'nav[data-toc]' }],
  renderHTML: () => ['nav', { 'data-toc': '' }],
  addNodeView: () => ReactNodeViewRenderer(TocView),
})

/** 캡션·카드 설명에서 Enter 를 누르면 블록을 쪼개지 않고 다음 줄로 나간다 */
const LeaveBlock = Extension.create({
  name: 'leaveBlock',
  priority: 1000,
  addKeyboardShortcuts: () => ({
    Enter: ({ editor }) => {
      const { $from } = editor.state.selection
      if (!['wikiImage', 'pageCard'].includes($from.parent.type.name)) return false
      const pos = $from.after()
      return editor.chain().insertContentAt(pos, { type: 'paragraph' }).setTextSelection(pos + 1).run()
    },
  }),
})

export const baseExtensions = () => [
  StarterKit.configure({
    paragraph: false,
    orderedList: false,
    heading: { levels: [1, 2, 3] },
    dropcursor: { color: 'var(--p)', width: 2 },
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: 'https',
      protocols: ['http', 'https', 'mailto'],
      isAllowedUri: (url) => isSafeUrl(url),
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
    },
  }),
  WikiParagraph,
  WikiOrderedList,
  TaskList,
  TaskItem.configure({ nested: true }),
  Details.configure({ persist: true, openWithoutDelay: true, HTMLAttributes: { class: 'details' }, renderToggleButton: ({ element, isOpen }) => element.setAttribute('aria-label', isOpen ? '접기' : '펼치기') }),
  DetailsSummary,
  DetailsContent,
  TableKit.configure({ table: { resizable: true, cellMinWidth: 80 } }),
  Highlight,
  TagMark,
  Callout,
  Flow,
  FlowStep,
  WikiImage,
  PageMention,
  PageCard,
  Toc,
  LeaveBlock,
  Placeholder.configure({
    includeChildren: true,
    showOnlyCurrent: true,
    placeholder: ({ node }) =>
      node.type.name === 'heading' ? `제목 ${node.attrs.level}`
      : node.type.name === 'detailsSummary' ? '토글 제목'
      : node.type.name === 'wikiImage' || node.type.name === 'pageCard' ? '설명 추가'
      : '글을 쓰거나 / 를 눌러 블록을 고르세요',
  }),
]
