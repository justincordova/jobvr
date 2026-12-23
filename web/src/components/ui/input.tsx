import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

const fieldClass =
  'w-full rounded-md border border-line-strong bg-panel px-3 py-2 text-sm text-fg pointer-coarse:text-base placeholder:text-faint transition-colors hover:border-faint focus-visible:border-accent focus-visible:outline-none disabled:opacity-50'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(fieldClass, 'h-9 pointer-coarse:h-11', className)} {...props} />
}
