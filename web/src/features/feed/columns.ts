/**
 * Shared by job rows and the list's column header so they line up. The columns depend on
 * the room the list has (its `@container`), not the window: Home's list is narrower.
 */
export const FEED_GRID =
  'grid items-center gap-x-3 grid-cols-[2.25rem_minmax(0,1fr)_1.5rem_2.5rem_auto] @5xl:grid-cols-[2.25rem_minmax(0,1fr)_10rem_13rem_1.5rem_2.5rem_8.75rem] @5xl:gap-x-4'
