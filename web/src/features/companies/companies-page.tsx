import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Buildings,
  Check,
  ExternalLink,
  Ellipsis,
  Plus,
  Search,
  Sparkle,
  Trash2,
} from '@/components/icons'
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { CompanyMark } from '@/components/company-mark'
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/page'
import { useToast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { api, queryKeys, unwrap } from '@/lib/api'
import { cn } from '@/lib/cn'
import { companiesQuery, pendingDeletes } from '@/lib/companies-query'
import { safeHref, shortAge } from '@/lib/format'
import { TIER_BADGE } from '@/lib/tier-style'
import { type Company, TIERS, type Tier } from '@/lib/types'

type CompanyPatch = { tier: Tier } | { autoTier: true }

/** How jobvr keeps up with a company, in plain words. */
type Watch = 'direct' | 'lists' | 'trouble' | 'paused'

/** `trackedTiers` null: settings still loading, so nothing shows as paused yet. */
const watchOf = (c: Company, trackedTiers: ReadonlySet<string> | null): Watch =>
  c.status === 'needs_review' || (c.health?.consecutiveFailures ?? 0) > 0
    ? 'trouble'
    : c.status === 'manual_only' || c.ats === 'other' || !c.slug || !c.track
      ? 'lists'
      : !trackedTiers || trackedTiers.has(c.tier)
        ? 'direct'
        : 'paused'

const WATCH: Record<Watch, { label: string; dot: string; hint: (c: Company) => string }> = {
  direct: {
    label: 'Checked directly',
    dot: 'bg-go',
    hint: () => 'Its job board is checked on every poll.',
  },
  lists: {
    label: 'Via job lists',
    dot: 'bg-info',
    hint: () =>
      "jobvr can't read its careers site, so its jobs come from the new-grad lists (SimplifyJobs and others).",
  },
  trouble: {
    label: 'Having trouble',
    dot: 'bg-warn',
    hint: (c) =>
      `Its job board stopped answering${c.health?.lastError ? ` (${c.health.lastError})` : ''}. jobvr is looking for a new one; after 3 days it falls back to the job lists.`,
  },
  paused: {
    label: 'Paused',
    dot: 'bg-line-strong',
    hint: (c) => `${c.tier} tier isn’t in Tiers to track (Settings), so it isn’t checked.`,
  },
}

const tierHint = (c: Company, model: string | null | undefined) =>
  c.tierSource === 'auto'
    ? `Rated by AI: ${c.tierReason ?? ''}`
    : c.tierSource === 'manual'
      ? 'Picked by you'
      : c.tierSource === 'seed'
        ? 'From the starter list'
        : model
          ? 'Not rated yet: it will be within a few minutes'
          : 'Not rated: automatic rating needs an OpenAI key'

function useCompanyMutations() {
  const qc = useQueryClient()
  const toast = useToast()
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.companies })
    void qc.invalidateQueries({ queryKey: queryKeys.allJobs })
    void qc.invalidateQueries({ queryKey: queryKeys.postings })
  }
  const patch = useMutation({
    mutationFn: ({ id, json }: { id: string; json: CompanyPatch }) =>
      unwrap(api.api.companies[':id'].$patch({ param: { id }, json })),
    onMutate: async ({ id, json }) => {
      await qc.cancelQueries({ queryKey: queryKeys.companies })
      if (!('tier' in json)) return { was: undefined }
      const was = qc.getQueryData<Company[]>(queryKeys.companies)?.find((c) => c.id === id)
      qc.setQueryData<Company[]>(queryKeys.companies, (list) =>
        list?.map((c) =>
          c.id === id ? { ...c, tier: json.tier, tierSource: 'manual', tierReason: null } : c,
        ),
      )
      return { was }
    },
    onSuccess: (company, { json }) =>
      toast(
        'tier' in json
          ? `${company.name} is now ${company.tier}`
          : company.tierSource === 'auto'
            ? `${company.name}: rated ${company.tier} by AI`
            : `${company.name} will be rated shortly`,
      ),
    onError: (err, { id, json }, ctx) => {
      // Only this company goes back, and only if no later pick replaced this one
      const was = ctx?.was
      if (was && 'tier' in json) {
        qc.setQueryData<Company[]>(queryKeys.companies, (list) =>
          list?.map((c) =>
            c.id === id && c.tier === json.tier && c.tierSource === 'manual' ? was : c,
          ),
        )
      }
      toast.error(err.message)
    },
    onSettled: invalidate,
  })
  const remove = useMutation({
    // keepalive: the Undo window can end with the page closing, which cancels a plain fetch
    mutationFn: (id: string) =>
      unwrap(api.api.companies[':id'].$delete({ param: { id } }, { init: { keepalive: true } })),
    onError: (err) => toast.error(err.message),
    onSettled: (_d, _e, id) => {
      pendingDeletes.delete(id)
      invalidate()
    },
  })

  /** Hides the row now; the delete only runs if Undo isn't pressed. */
  const removeWithUndo = async (company: Company) => {
    await qc.cancelQueries({ queryKey: queryKeys.companies })
    const prev = qc.getQueryData<Company[]>(queryKeys.companies) ?? []
    const index = prev.findIndex((c) => c.id === company.id)
    pendingDeletes.add(company.id)
    qc.setQueryData<Company[]>(queryKeys.companies, (list) =>
      list?.filter((c) => c.id !== company.id),
    )
    toast.undoable(`Removed ${company.name}`, {
      undo: () => {
        pendingDeletes.delete(company.id)
        qc.setQueryData<Company[]>(queryKeys.companies, (list) =>
          !list || list.some((c) => c.id === company.id)
            ? list
            : [...list.slice(0, index), company, ...list.slice(index)],
        )
      },
      commit: () => remove.mutate(company.id),
    })
  }
  return { patch, removeWithUndo, invalidate }
}

/** One field: a careers link or a name. jobvr finds the board and rates the tier. */
function AddDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const { invalidate } = useCompanyMutations()
  const [error, setError] = useState<string | null>(null)
  const add = useMutation({
    mutationFn: (query: string) => unwrap(api.api.companies.add.$post({ json: { query } })),
    onSuccess: (c) => {
      // The server hands back the existing company when it's one already listed (another name)
      const existing = qc.getQueryData<Company[]>(queryKeys.companies)?.some((x) => x.id === c.id)
      invalidate()
      toast(
        existing
          ? `Already listed as ${c.name}`
          : c.ats === 'other'
            ? `${c.name} added: no job board found, so its jobs come from the job lists`
            : `${c.name} added`,
      )
      setError(null)
      onOpenChange(false)
    },
    onError: (err) => setError(err.message),
  })
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    add.mutate(String(new FormData(e.currentTarget).get('query') ?? '').trim())
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setError(null)
        onOpenChange(o)
      }}
    >
      <DialogContent
        title="Add a company"
        description="Paste its careers page or type its name. jobvr finds its job board and rates its tier."
      >
        <form onSubmit={submit} className="space-y-4">
          <Input
            name="query"
            required
            autoFocus
            autoComplete="off"
            aria-label="Careers link or company name"
            placeholder="https://jobs.lever.co/acme or Acme"
          />
          {error && <p className="animate-fade-in text-sm text-stop">{error}</p>}
          <div className="flex items-center justify-end gap-2">
            {add.isPending && (
              <span className="mr-auto animate-fade-in text-sm text-dim">
                Looking for its job board…
              </span>
            )}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" pending={add.isPending}>
              Add
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SkeletonTable() {
  return (
    <tbody aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <tr key={i} className="border-b border-line/60" style={{ opacity: 1 - i * 0.1 }}>
          <td className="px-4 py-3">
            <Skeleton className="h-4 w-32" />
          </td>
          <td className="px-2 py-3">
            <Skeleton className="h-5 w-16" />
          </td>
          <td className="hidden px-2 py-3 sm:table-cell">
            <Skeleton className="h-4 w-10" />
          </td>
          <td className="hidden px-2 py-3 sm:table-cell">
            <Skeleton className="h-4 w-12" />
          </td>
          <td className="px-2 py-3">
            <Skeleton className="h-4 w-24" />
          </td>
          <td />
        </tr>
      ))}
    </tbody>
  )
}

function RowMenu({
  c,
  onTier,
  onAuto,
  onRemove,
}: {
  c: Company
  onTier: (t: Tier) => void
  onAuto: () => void
  onRemove: () => void
}) {
  const careers = c.careersUrl ? safeHref(c.careersUrl) : undefined
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={`Options for ${c.name}`}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-48">
        <DropdownMenuLabel>Tier</DropdownMenuLabel>
        {TIERS.map((t) => {
          // Waiting for the AI, its letter is a placeholder: picking it locks it in
          const current = c.tierSource !== 'pending' && t === c.tier
          return (
            <DropdownMenuItem
              key={t}
              role="menuitemradio"
              aria-checked={current}
              onSelect={() => !current && onTier(t)}
            >
              <Check className={cn(current ? 'opacity-100' : 'opacity-0')} /> {t}
            </DropdownMenuItem>
          )
        })}
        {c.tierSource === 'manual' && (
          <DropdownMenuItem onSelect={onAuto}>
            <Sparkle /> Let jobvr rate it
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {careers && (
          <DropdownMenuItem asChild>
            <a href={careers} target="_blank" rel="noreferrer">
              <ExternalLink /> Careers page
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className="text-stop data-[highlighted]:bg-stop/10" onSelect={onRemove}>
          <Trash2 className="!text-stop" /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function CompaniesPage() {
  const companies = useQuery(companiesQuery)
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.api.settings.$get()),
  })
  const { patch, removeWithUndo } = useCompanyMutations()
  const [filter, setFilter] = useState('')
  const [adding, setAdding] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  // "/" jumps to search, like most list UIs
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== '/' || target.closest('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tiersToTrack = settings.data?.settings.tiersToTrack
  const tracked = useMemo(
    () => (tiersToTrack ? new Set<string>(tiersToTrack) : null),
    [tiersToTrack],
  )
  const model = settings.data?.tierModel

  const all = companies.data ?? []
  const q = filter.trim().toLowerCase()
  // "a tier" or "tier a" finds a tier; a lone letter is part of a name
  const tierQuery = /^(?:tier\s+([sabcd])|([sabcd])\s+tier)$/.exec(q)
  const tierWanted = (tierQuery?.[1] ?? tierQuery?.[2])?.toUpperCase()
  const rows = all.filter((c) =>
    tierWanted
      ? c.tier === tierWanted && c.tierSource !== 'pending'
      : !q || [c.name, c.city].some((v) => v?.toLowerCase().includes(q)),
  )

  return (
    <section>
      <PageHeader
        title="Companies"
        description={
          companies.data
            ? `${all.length} companies. New ones are found and rated automatically.`
            : 'New companies are found and rated automatically.'
        }
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus /> Add
          </Button>
        }
      />

      <div className="relative mb-4 w-full sm:w-72">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
        <Input
          ref={searchRef}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setFilter('')
              e.currentTarget.blur()
            }
          }}
          placeholder="Search companies"
          aria-label="Search companies"
          className="pr-9 pl-9"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1.5 font-mono text-[0.65rem] text-faint pointer-fine:block">
          /
        </kbd>
      </div>
      {/* Phones show only the status dots, so say what they mean */}
      <ul className="-mt-1 mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-faint sm:hidden">
        {Object.values(WATCH).map((w) => (
          <li key={w.label} className="flex items-center gap-1.5">
            <span className={cn('size-2 rounded-full', w.dot)} />
            {w.label}
          </li>
        ))}
      </ul>

      {companies.isError && !companies.data ? (
        <ErrorState
          error={companies.error}
          onRetry={() => companies.refetch()}
          retrying={companies.isFetching}
        />
      ) : companies.data && rows.length === 0 ? (
        <EmptyState
          icon={Buildings}
          title={all.length === 0 ? 'No companies yet' : 'No matches'}
          body={
            all.length === 0
              ? 'Companies show up here as jobvr finds them on the new-grad lists.'
              : `Nothing matches “${filter.trim()}”.`
          }
          action={
            all.length === 0 ? (
              <Button size="sm" onClick={() => setAdding(true)}>
                <Plus /> Add company
              </Button>
            ) : (
              <Button size="sm" onClick={() => setFilter('')}>
                Show all companies
              </Button>
            )
          }
        />
      ) : (
        <div className="card relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-faint">
                <th className="px-4 py-2.5 font-medium">Company</th>
                <th className="w-px px-2 py-2.5 font-medium">Tier</th>
                <th
                  className="hidden px-2 py-2.5 font-medium sm:table-cell"
                  title="Matching roles in the last 30 days"
                >
                  Roles, 30 days
                </th>
                <th className="hidden px-2 py-2.5 font-medium sm:table-cell">Newest</th>
                <th className="w-px px-2 py-2.5 font-medium sm:w-auto">
                  <span className="sr-only sm:not-sr-only">Status</span>
                </th>
                <th className="w-10 px-2 py-2.5">
                  <span className="sr-only">Options</span>
                </th>
              </tr>
            </thead>
            {!companies.data ? (
              <SkeletonTable />
            ) : (
              <tbody>
                {rows.map((c) => {
                  const watch = WATCH[watchOf(c, tracked)]
                  const place = [c.city, c.state].filter(Boolean).join(', ')
                  return (
                    <tr
                      key={c.id}
                      className="border-b border-line/60 transition-colors duration-100 last:border-0 hover:bg-ground"
                    >
                      <td className="max-w-0 px-4 py-2.5 sm:w-[45%]">
                        <div className="flex items-center gap-3">
                          <CompanyMark name={c.name} className="size-8 text-sm" />
                          <div className="min-w-0">
                            <p className="font-medium break-words max-sm:line-clamp-2 sm:truncate">
                              {c.name}
                            </p>
                            {(c.tierReason || place) && (
                              <p className="truncate text-xs text-faint">{c.tierReason ?? place}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <span
                          title={tierHint(c, model)}
                          className={cn(
                            'inline-flex h-6 min-w-6 items-center justify-center gap-1 rounded-sm px-1 text-xs leading-none font-semibold ',
                            c.tierSource === 'pending'
                              ? 'bg-raised text-faint'
                              : TIER_BADGE[c.tier],
                          )}
                        >
                          {/* Unrated: its placeholder letter isn't a grade */}
                          {c.tierSource === 'pending' ? (
                            <>
                              <span aria-hidden>?</span>
                              <span className="sr-only">Not rated yet</span>
                            </>
                          ) : (
                            <>
                              {c.tier}
                              {c.tierSource === 'auto' && (
                                <>
                                  <Sparkle aria-hidden className="size-3 opacity-60" />
                                  <span className="sr-only">, rated by AI</span>
                                </>
                              )}
                            </>
                          )}
                        </span>
                      </td>
                      <td className="hidden px-2 py-2.5 tabular-nums sm:table-cell">
                        <span className={c.stats.roles30d > 0 ? 'text-fg' : 'text-faint'}>
                          {c.stats.roles30d}
                        </span>
                      </td>
                      <td className="hidden px-2 py-2.5 text-dim tabular-nums sm:table-cell">
                        {c.stats.lastRoleAt ? shortAge(c.stats.lastRoleAt) : 'never'}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <span
                          title={watch.hint(c)}
                          className="inline-flex items-center gap-2 text-sm text-dim"
                        >
                          <span className={cn('size-2 shrink-0 rounded-full', watch.dot)} />
                          <span className="sr-only sm:not-sr-only">{watch.label}</span>
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <RowMenu
                          c={c}
                          onTier={(tier) => patch.mutate({ id: c.id, json: { tier } })}
                          onAuto={() => patch.mutate({ id: c.id, json: { autoTier: true } })}
                          onRemove={() => void removeWithUndo(c)}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            )}
          </table>
        </div>
      )}

      <AddDialog open={adding} onOpenChange={setAdding} />
    </section>
  )
}
