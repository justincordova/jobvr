import type { ReactNode } from 'react'
import { CloudOff, type Icon, RotateCw } from '@/components/icons'
import { IconTile, type Tone } from '@/components/icon-tile'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'

export function PageHeader({
  title,
  meta,
  description,
  actions,
}: {
  title: string
  meta?: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[1.625rem] leading-none font-semibold tracking-[-0.03em]">{title}</h1>
          {meta}
        </div>
        {description && <p className="mt-2 text-sm text-dim">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function EmptyState({
  icon,
  tone = 'accent',
  title,
  body,
  action,
}: {
  icon?: Icon
  tone?: Tone
  title: string
  body: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mt-6 flex animate-rise flex-col items-center px-6 py-16 text-center">
      {icon && <IconTile icon={icon} tone={tone} className="mb-4 size-11 rounded-xl" />}
      <p className="text-lg font-semibold tracking-[-0.015em]">{title}</p>
      <p className="mx-auto mt-1.5 max-w-sm text-sm text-dim">{body}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function ErrorState({
  error,
  onRetry,
  retrying,
  className,
}: {
  error: Error
  onRetry: () => void
  retrying?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        'mt-6 flex animate-rise items-start gap-3 rounded-xl border border-stop/40 bg-stop/5 px-5 py-5 text-sm',
        className,
      )}
    >
      <CloudOff className="mt-0.5 size-4 shrink-0 text-stop" />
      <div>
        <p className="font-medium text-stop">Couldn’t load this page</p>
        <p className="mt-1 text-dim">{error.message}</p>
        <Button size="sm" className="mt-4" onClick={onRetry} pending={retrying}>
          {!retrying && <RotateCw />} Retry
        </Button>
      </div>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-raised', className)} />
}
