// Eyebrow section label with the accent dash, matching the site system.
//
// `inv` means "on one of the two dark bands", not "dark mode" — the light
// variant reads role tokens and follows the theme, while the dark one is fixed,
// because the bands it sits on are dark in both themes by design.
export default function SectionTag({ children, tone = 'light' }) {
  const inv = tone === 'inv'
  return (
    <div className="flex items-center gap-4">
      <span aria-hidden className={`h-px w-10 shrink-0 ${inv ? 'bg-accent-soft' : 'bg-accent'}`} />
      <span
        className={`font-body text-[13px] font-bold uppercase tracking-[0.28em] ${
          inv ? 'text-bone/80' : 'text-content/70'
        }`}
      >
        {children}
      </span>
    </div>
  )
}
