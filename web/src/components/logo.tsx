/** The mark from favicon.svg, in the page's own text and background colours. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className={className}>
      <rect width="64" height="64" rx="15" className="fill-fg" />
      <g className="fill-ground">
        <circle cx="37" cy="16.5" r="5" />
        <path d="M33 26h8v15.5a12 12 0 0 1-12 12h-5v-8h5a4 4 0 0 0 4-4z" />
      </g>
    </svg>
  )
}
