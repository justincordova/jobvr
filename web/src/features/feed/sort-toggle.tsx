import { ArrowDown, ArrowUp } from '@/components/icons'
import { Button } from '@/components/ui/button'
import type { Sort } from './search'

/** Jobs are always in posting order; this flips which end comes first. */
export function SortToggle({
  sort,
  onChange,
  className,
}: {
  sort: Sort
  onChange: (next: Sort) => void
  className?: string
}) {
  const newest = sort === 'newest'
  const Arrow = newest ? ArrowDown : ArrowUp
  return (
    <Button
      aria-label={newest ? 'Order: newest first' : 'Order: oldest first'}
      title={newest ? 'Show oldest first' : 'Show newest first'}
      onClick={() => onChange(newest ? 'oldest' : 'newest')}
      className={className}
    >
      <Arrow className="size-4 text-dim" />
      {newest ? 'Newest' : 'Oldest'}
    </Button>
  )
}
