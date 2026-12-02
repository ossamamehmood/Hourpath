# Design system

Source of truth: `src/app/globals.css` (tokens) and `src/components/ui/*` (components).

## Tokens

| Group | Tokens |
|---|---|
| Surfaces | `bg`, `raised`, `sunken`, `inverse` |
| Text | `fg`, `muted`, `subtle`, `on-inverse` |
| Lines | `line` (9% ink), `line-strong` (18% ink) |
| Accent | `accent` (lime fill), `accent-fg` (ink on lime), `accent-text` (dark lime for text on light), `accent-soft` |
| Status | `danger`, `warning`, `success` (+ `-soft` backgrounds). Reserved: never used as data colours |
| Data | `chart-1…6`, `chart-billable`, `chart-nonbillable`, `chart-grid` |
| Focus | `focus` (blue, distinct from lime) |
| Radius | xs 4, sm 6, md 10, lg 14, xl 20, 2xl 28. Controls 10, panels 16, product frames 22 |
| Shadow | `shadow-1` (resting), `shadow-2` (raised), `shadow-3` (overlays) |
| Motion | `--ease-out` (0.16,1,0.3,1), `--ease-in-out`, `--ease-spring`; durations 120/220/420/800ms |
| Breakpoints | Tailwind defaults + `xs` 30rem |
| Layout | App content max 1240px; marketing container 1280px with a 104px route gutter on md+ |

Light and dark themes switch via `data-theme` on `<html>`, set before paint by an inline script (no flash). Any element can force a theme with `data-theme="dark"` (used for ink sections).

## Components

| Component | File | Notes |
|---|---|---|
| Button, SubmitButton, ButtonLink | `ui/button.tsx`, `ui/button-styles.ts` | primary, accent, secondary, ghost, danger, link; sm/md/lg/icon; loading state |
| Field, Input, Textarea, Select, Checkbox, Switch | `ui/field.tsx` | Label, hint, optional marker, error with `aria-describedby` |
| ActionForm | `ui/form.tsx` | Server-action forms; keeps values on error; field errors; toast on success |
| Dialog | `ui/dialog.tsx` | Native `<dialog>`: focus trap, Escape, inert background |
| Menu, MenuItem | `ui/menu.tsx` | Arrow keys, Escape, outside click |
| Toast | `ui/toast.tsx` | Polite/alert live regions, spring motion, reduced-motion aware |
| Panel, PanelHeader, PageHeader | `ui/misc.tsx` | |
| Badge, ProjectDot, Avatar | `ui/misc.tsx` | Avatar tints are deterministic per name |
| Table, Th, Td | `ui/misc.tsx` | |
| EmptyState, Skeleton, Spinner | `ui/misc.tsx`, `ui/spinner.tsx` | Empty states always say what to do next |
| Progress, Stat, Kbd | `ui/misc.tsx` | |
| DailyBars, BillableSplit | `app/charts.tsx` | Hover tooltip, keyboard focus, legend, table view |
| ThemeToggle | `theme.tsx` | Light / dark / system |

App-level patterns: `TimerBar`, `MiniTimer`, `ProjectPicker` (combobox), `EntryForm`, `EntriesList`, `DialogButton`, `ArchiveButton`.

States covered: loading (`loading.tsx` skeletons), error (`error.tsx` with digest), not found, empty, pending buttons, offline timer ("Syncing").

## Accessibility checklist

- Visible focus ring (`--focus`, 2px, offset 2px) on all interactive elements.
- Skip link to `#main`.
- Every input has a label; errors are announced (`role="alert"`) and linked.
- Colour is never the only signal: billable has a label, status badges have text, live dots have `aria-label`.
- Charts: legend, focusable bars with labels, and a "Show as table" view.
- `prefers-reduced-motion` turns off smooth scroll, scroll scrubs and entrance motion.
- Contrast: body text ≥ 4.5:1 on paper and ink; lime is never used for text on light backgrounds.

## Rules

1. Lime means live or start. Nothing else.
2. One radius family per level: controls 10, panels 16, product frames 22.
3. Numbers are tabular.
4. No new colours outside the tokens; data colours follow the fixed order.
5. Copy is sentence case; buttons say what happens ("Create project", not "Submit").
