# Brand assets

| Asset | Path | Format |
|---|---|---|
| Symbol, dark on light | `public/brand/symbol-dark-on-light.svg` | SVG |
| Symbol, light on dark | `public/brand/symbol-light-on-dark.svg` | SVG |
| Symbol, mono black | `public/brand/symbol-mono-black.svg` | SVG |
| Symbol, mono white | `public/brand/symbol-mono-white.svg` | SVG |
| App icon (ink) | `public/brand/app-icon.svg`, `app-icon-192.png`, `app-icon-512.png` | SVG, PNG |
| App icon (lime) | `public/brand/app-icon-signal.svg` | SVG |
| Favicon | `src/app/favicon.ico` (16/32/48), `src/app/icon.svg` | ICO, SVG |
| Apple touch icon | `src/app/apple-icon.png` (180×180) | PNG |
| Social / Open Graph image | `public/og.png` (1200×630) | PNG |
| Web manifest | `src/app/manifest.ts` | JSON |
| Logo component | `src/components/brand/logo.tsx` | React |
| Display font | `src/fonts/BricolageGrotesque-opsz.woff2` | WOFF2 (SIL OFL) |

All assets are generated from the same path data, so they stay identical. To regenerate PNGs after changing the SVG:

```bash
rsvg-convert -w 512 -h 512 public/brand/app-icon.svg -o public/brand/app-icon-512.png
rsvg-convert -w 192 -h 192 public/brand/app-icon.svg -o public/brand/app-icon-192.png
rsvg-convert -w 180 -h 180 public/brand/app-icon.svg -o src/app/apple-icon.png
convert public/brand/app-icon-512.png -define icon:auto-resize=48,32,16 src/app/favicon.ico
```
