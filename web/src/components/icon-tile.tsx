import type { Icon } from '@/components/icons'
import { cn } from '@/lib/cn'

const TONES = {
  neutral: 'bg-[#7a7a8a]',
  accent: 'bg-[#6366e4]',
  info: 'bg-[#2f8cee]',
  go: 'bg-[#10a36f]',
  warn: 'bg-[#f09a1a]',
  stop: 'bg-[#ee5060]',
  plum: 'bg-[#a855dc]',
}
export type Tone = keyof typeof TONES

/** A white icon on a square of its own colour; always next to its label. */
export function IconTile({
  icon: Icon,
  tone = 'neutral',
  className,
}: {
  icon: Icon
  tone?: Tone
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md text-white [&_svg]:size-[55%]',
        TONES[tone],
        className,
      )}
    >
      <Icon weight="fill" />
    </span>
  )
}
