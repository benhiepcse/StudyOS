<!-- meniscus:rules -->
# Liquid glass rules (Meniscus)
Every glass surface in this project follows these rules.

## The five non-negotiables
A surface is liquid glass only if all five hold. If one is missing it is ordinary glassmorphism.

1. **The backdrop bends at the edge.** Inside a band along the silhouette (the *bezel*) the scene behind is displaced and magnified, as if seen through thick rounded glass; the centre stays nearly undistorted. Blur alone is not liquid glass. Test: put straight lines (a grid, a horizon, text) behind it — they must visibly curve inside the bezel.
2. **A thin specular rim traces the silhouette.** About 1 px, brightest facing the key light (top-left), a dimmer counter-light on the opposite side (bottom-right), faint on the flanks.
3. **There is something to bend.** Glass floats over a detailed, colourful backdrop (photo, wallpaper with edges, content scrolling underneath). On a flat solid colour it can only show its rim.
4. **Content on glass is flat.** Labels, icons and child controls sit above the optics, are never refracted, and are drawn at full contrast. Children of a glass body do not get their own glass (no lens on a lens).
5. **Shapes are continuous.** Capsules, circles and squircles (continuous corners); nested radii are concentric.

## Colour tokens
| Token | Light | Dark |
|---|---|---|
| Glass fill — lens | `rgba(255,255,255,.06)` | `rgba(18,18,24,.14)` |
| Glass fill — regular | `rgba(255,255,255,.15)` | `rgba(18,18,24,.30)` |
| Glass fill — frost | `rgba(255,255,255,.28)` | `rgba(18,18,24,.40)` |
| Glass fill — tint | accent tint (below) | accent tint (below) |
| Glass fill — rim | `rgba(255,255,255,.08)` | `rgba(18,18,24,.22)` |
| Flat inside glass: child / chip or selected row / trough (search, input) | `rgba(255,255,255,.34)` / `rgba(255,255,255,.52)` / `rgba(29,29,31,.07)` | `rgba(255,255,255,.10)` / `rgba(255,255,255,.18)` / `rgba(0,0,0,.28)` |
| Rim key / counter | white 96 % / 56 % | white 68 % / 35 % |
| Edge line (outside the rim) | `rgba(0,0,0,.12)` | `rgba(0,0,0,.32)` |
| Text primary | `#1D1D1F` | `#FFFFFF` |
| Text secondary | `rgba(29,29,31,.72)` | `rgba(255,255,255,.66)` |
| Accent (solid / tint) | `#2B6BFF` / `rgba(43,107,255,.32)` | `#4C82FF`, `#2B6BFF` under white labels / `rgba(76,130,255,.36)` |
| Accent text on glass (labels, small icons) | `#143FA8` | `#C4D7FF` |
| Danger (solid / tint) | `#E5484D`, `#D6363B` under white labels / `rgba(229,72,77,.28)` | `#FF5A5F`, `#D6363B` under white labels / `rgba(255,90,95,.32)` |
| Dim behind modals | `rgba(0,0,0,.25)` + 2–6 px blur | `rgba(0,0,0,.45)` + 2–6 px blur |
| Shadow | `0 8px 28px rgba(0,0,0,.14), 0 1px 3px rgba(0,0,0,.08)` | `0 10px 32px rgba(0,0,0,.35)` |

- These are the **default** fills. The viewer can move glass between clearer and more tinted: at the clear end
  fills drop to about half, at the tinted end they roughly double (regular up to 55 %, frost up to 75 %), and the
  bend, rim and edge line stay. A design has to hold at both ends.
- Glass takes its colour from what is behind it (warm over dunes, blue over an aurora). Do not add a heavy fixed tint.
- Boost saturation of what shows through (×1.3–1.6); never desaturate the backdrop to grey.
- Choose text colour per surface from the backdrop brightness under it; over mixed backdrops raise frost or fill.
- White text on the solid accent reaches 4.5:1 in light but only 3.5:1 on the dark accent: in dark, put white labels
  on `#2B6BFF` (the light accent) unless they are large (19 px bold or more).
- **Legibility wins over a token.** Text on glass reaches 4.5:1 and icons 3:1 on the screenshot, over the worst part of the backdrop under them. Where a token misses that (secondary text, the accent on a small label), darken or lighten it for that surface, or raise the fill.

## Limits on Web
The tier A bend renders only in Chromium browsers; Safari and Firefox get tier B frost with no bend, so screenshot both. The WebGL tier bends only a backdrop it can sample (an image, video or drawn scene), not the live DOM.

## Review checklist
- [ ] Straight lines behind each glass body curve inside its bezel; the centre is calm. Where you set the blur yourself, judge it in one shot with the blur down to about 0.5 px (the shipped blur can hide thin lines); on frost it shows as a shift at the rim.
- [ ] Every body has a ~1 px rim, brighter top-left than bottom-right, with a faint dark edge line outside it.
- [ ] The backdrop has detail directly under every glass body (no opaque tile/section fill in between, no single fixed background for a long page).
- [ ] No mirrored or doubled lines inside lens edges (fold check).
- [ ] No glass body is a uniform flat pill: its host element / component frame paints no fill of its own.
- [ ] Text and icons are sharp, undistorted, and meet contrast on the worst part of the backdrop.
- [ ] No glass inside glass except the moving indicator (a tab or segment pill, a slider thumb, a switch knob); separate bodies are ≥ 8 px apart.
- [ ] Materials fit the size: small = lens, bars = regular, text-heavy/large = frost.
- [ ] Capsules and squircles; radii concentric.
- [ ] One solid accent per group; modal overlays dim the world.
- [ ] Press/drag change thickness or scale, not only opacity; reduced motion and reduced transparency handled.
- [ ] The screen holds at both ends of the clear-to-tinted setting (clear with a dim layer over bright content, tinted with contrast from the fill). Where the platform does not expose the setting (web, Flutter), check it with the fills halved and doubled.
<!-- /meniscus:rules -->

# StudyOS
- Spec: `docs/superpowers/specs/2026-12-23-studyos-dot-1-design.md`; look and colour are section 6.
- UI requirements come from the owner's five prompt files. Read `docs/design-refs/README.md` before building any screen
  or component: it says what each file asks for, which task builds it and what is still missing.
- The accent `#2B6BFF` and the colour table in the block above are replaced by StudyOS tokens: the accent is
  `var(--primary)`, and text, surface and state colours follow spec 6.3. The glass rules themselves still apply.
- All colours, materials, corners and fonts are declared in `src/shared/ui/tokens.css`. Components never write a
  colour code (the app icon's artwork is the one exception).
- Theme: `setTheme()` in `src/shared/ui/theme.ts`. Themed values use `light-dark()`, not `prefers-color-scheme` rules.
