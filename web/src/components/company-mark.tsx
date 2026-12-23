import type { CSSProperties } from 'react'
import { cn } from '@/lib/cn'
import { companyHue, companyInitial } from '@/lib/company'

/** A company's initial on a colour of its own, so a list can be scanned by employer. */
export function CompanyMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ '--hue': companyHue(name) } as CSSProperties}
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-lg bg-[light-dark(oklch(0.93_0.045_var(--hue)),oklch(0.31_0.06_var(--hue)))] text-[0.9375rem] leading-none font-semibold text-[light-dark(oklch(0.42_0.12_var(--hue)),oklch(0.86_0.08_var(--hue)))] select-none',
        className,
      )}
    >
      {companyInitial(name)}
    </span>
  )
}
