# Motion design guidelines

## Principle

Motion explains time. Every animation should show something moving forward, arriving, or being recorded. One orchestrated load moment, scroll that draws the route, and responses to what people do. No decorative fade-in on every block.

## Tools

| Tool | Used for | Why |
|---|---|---|
| **GSAP + ScrollTrigger** | The route drawing with scroll; scattered fragments falling into line | Precise scrubbed timelines |
| **Motion for React** | Hero load sequence, timer UI, toasts, list insertions, in-view demo reveals | Declarative, React-friendly, spring physics |
| **Lenis** | Smooth scrolling on desktop pointers | Synced to GSAP's ticker so scrubs stay exact |
| CSS | Hover/press states, skeletons, live dot pulse | Cheapest option |

GSAP, ScrollTrigger and Lenis are loaded dynamically in effects, so they never block first paint. No WebGL.

## Signature moments

1. **Hero load** (about 1.6s): headline words rise out of masks (70ms stagger, 1.05s, ease-out), the product card lifts in, the timer's progress line fills, today's sessions draw left to right, and the clock starts ticking.
2. **The route**: an ink line continuing the logo's stem is scrubbed from 0 to 100% height across the page. The lime node is sticky at 56% of the viewport, so it rides the line. Stops fill in ink when the route reaches them. A difference blend keeps the line visible over ink sections.
3. **Time scatters**: five fragments (a spreadsheet, a message, a calendar block…) start scattered and rotated, then settle onto a line as you scroll, and each gains a precise duration.
4. **Demos react**: the timer runs, entries spring into the list, switching toggles updates the client preview, approving a week locks it.

## Tokens

| Token | Value | Use |
|---|---|---|
| ease-out | `cubic-bezier(0.16, 1, 0.3, 1)` | Entrances, reveals, bars |
| ease-in-out | `cubic-bezier(0.65, 0, 0.35, 1)` | Loops (live dot) |
| spring | stiffness 380–420, damping 32–34 | Lists, toasts |
| dur-1/2/3/4 | 120 / 220 / 420 / 800ms | Press / hover / UI change / reveal |

## Performance rules

- Animate `transform` and `opacity` only (bars use `scaleX`/`scaleY`, the route uses `scaleY`).
- One scroll listener (Lenis → ScrollTrigger); no layout reads in scroll handlers.
- Tickers (demo clocks, team timers) only run while in view.
- Hero card tilt responds to mouse pointers only, with springs.

## Accessibility

- `prefers-reduced-motion`: no smooth scroll, no scrubs (the route renders fully drawn), no entrance motion, counters jump to final values.
- Touch devices: no Lenis, no tilt.
- Nothing essential depends on animation; all content is in the DOM from the first render.
