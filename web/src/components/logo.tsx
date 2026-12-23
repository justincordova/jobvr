/** The mark from favicon.svg without its tile: two rings and a beam that found something. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="8 8 48 48" className={className}>
      <path
        d="M52.47 30.93A20.5 20.5 0 1 1 37.99 12.4M43.25 34.39A11.5 11.5 0 1 1 32.4 20.51"
        fill="none"
        strokeWidth="5"
        strokeLinecap="round"
        className="stroke-fg"
      />
      <g
        strokeWidth="2"
        strokeLinejoin="round"
        className="fill-[light-dark(#10a36f,#4ade97)] stroke-[light-dark(#10a36f,#4ade97)]"
      >
        <path d="M32 32 45.24 14.43A22 22 0 0 1 52.25 23.4z" />
        <circle cx="32" cy="32" r="3.75" />
      </g>
    </svg>
  )
}
