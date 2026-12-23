import { ChevronDown, Layers, Search, SlidersHorizontal, X } from '@/components/icons'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { TierBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { cn } from '@/lib/cn'
import { TIER_FILTERS, type TierFilter } from '@/lib/types'
import { useWide } from '@/lib/use-media'
import { type Age, DEFAULT_AGE, defaultSort, type FeedSearch, type Sort } from './search'

const SORT_OPTIONS: { id: Sort; label: string }[] = [
  { id: 'best', label: 'Best' },
  { id: 'newest', label: 'Newest' },
]

const AGE_OPTIONS: { id: Age; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: '1h', label: '1h' },
  { id: '3d', label: '3 days' },
  { id: '1w', label: '1 week' },
]

export const SEARCH_INPUT_ID = 'feed-search'

/** Writes to the URL after a short pause, so typing doesn't refetch per key. */
function SearchField({
  value,
  onChange,
}: {
  value: string | undefined
  onChange: (q: string | undefined) => void
}) {
  const [text, setText] = useState(value ?? '')
  const [synced, setSynced] = useState(value)
  // Cleared or changed elsewhere (Back, "Clear filters"): follow it. Our own commit is
  // trimmed, so it must not overwrite the box ("software " would lose its space mid-word)
  if (value !== synced) {
    setSynced(value)
    if (value !== (text.trim() || undefined)) setText(value ?? '')
  }
  const timer = useRef<number | undefined>(undefined)
  // The latest one: a view or filter picked mid-pause must not be undone by the search landing
  const latest = useRef(onChange)
  useEffect(() => {
    latest.current = onChange
  })
  const commit = (next: string, delay: number) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => latest.current(next.trim() || undefined), delay)
  }
  // Leaving the page mid-pause must not navigate back to the search
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-72">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
      <Input
        id={SEARCH_INPUT_ID}
        type="search"
        value={text}
        aria-label="Search roles, companies and places"
        placeholder="Search jobs"
        title="Search titles, companies and places"
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value)
          commit(e.target.value, 200)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setText('')
            commit('', 0)
            e.currentTarget.blur()
          }
        }}
        className="h-9 pr-8 pl-9 pointer-coarse:h-11 [&::-webkit-search-cancel-button]:hidden"
      />
      {!text && (
        <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1 font-mono text-[0.65rem] text-faint pointer-fine:block">
          /
        </kbd>
      )}
      {text && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setText('')
            commit('', 0)
          }}
          className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded text-faint transition-colors after:absolute after:-inset-2 hover:text-fg"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

interface TierPickProps {
  selected: TierFilter[] | undefined
  onChange: (next: TierFilter[] | undefined) => void
}

/** The pick with one tier switched, in tier order; none picked is no filter. */
const toggled = (selected: TierFilter[], tier: TierFilter) => {
  const next = TIER_FILTERS.filter((t) => selected.includes(t) !== (t === tier))
  return next.length ? next : undefined
}

/** The tiers in one menu, which stays open while you pick. */
function TierMenu({ selected = [], onChange, fallback }: TierPickProps & { fallback: string }) {
  const active = selected.length > 0
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Tiers: ${active ? selected.join(', ') : fallback}`}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors hover:border-line-strong data-[state=open]:border-line-strong pointer-coarse:h-11',
            active
              ? 'border-accent/50 bg-accent-soft text-accent-text'
              : 'border-line bg-panel text-dim hover:text-fg',
          )}
        >
          {active ? (
            <span className="flex gap-1">
              {selected.map((t) => (
                <TierBadge key={t} tier={t} />
              ))}
            </span>
          ) : (
            <>
              <Layers className="size-4" />
              Tiers
            </>
          )}
          <ChevronDown className="size-3.5 opacity-70" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        <DropdownMenuLabel>Show tiers</DropdownMenuLabel>
        {TIER_FILTERS.map((t) => (
          <DropdownMenuCheckboxItem
            key={t}
            checked={selected.includes(t)}
            onCheckedChange={() => onChange(toggled(selected, t))}
          >
            <TierBadge tier={t} aria-hidden />
            {t === 'Unlisted' ? t : `${t} tier`}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!active}
          onSelect={() => onChange(undefined)}
          className="text-dim"
        >
          <X /> Clear: show {fallback}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same pick in the phone's sheet, as big as a thumb. */
function TierToggles({ selected = [], onChange }: TierPickProps) {
  return (
    <div role="group" aria-label="Tiers" className="grid grid-cols-3 gap-2">
      {TIER_FILTERS.map((t) => {
        const on = selected.includes(t)
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(toggled(selected, t))}
            className={cn(
              'flex h-12 items-center justify-center gap-2 rounded-lg border text-sm transition-colors',
              on
                ? 'border-accent bg-accent-soft font-medium text-fg'
                : 'border-line-strong text-dim hover:bg-raised',
            )}
          >
            <TierBadge tier={t} aria-hidden />
            <span className={cn(t !== 'Unlisted' && 'sr-only')}>{t}</span>
          </button>
        )
      })}
    </div>
  )
}

interface FilterBarProps {
  search: FeedSearch
  onChange: (next: Partial<FeedSearch>) => void
  /** How many jobs match, for the sheet's button. */
  total?: number
}

/**
 * Search, age, order (not in Applied) and tiers: one row on wide screens, search and a
 * Filters sheet on phones. Places, sources and companies are for search.
 */
export function FilterBar({ search, onChange, total }: FilterBarProps) {
  const wide = useWide()
  const [open, setOpen] = useState(false)
  const view = search.view ?? 'feed'
  const age = search.age ?? DEFAULT_AGE
  const sort = search.sort ?? defaultSort(search.view)
  const fallback = view === 'feed' ? 'tracked tiers' : 'all tiers'

  const ages = (
    <Segmented
      label="Age"
      value={age}
      options={AGE_OPTIONS}
      onChange={(a) => onChange({ age: a === DEFAULT_AGE ? undefined : a })}
      className={cn(!wide && FILL)}
    />
  )
  // Applied is always latest application first
  const order = view !== 'applied' && (
    <Segmented
      label="Order"
      value={sort}
      options={SORT_OPTIONS}
      onChange={(s) => onChange({ sort: s === defaultSort(search.view) ? undefined : s })}
      className={cn(!wide && FILL)}
    />
  )
  const searchField = <SearchField value={search.q} onChange={(q) => onChange({ q })} />

  if (wide) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {searchField}
        {ages}
        {order && (
          <span title="Best weighs freshness, a new-grad title, the company's tier and a named place; ties go to the newest">
            {order}
          </span>
        )}
        <TierMenu
          selected={search.tier}
          onChange={(tier) => onChange({ tier })}
          fallback={fallback}
        />
      </div>
    )
  }

  const active = [age !== DEFAULT_AGE, search.sort !== undefined, search.tier?.length].filter(
    Boolean,
  ).length
  return (
    <div className="flex items-center gap-2">
      {searchField}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={active ? `Filters, ${active} on` : 'Filters'}
        onClick={() => setOpen(true)}
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-panel px-3.5 text-sm font-medium transition-colors active:bg-raised"
      >
        <SlidersHorizontal className="size-4 text-dim" />
        Filters
        {active > 0 && (
          <span className="grid size-5 place-items-center rounded-full bg-accent text-xs leading-none font-semibold text-accent-ink">
            {active}
          </span>
        )}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Filters"
          footer={
            <div className="flex gap-2">
              <Button
                variant="ghost"
                disabled={active === 0}
                onClick={() => onChange({ age: undefined, sort: undefined, tier: undefined })}
              >
                Reset
              </Button>
              <Button variant="primary" className="flex-1" onClick={() => setOpen(false)}>
                {total === undefined
                  ? 'Show jobs'
                  : `Show ${total} ${total === 1 ? 'job' : 'jobs'}`}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            <SheetGroup title="Posted">{ages}</SheetGroup>
            {order && <SheetGroup title="Order">{order}</SheetGroup>}
            <SheetGroup title="Tiers" note={`None picked shows ${fallback}.`}>
              <TierToggles selected={search.tier} onChange={(tier) => onChange({ tier })} />
            </SheetGroup>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const FILL = 'flex [&>button]:flex-1 [&>button]:px-1'

function SheetGroup({
  title,
  note,
  children,
}: {
  title: string
  note?: string
  children: ReactNode
}) {
  return (
    <div>
      <p className="mb-2 flex items-baseline justify-between gap-3 text-sm font-semibold">
        {title}
        {note && <span className="text-xs font-normal text-faint">{note}</span>}
      </p>
      {children}
    </div>
  )
}
