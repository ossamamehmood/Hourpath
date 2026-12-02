# Brand identity

## Core idea: the route

Time in an agency moves like a path: it starts, branches across clients and projects, and arrives somewhere. The identity is built from **one continuous ink line and one lime node**:

- the **line** is the work: a day, a project lane, a timeline;
- the **node** is *now*: the running timer, the present moment.

The same two elements form the logo, the page's spine on the website, the timer's progress bar and the auth screens' illustration.

## Elements

| Element | Description | Where |
|---|---|---|
| Symbol | A lowercase *h* drawn as a route; the right leg stops short and becomes the lime node | `public/brand/*.svg`, `LogoSymbol` |
| Wordmark | "hourpath" in lowercase, Bricolage Grotesque 650, tracking −0.045em | `Logo` component |
| Route line | 2px ink line that continues the logo's stem down the marketing page | `src/components/marketing/route.tsx` |
| Now node | Lime dot (`#C3EA3B`) with a soft halo; pulses only when something is live | Timer, team view, route |
| Stops | Times of day as section markers (09:02, Friday 16:30) in Geist Mono | Marketing site |
| Paper and ink | Warm paper `#F5F5F0` and ink `#0B0C0A` as the two grounds | Everywhere |

## Illustration and graphics

No stock illustration. Graphics are made from product data: lanes, bars, routes, nodes. If a graphic couldn't plausibly appear in the product, it doesn't appear in the brand.

## Photography

None planned. If used later: real workspaces, natural light, no staged "team high-five" imagery, nothing that implies watching people.

## Social media identity

- Avatar: app icon (ink tile, paper route, lime node).
- Cover/banner: paper ground, headline in Bricolage, the route entering from the right edge and ending on the node (see `public/og.png`).
- Post templates: one stat or one sentence, set large, plus the route. Lime only on the node.
- Never: neon gradients, fake dashboards with invented metrics, testimonials we don't have.

## Website identity

See `VISUAL_REFERENCE_ANALYSIS.md` and `MOTION_DESIGN_GUIDELINES.md`. Paper sections for prose, ink sections for client-facing moments, a lime band for the final call to action.
