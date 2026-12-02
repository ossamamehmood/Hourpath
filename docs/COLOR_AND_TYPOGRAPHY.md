# Colour and typography

## Brand palette

| Name | Hex | Role |
|---|---|---|
| Paper | `#F5F5F0` | Light ground |
| Ink | `#0B0C0A` | Type, route line, dark ground |
| Signal (lime) | `#C3EA3B` | "Now": live timers, the node, primary start action, final CTA band |
| Tide | `#2BB5A4` | Secondary accent (rare) |
| Stone | `#6D6F66` | Muted text |

Lime is deliberately rare. It always means *live* or *start*. Text never sits in lime except dark ink on a lime fill.

Full ramps and semantic tokens (light and dark) are in `src/app/globals.css`. Dark mode has its own chosen steps, not an automatic inversion.

## Data palette (validated)

Categorical colours for projects and charts, in fixed order (never cycled):

| Slot | Light | Dark | Name |
|---|---|---|---|
| 1 | `#7FA313` | `#88AC15` | Lime |
| 2 | `#2F74D8` | `#4A88EA` | Blue |
| 3 | `#CF8516` | `#CC8A1C` | Amber |
| 4 | `#0F9384` | `#1C9C8C` | Teal |
| 5 | `#D4512F` | `#DD5636` | Coral |
| 6 | `#9A5FD0` | `#9D6CD6` | Violet |

Billable = slot 1; non-billable = neutral ink (`#B9BAB0` light, `#4D4F48` dark).

Validated with the dataviz six-check validator:

- **Light** (surface `#FFFFFF`): lightness band PASS, chroma PASS, CVD separation PASS (worst adjacent ΔE 12.2), normal-vision floor PASS (22.2). Contrast WARN for lime and amber (below 3:1), so every chart ships with visible labels and a table view.
- **Dark** (surface `#131411`): all checks PASS, including contrast.

The first candidate palette (derived from the brand accents) **failed** on lightness and on blue/violet separation for colour-blind readers; the order and steps above are the fix.

## Typography

| Role | Typeface | Notes |
|---|---|---|
| Display | **Bricolage Grotesque** (variable, optical size axis), self-hosted, SIL OFL | Headlines and wordmark. Weight 600–650, tracking −0.035 to −0.055em, line-height 0.9–1.0 at large sizes |
| Text and UI | **Geist Sans** | Body 15–17px, line-height 1.6–1.7 |
| Time | **Geist Mono**, tabular figures | Clocks, timestamps and time stops only. Not for labels |

### Scale (marketing)

| Token | Size |
|---|---|
| Hero | clamp(3.4rem, 9.5vw, 8.6rem) |
| Section heading | clamp(2.3rem, 5vw, 4.2rem) |
| Lede | 17px |
| Body | 15–16px |
| Caption | 13px |

### Scale (app)

Page title 28–32px display, panel title 15px semibold, body 14px, captions 12–13px. Numbers use `tabular-nums` everywhere.

Line length is capped near 34rem for prose (about 65–75 characters).
