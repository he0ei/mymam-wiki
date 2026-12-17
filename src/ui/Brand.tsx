import { useEffect, useState } from 'react'
import { useWiki, wiki, wikiName } from '../wiki'

/** 올린 로고의 주소. 없거나 못 불러오면 빈 값이라 기본 모습이 나온다. */
export function useLogo(path: string | null | undefined) {
  const [logo, setLogo] = useState({ path: '', url: '' })
  useEffect(() => {
    if (!path) return
    let live = true
    wiki.store.imageUrl(path).then((url) => live && setLogo({ path, url }), () => {})
    return () => { live = false }
  }, [path])
  return path && logo.path === path ? logo.url : ''
}

export function Brand() {
  const design = useWiki((s) => s.preview ?? s.design)
  const logo = useLogo(design?.logo)
  const name = wikiName(design)
  return <div className="ws">{logo ? <img src={logo} alt="" /> : <b>{[...name][0]}</b>}<span>{name}</span></div>
}
