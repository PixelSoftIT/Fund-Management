import { DhammaWheel } from './DhammaWheel'

// Yellow-to-white banner used at the top of the content pages.
export function PageHero({ eyebrow, title, intro, compact }: { eyebrow?: string; title: string; intro?: string; compact?: boolean }) {
  return (
    <section className="relative overflow-hidden bg-accent text-brand-dark">
      <div className="absolute inset-0 bg-gradient-to-br from-accent via-accent-light to-white" />
      <DhammaWheel className="pointer-events-none absolute -right-16 -bottom-24 h-80 w-80 text-white opacity-50" />
      <div className={`relative max-w-6xl mx-auto safe-x ${compact ? 'py-8 md:py-10' : 'py-12 md:py-16'}`}>
        {eyebrow && <p className="tracking-[0.18em] text-[11px] md:text-xs uppercase font-semibold text-brand/70">{eyebrow}</p>}
        <h1 className="mt-2 text-3xl sm:text-4xl md:text-5xl font-semibold leading-tight">{title}</h1>
        {intro && <p className="mt-4 text-base md:text-lg text-brand-dark/80 max-w-2xl leading-relaxed">{intro}</p>}
      </div>
    </section>
  )
}
