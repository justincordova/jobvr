import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Fire } from '@/components/icons'
import { Skeleton } from '@/components/page'
import { cn } from '@/lib/cn'
import { TIER_DOT } from '@/lib/tier-style'
import type { AppliedStats, HeatDay } from './applied-stats'
import { Section } from './section'

const MIN_WEEKS = 12
/** Half a year: a longer one is mostly squares from before the search began. */
const SHOWN_WEEKS = 26
const CELL = 13
const MAX_CELL = 22
const GAP = 3
const DAY_LABEL_WIDTH = 28

const LEVEL_CLASS: Record<HeatDay['level'], string> = {
  0: 'bg-raised',
  1: 'bg-accent/30',
  2: 'bg-accent/55',
  3: 'bg-accent/80',
  4: 'bg-accent',
}

const DAY_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', '']

const longDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

const dayText = (d: HeatDay) =>
  `${d.count === 0 ? 'No applications' : `${d.count} applied`} on ${longDate(d.date)}`

/** "Nov" above the first week that starts a month (not on the first column, to avoid clipping). */
const monthLabels = (weeks: HeatDay[][]) =>
  weeks.map((week, i) => {
    const first = week.find((d) => d.date.endsWith('-01'))
    return first && i > 0
      ? new Date(`${first.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short' })
      : ''
  })

/** How many week columns fit the element's width. */
function useWeeksThatFit() {
  // A callback ref: the card renders nothing until the data loads, so measure when it appears
  const [el, ref] = useState<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ weeks: SHOWN_WEEKS, cell: CELL })
  useLayoutEffect(() => {
    if (!el) return
    // Fewer weeks on narrow screens; once they all fit, bigger squares fill the width
    const measure = () => {
      const room = el.clientWidth - DAY_LABEL_WIDTH + GAP
      const fit = Math.floor(room / (CELL + GAP))
      setSize(
        fit < SHOWN_WEEKS
          ? { weeks: Math.max(MIN_WEEKS, fit), cell: CELL }
          : { weeks: SHOWN_WEEKS, cell: Math.min(MAX_CELL, Math.floor(room / SHOWN_WEEKS) - GAP) },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return { ref, ...size }
}

function Stat({ value, label, note }: { value: string; label: string; note?: string }) {
  return (
    <div>
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="mt-1.5 text-xl leading-none tracking-[-0.025em] font-semibold">
        {value}
        {note && (
          <span className="ml-1.5 text-xs font-normal tracking-normal text-faint">{note}</span>
        )}
      </dd>
    </div>
  )
}

/** GitHub-style: one square per day, a tooltip on hover (or tap). */
function Heatmap({ weeks, cell }: { weeks: HeatDay[][]; cell: number }) {
  const months = monthLabels(weeks)
  const [tip, setTip] = useState<{ day: HeatDay; x: number; y: number } | null>(null)
  const show = (day: HeatDay, el: HTMLElement) => {
    const box = el.parentElement?.getBoundingClientRect()
    const square = el.getBoundingClientRect()
    if (!box) return
    // Kept inside the card at the first and last weeks
    const x = Math.min(Math.max(square.left - box.left + square.width / 2, 80), box.width - 80)
    setTip({ day, x, y: square.top - box.top })
  }
  // A tap elsewhere closes a tapped tooltip (touch has no mouse leave)
  const grid = useRef<HTMLDivElement>(null)
  const open = tip !== null
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!grid.current?.contains(e.target as Node)) setTip(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  const total = weeks.flat().reduce((n, d) => n + d.count, 0)
  const busy = weeks.flat().filter((d) => d.count > 0)
  return (
    <>
      <div
        ref={grid}
        role="img"
        aria-label={`Applications per day over the last ${weeks.length} weeks: ${total} in all`}
        onMouseLeave={() => setTip(null)}
        className="relative inline-grid grid-flow-col gap-[3px]"
        style={{
          gridTemplateRows: `auto repeat(7, ${cell}px)`,
          gridTemplateColumns: `${DAY_LABEL_WIDTH - GAP}px repeat(${weeks.length}, ${cell}px)`,
        }}
      >
        <span aria-hidden />
        {DAY_LABELS.map((d, i) => (
          <span
            key={i}
            aria-hidden
            className="text-[0.6875rem] text-faint"
            style={{ lineHeight: `${cell}px` }}
          >
            {d}
          </span>
        ))}
        {weeks.map((week, w) => (
          <WeekColumn
            key={week[0]?.date}
            week={week}
            month={months[w] ?? ''}
            active={tip?.day.date}
            onShow={show}
            onHide={() => setTip(null)}
          />
        ))}
        {tip && (
          <span
            role="tooltip"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-line-strong bg-panel px-2 py-1 text-xs whitespace-nowrap text-fg shadow-lg shadow-black/15"
            style={{ left: tip.x, top: tip.y - 6 }}
          >
            {dayText(tip.day)}
          </span>
        )}
      </div>
      {/* The squares are pointer-only; screen readers get the days that had any */}
      {busy.length > 0 && (
        <ul aria-label="Days with applications" className="sr-only">
          {busy.map((d) => (
            <li key={d.date}>{dayText(d)}</li>
          ))}
        </ul>
      )}
    </>
  )
}

function WeekColumn({
  week,
  month,
  active,
  onShow,
  onHide,
}: {
  week: HeatDay[]
  month: string
  active: string | undefined
  onShow: (day: HeatDay, el: HTMLElement) => void
  onHide: () => void
}) {
  return (
    <>
      <span
        aria-hidden
        className="h-4 overflow-visible text-[0.6875rem] leading-3 whitespace-nowrap text-faint"
      >
        {month}
      </span>
      {week.map((d) =>
        d.future ? (
          <span key={d.date} aria-hidden />
        ) : (
          <span
            key={d.date}
            aria-hidden
            onPointerEnter={(e) => e.pointerType === 'mouse' && onShow(d, e.currentTarget)}
            // A second tap on the same day closes it
            onClick={(e) => (active === d.date ? onHide() : onShow(d, e.currentTarget))}
            className={cn(
              'rounded-[3px] transition-shadow duration-100',
              LEVEL_CLASS[d.level],
              active === d.date && 'ring-2 ring-fg/70 ring-inset',
            )}
          />
        ),
      )}
    </>
  )
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** The streak and the pace, over a GitHub-style graph of the days behind them. */
export function Activity({ stats, failed }: { stats: AppliedStats | undefined; failed: boolean }) {
  const { ref, weeks, cell } = useWeeksThatFit()
  return (
    <Section title="Activity" icon={Fire} tone="stop" className="mt-3 lg:mt-4">
      {!stats ? (
        failed ? (
          <p className="text-sm text-dim">Couldn’t load your applications.</p>
        ) : (
          <Skeleton className="h-52" />
        )
      ) : stats.total === 0 ? (
        <p className="max-w-[46ch] text-sm text-dim">
          Mark a job applied and its day lights up here.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,39rem)] lg:items-center">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:max-lg:grid-cols-4">
              <div className="col-span-full">
                <dt className="text-xs text-faint">Total applied</dt>
                <dd className="mt-1.5 text-[2.75rem] leading-none font-semibold tracking-[-0.04em]">
                  {stats.total}
                </dd>
              </div>
              <Stat value={days(stats.streak)} label="Streak" />
              <Stat
                value={String(stats.today)}
                label="Today"
                note={`${stats.yesterday} yesterday`}
              />
              <Stat
                value={(stats.perDay ?? 0).toFixed((stats.perDay ?? 0) < 10 ? 1 : 0)}
                label="Daily average"
              />
              {stats.bestDay && (
                <Stat
                  value={String(stats.bestDay.count)}
                  label="Best day"
                  note={longDate(stats.bestDay.date)}
                />
              )}
              <div className="col-span-full">
                <dt className="text-xs text-faint">By tier</dt>
                <dd className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs">
                  {stats.tiers.map((t) => (
                    <span key={t.tier} className="flex items-center gap-1.5 text-dim">
                      <span aria-hidden className={cn('size-2 rounded-full', TIER_DOT[t.tier])} />
                      {t.tier}
                      <span className="font-medium text-fg">{t.count}</span>
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
            <div>
              <div ref={ref}>
                <Heatmap weeks={stats.weeks.slice(-weeks)} cell={cell} />
              </div>
              <p
                aria-hidden
                className="mt-3 flex items-center justify-end gap-1 text-[0.6875rem] text-faint"
              >
                Less
                {([0, 1, 2, 3, 4] as const).map((l) => (
                  <span key={l} className={cn('size-2.5 rounded-[3px]', LEVEL_CLASS[l])} />
                ))}
                More
              </p>
            </div>
          </div>
          {stats.undated > 0 && (
            <p className="mt-2 text-xs text-faint">
              {stats.undated} applied before jobvr kept dates; they count in the total only.
            </p>
          )}
        </>
      )}
    </Section>
  )
}
