// A simple Dhamma wheel (eight spokes) used as the site mark. Drawn in SVG so it needs no image file.
export function DhammaWheel({ className = '', title }: { className?: string; title?: string }) {
  const spokes = Array.from({ length: 8 }, (_, i) => i * 45)
  return (
    <svg viewBox="0 0 100 100" className={className} fill="none" stroke="currentColor" strokeWidth="3" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <circle cx="50" cy="50" r="44" />
      <circle cx="50" cy="50" r="33" strokeWidth="2" />
      <circle cx="50" cy="50" r="9" fill="currentColor" />
      {spokes.map((a) => (
        <g key={a} transform={`rotate(${a} 50 50)`}>
          <line x1="50" y1="41" x2="50" y2="17" strokeLinecap="round" />
          <circle cx="50" cy="12" r="3.2" fill="currentColor" stroke="none" />
        </g>
      ))}
    </svg>
  )
}
