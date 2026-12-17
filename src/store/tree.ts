import type { PageMeta } from './types'

export type Node = PageMeta & { children: Node[] }

/** 휴지통에 있는 페이지와 그 아래는 빼고 트리를 만든다 */
export function buildTree(pages: PageMeta[]): Node[] {
  const nodes = new Map(pages.filter((p) => !p.trashed_at).map((p) => [p.id, { ...p, children: [] as Node[] }]))
  const roots: Node[] = []
  for (const n of nodes.values()) {
    if (!n.parent_id) roots.push(n)
    else nodes.get(n.parent_id)?.children.push(n)
  }
  const sort = (a: Node[]) => {
    a.sort((x, y) => x.position - y.position || x.id.localeCompare(y.id))
    a.forEach((n) => sort(n.children))
  }
  sort(roots)
  return roots
}
export const flatten = (t: Node[]): Node[] => t.flatMap((n) => [n, ...flatten(n.children)])

export function ancestors(pages: PageMeta[], id: string): PageMeta[] {
  const by = new Map(pages.map((p) => [p.id, p]))
  const out: PageMeta[] = []
  let p = by.get(id)
  while (p?.parent_id && out.length < 100) {
    p = by.get(p.parent_id)
    if (p) out.unshift(p)
  }
  return out
}
export const isInside = (pages: PageMeta[], id: string, root: string) => id === root || ancestors(pages, id).some((p) => p.id === root)

/** siblings 의 index 자리에 끼워 넣을 때의 position */
export function positionAt(siblings: PageMeta[], index: number) {
  const a = siblings[index - 1]?.position
  const b = siblings[index]?.position
  if (a === undefined && b === undefined) return 1
  if (a === undefined) return b! - 1
  if (b === undefined) return a + 1
  return (a + b) / 2
}
