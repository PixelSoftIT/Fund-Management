import { useState } from 'react'

// An <img> that hides itself (and its optional wrapper) if the file cannot be loaded, so a broken link
// never shows a broken-image icon or an empty frame.
export function SafeImg({ src, alt, className = '', wrapClass, fallback = null }: { src: string; alt: string; className?: string; wrapClass?: string; fallback?: React.ReactNode }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <>{fallback}</>
  const img = <img src={src} alt={alt} className={className} loading="lazy" onError={() => setFailed(true)} />
  return wrapClass ? <figure className={wrapClass}>{img}</figure> : img
}
