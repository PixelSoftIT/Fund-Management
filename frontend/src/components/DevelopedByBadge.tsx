import pixelsoftIcon from '../assets/pixelsoft-icon.png'

// Footer credit for the developer, with a support email. Sized and muted to sit quietly in the
// footer without competing with the host organization's own branding above it.
const DEVELOPER_NAME = 'Pixlesoft'
const DEVELOPER_URL = 'https://www.pixlesoft.com/'
const SUPPORT_EMAIL = 'support@pixelsoft.com.au'

export function DevelopedByBadge() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-inherit text-sm">
      <a
        href={DEVELOPER_URL}
        target="_blank"
        rel="noreferrer"
        className="focus-ring inline-flex items-center gap-1.5 hover:text-accent transition-colors"
        title={`Developed by ${DEVELOPER_NAME}`}
      >
        <img src={pixelsoftIcon} alt="" width="20" height="20" className="rounded-sm" />
        <span>Developed by {DEVELOPER_NAME}</span>
      </a>
      <span aria-hidden="true">·</span>
      <a href={`mailto:${SUPPORT_EMAIL}`} className="focus-ring hover:text-accent transition-colors">
        Support: {SUPPORT_EMAIL}
      </a>
    </div>
  )
}
