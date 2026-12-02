# Visual reference analysis

Studied live at 1440×900 in a browser on December 2, 2026, by reading computed styles, loaded fonts, CSS variables and scripts, and by capturing screenshots while scrolling.

## LeadPure (leadpureai.vercel.app)

| Aspect | Observation |
|---|---|
| Canvas | Near-black `#07080F`, text `#F8FAFC`. |
| Type | Space Grotesk 700 for headlines (36–72px, tracking about −0.035em), Plus Jakarta Sans for body, JetBrains Mono for data. |
| Surfaces | "Glossy" glass cards: `#FFFFFF0B` fill, `#FFFFFF17` border, layered inset highlights and a violet glow on hover (`#5A5CFF`). |
| Colour | Violet-to-blue gradient ribbons sweeping behind sections; small status colours inside product UI. |
| Motion | Custom easings (`cubic-bezier(.23,1,.32,1)` out, `(.77,0,.175,1)` in-out). Huge outlined words drifting behind the hero. No GSAP or Lenis detected. |
| Structure | Hero with an interactive verifier, proof section, preview, comparison table, FAQ, CTA. |
| Strengths | Product shown immediately and interactively; consistent easing; restrained palette inside the UI. |
| Weak spots | Ribbons and outlined background words compete with the content; glow on every card flattens hierarchy. |

## Minimsam (minimsam.vercel.app)

| Aspect | Observation |
|---|---|
| Canvas | `#050505` with a faint dot grid. |
| Type | Space Grotesk and Inter. Hero 96px, tracking −1.92px, letter-by-letter animated word. |
| Colour | Blue-violet gradient pill shapes as large decorative forms. |
| Motion | Lenis smooth scrolling. Scroll-linked text fill ("We don't just design screens. We build systems that work."). Marquee bands of keywords. Accordions for services. |
| Structure | Marquees, hero, who we are, why us with comparison, services, process steps, FAQ, philosophy, CTA, footer. Long page (about 11,000px). |
| Strengths | Confident type scale, scroll-linked text, smooth scroll feel. |
| Weak spots | Decorative shapes unrelated to the content; long sections with similar rhythm; some all-caps marquee noise. |

## What both do well (kept, in HourPath's own form)

- Very large, tightly tracked display type as the main visual.
- Motion tied to scroll rather than timed entrances only.
- Product UI shown early.
- Smooth scrolling on desktop.

## What HourPath does differently

| Reference pattern | HourPath decision | Why |
|---|---|---|
| Dark canvas + violet/blue gradients | Warm paper canvas, ink type, one lime "now" colour | Distinct from both references and from competitors; reads as calm and trustworthy, not as surveillance. |
| Space Grotesk headlines | Bricolage Grotesque with optical sizing | Same confidence with more character at large sizes; not shared with either reference. |
| Decorative ribbons, pills, outlined words | **The route**: one ink line that continues the logo's stem and runs down the page as a timeline of an agency's day | Decoration that carries meaning: time moving through projects. |
| Generic section order | Sections are stops in a working day (09:00, 09:02, 11:40, 14:15, Friday 16:00, Friday 16:30) | Storytelling that explains the product in the order people use it. |
| Static product shots | Working demos: a timer you can run, a client link you can configure, a week you can approve | Visitors understand the product by using it. |
| Glow on every card | Shadows only on product fragments; prose sections stay flat | Hierarchy: the product is the hero of each stop. |

## Responsive behaviour

The route is desktop-only; on phones each stop's time label sits above its heading so the day structure survives. Demos reflow to a single column. Verified at 390px with no horizontal overflow (an overflow bug was found and fixed during this review).
