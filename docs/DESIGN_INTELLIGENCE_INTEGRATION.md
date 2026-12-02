# Design Intelligence integration

**Status: not executed. The repository could not be accessed from the build environment.**

The brief names `github.com/ossamamehmood/Design-Intelligence` as the design authority and asks that its skills drive visual decisions. This document records honestly what happened.

## What was attempted

| Step | Result |
|---|---|
| Attach `ossamamehmood/Design-Intelligence` to the build session (read access) | **Denied** by the session's access policy. The repo is private and was not in the set of repositories the session may read. |
| Inspect the repository structure | Not possible without access. |
| Read skill documentation | Not possible. |
| Execute skills | Not possible. |

No skill from Design Intelligence was read, referenced in detail, or executed. Nothing in this project claims otherwise.

## What was used instead

Until the repository is available, design decisions were made with:

1. **The brief itself** (positioning, trust over surveillance, no clock or sparkle logos, motion as signature, premium quality bar).
2. **A visual study of LeadPure and Minimsam**, done live in a browser (see `VISUAL_REFERENCE_ANALYSIS.md`).
3. **Built-in design skills available in the session**:
   - *frontend-design*: used for the marketing design plan, including a review pass against common generated-design defaults. It caused two concrete changes: the hero moved off a near-black + acid-green treatment, and uppercase monospace labels were dropped on the marketing site.
   - *dataviz*: used for chart form choices and to **validate the data palette** with its six-check validator script (lightness band, chroma, CVD separation, normal-vision floor, contrast) in both light and dark mode. Results are in `COLOR_AND_TYPOGRAPHY.md`.

## How to plug Design Intelligence in

When access is granted (add the repo to the Claude GitHub connection, or make it readable to the session), the following are ready to receive its output:

| Area | Where it lives | What Design Intelligence should drive |
|---|---|---|
| Tokens | `src/app/globals.css` | Palette, type scale, radii, shadows, motion tokens |
| Components | `src/components/ui/*` | Buttons, fields, dialogs, menus, toasts, tables |
| Brand | `src/components/brand/logo.tsx`, `public/brand/*` | Symbol, wordmark, lockups |
| Marketing motion | `src/components/marketing/*` | Route system, hero sequence, section demos |
| QA | `docs/DESIGN_SYSTEM.md` checklist | Design critique and accessibility review |

Recommended next step: run the repository's brand, design-system and critique skills against the current build, record each skill used and what it changed in this file, and treat any conflicts as Design Intelligence winning.
