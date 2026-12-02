# Logo guidelines

## Construction

Drawn on a 32-unit grid:

```
stem   M9 4.75 V27.25                                  stroke 3.5, round caps
arch   M9 17.25 c0-4.4 3.2-7.25 7.25-7.25 s7 2.85 7 7.25 v2.5   stroke 3.5, round caps
node   circle cx 23.25 cy 25.75 r 2.75                 fill lime
```

The gap between the end of the arch and the node (about 3.25 units) is part of the mark: "the next moment". Never close it.

## Versions

| File | Use |
|---|---|
| `public/brand/symbol-dark-on-light.svg` | Default on paper / light backgrounds |
| `public/brand/symbol-light-on-dark.svg` | On ink / dark backgrounds |
| `public/brand/symbol-mono-black.svg` | One-colour print, stamps, embossing |
| `public/brand/symbol-mono-white.svg` | One-colour on dark or photography |
| `public/brand/app-icon.svg` (+ 192/512 PNG) | App icon, social avatar, PWA |
| `public/brand/app-icon-signal.svg` | Alternative icon on lime |
| `src/app/favicon.ico`, `icon.svg`, `apple-icon.png` | Browser and device icons |
| `Logo` / `LogoSymbol` in `src/components/brand/logo.tsx` | Use these in code; they follow the current theme |

## Lockup

Symbol + "hourpath" wordmark, gap = 0.5 × symbol width, wordmark cap height aligned to the arch. Lowercase always.

## Clear space and size

- Clear space: the height of the arch (about 40% of the symbol) on every side.
- Minimum size: symbol 16px (favicon), lockup 96px wide.

## Don'ts

- Don't recolour the stem or arch with lime; lime is only the node.
- Don't add a clock face, stopwatch crown, checkmark or sparkle.
- Don't close the gap or connect the node to the arch.
- Don't use gradients, outlines, or drop shadows on the mark.
- Don't set the wordmark in capitals or another typeface.
