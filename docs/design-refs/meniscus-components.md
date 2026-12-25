@@73
# Task: the tab-bar component
Build the tab-bar component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## tab-bar
Primary mobile navigation. Layer: controls (floating).

| Property | Value |
|---|---|
| Material | regular |
| Profile | bevel |
| Geometry | floating capsule 56–64 tall, 8–16 above the bottom safe area, inset 16–24 from sides; items icon 22–24 + label 10–11; a separate circular lens for the one prominent tab (search by default, or the main action), same height, at the trailing end with 8–12 gap; leave it out when the app has neither |
| Bezel / displacement / blur (px) | 20–24 / 0.4 × bezel (9 at bezel 22) / 2–6 |

| Part | Material, profile | Bezel | Displacement | Blur (px) |
|---|---|---|---|---|
| selected pill (inset 4, fill white 28 % light / 12 % dark) | lens, bevel | h/2 (26 on a 60 bar) | 0.4 × bezel (10.4) | 0.5–1 |
| search lens (separate circle, same height as the bar) | lens, convex | = radius (30 on a 60 bar) | 0.5 × radius (15) | 0.5–1 |

**Anatomy:** glass capsule; 3–5 flat items; selected item: a lighter lens pill (white 28 % in light, white 12 % in dark: lighter than the lens token, so it reads as selected) inset 4 px, concentric radius, accent-coloured icon/label — the moving indicator, the one lens allowed inside the bar (one lens per stack; this moving indicator is its one exception); other items stay flat; badges: solid red capsule 16 px.
**States:** rest; selected; press; scrolled: may minimise to a smaller capsule.
**Rules:**
- Content scrolls under it; a scroll-edge band behind it (to 16 px above the bar) blurs 2–4 px and dims in the page colour, white ~55 % / black ~55 % at the bar, fading upward; raise the dim until labels reach 4.5:1; over content that never scrolls (a still photo) the dim alone, no blur.
- Never full-width edge-to-edge flush bar; it floats.
- Search (or the one prominent tab) lives in its own lens, not inside the bar, and stays visible when the bar shrinks on scroll.
- The selected item reads at a glance: its lens pill plus icon and label in the accent colour at full opacity; the others stay primary text colour.

@@1009
# Task: the sidebar component
Build the sidebar component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## sidebar
Persistent navigation on large screens. Layer: controls (floating inset panel).

| Property | Value |
|---|---|
| Material | frost |
| Profile | bevel |
| Geometry | full-height column flush with the window's leading edge (current generation), width 240–300, continuous corner only where it meets the window corner; the first generation floated it as an inset panel, radius 24–28, 8–12 from the window edges |
| Bezel / displacement / blur (px) | 20–24 (= radius) / 0.4 × bezel (8–9.5) / 12–20 |

**Anatomy:** frosted panel; flat rows 32–36 tall; selected row: tint pill.
**States:** rest; row hover; row selected.
**Rules:**
- Content behind it (e.g. a hero image) should extend under the sidebar.
- Row icons carry the app's accent colour; the selected row is a tint or lens pill inset 8 from the column edges.

@@1453
# Task: the navigation-bar component
Build the navigation-bar component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## navigation-bar
Top navigation / site nav strip. Layer: controls (floating).

| Property | Value |
|---|---|
| Material | regular |
| Profile | bevel |
| Geometry | capsule 40–48 tall floating 8–12 below the top safe area; or iOS large title with glass buttons at the corners |
| Bezel / displacement / blur (px) | 20 / 0.4 × bezel (8) / 2–6 |

**Anatomy:** glass capsule; flat items (text + chevrons); leading/trailing glass circle buttons.
**States:** rest; item hover/press; open submenu: separate glass popup 6–8 px below.
**Rules:**
- Scroll-edge fade where content passes under it.
- Once content has scrolled under, one uniform soft band spans the full width behind the bar items (bar height + 16–24, fading downward), not a halo per item.

@@2410
# Task: the tabs component
Build the tabs component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## tabs
Switch between views or modes. Layer: controls.

| Property | Value |
|---|---|
| Material | track: regular glass capsule · indicator: raised lens pill (or tint) |
| Profile | bevel |
| Geometry | track 32–36 tall capsule, inset 3; indicator radius = track radius − 3 |
| Bezel / displacement / blur (px) | 14–16 (track) / 0.4 × bezel (6) / 1–2 |

| Part | Material, profile | Bezel | Displacement | Blur (px) |
|---|---|---|---|---|
| selected indicator | lens, bevel | h/2 | 0.4 × bezel | 0.5–1 |

**Anatomy:** track; sliding indicator; flat labels.
**States:** rest; moving: indicator slides with a spring and stretches (morph) toward the target; selected label weight 600.
**Rules:**
- The indicator is the travelling lens; the track stays calm.
- Keep labels flat above both.

@@2858
# Task: the select component
Build the select component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## select
Choose one value from a list. Layer: controls + overlay.

| Property | Value |
|---|---|
| Material | trigger: regular capsule · listbox: frost |
| Profile | bevel |
| Geometry | trigger 32–36 tall with chevron; listbox radius 14–16, rows 30–32, group labels caps 11 px |
| Bezel / displacement / blur (px) | 16–18 / 0.4 × bezel (6.5–7) / 8–14 (listbox) |

**Anatomy:** glass trigger; separate glass listbox 6 px below; checked row: lighter inner lens pill + ✓; group labels; unavailable rows 40 %.
**States:** closed; open; focus (accent ring on trigger).
**Rules:**
- Listbox and trigger are separate bodies; never attach the listbox flush to the trigger.

@@3744
# Task: the dialog component
Build the dialog component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## dialog
Blocking decision or form. Layer: overlay (modal).

| Property | Value |
|---|---|
| Material | frost |
| Profile | bevel |
| Geometry | radius 24–28, width 320–420, padding 20–24; actions right-aligned capsules |
| Bezel / displacement / blur (px) | 26–28 (= radius) / 0.4 × bezel (10.5–11) / 10–18 |

**Anatomy:** dim + blur the world (black 25 % light / 45 % dark, 2–6 px blur); frosted panel; title 15–17 semibold, body secondary; inputs as flat troughs (darker fill, no optics of their own); actions: glass Cancel + solid accent (or solid red for destructive); corner close glyph stays flat.
**States:** open: scale 0.94 → 1 + fade; closing.
**Rules:**
- The rim must stay readable against the dim.
- Destructive primary is solid red; only one solid button.

@@4187
# Task: the search-field component
Build the search-field component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## search-field
Search entry. Layer: controls.

| Property | Value |
|---|---|
| Material | regular |
| Profile | bevel |
| Geometry | capsule 36–44 tall with leading magnifier; to filter a list, inline above the rows it filters (below the title, scrolling with them or pinned under the bar); as app-wide search on iOS 26, at the bottom next to the tab bar or in a toolbar |
| Bezel / displacement / blur (px) | 18–20 / 0.4 × bezel (7.5–8) / 1–2 |

**Anatomy:** glass capsule; leading icon; placeholder; optional trailing mic/clear.
**States:** rest; typing: trailing clear button; focus (app-wide search): expands (morph) and shows suggestions in a separate glass listbox; without morph it simply widens.
**Rules:**
- Filtering a list needs no suggestion listbox: the rows below it are the results.
- Inside a sheet, bar or any other glass body it is flat content: a trough (the trough token: black 7 % light, black 28 % dark) with the same leading icon and trailing mic or clear, no glass of its own.

@@4631
# Task: the button component
Build the button component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## button
Primary and secondary actions. Layer: controls.

| Property | Value |
|---|---|
| Material | lens (secondary) · solid accent (primary) · tint (prominent/danger variants) |
| Profile | bevel |
| Geometry | capsule, height 32–36 desktop / 44 touch, padding-x 16–20, radius h/2 |
| Bezel / displacement / blur (px) | h/2 / 0.4 × bezel (7 at 36 px, 9 at 44 px) / 0.5–1 |

**Anatomy:** glass capsule; flat label 14–15 px weight 600 (or icon + label, gap 6).
**States:** rest; hover: rim +10 %; press: scale 1.04, displacement +15 %; focus: 2 px accent ring offset 2 px; disabled: flat, 40 % content.
**Rules:**
- One solid accent (#2B6BFF) per group; siblings are glass.
- Variants: Glass (clear), Accent (blue tint), Danger. Danger is red tint for a destructive action that opens a confirmation (a Delete or Reset row or button), and solid red only for the action that confirms it in the dialog, as that group's one solid button.
- Inside a glass overlay, an overlay's own footer or toolbar actions (a dialog's Cancel, a popover's Done, a sheet's close and confirm) are lens buttons, separate bodies with gaps; buttons in its content (a sheet's place actions, a card's links) are flat: the one solid accent and flat secondaries (the flat chip fill).

@@5075
# Task: the icon-button component
Build the icon-button component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## icon-button
Single-icon actions: undo/redo chips, floating action, search button next to a tab bar. Layer: controls.

| Property | Value |
|---|---|
| Material | lens |
| Profile | convex (circle) or bevel (capsule chip) |
| Geometry | circle 32–44 (touch 44), or capsule chip 28–32 tall × 40–48 wide; icon 16–20. A search or action lens beside a floating bar takes the bar's height (56–64), as the tab-bar spec says |
| Bezel / displacement / blur (px) | radius (chip: h/2) / 0.5 × radius (circle) · 0.4 × bezel (chip) / 0–1 |

**Anatomy:** glass circle/capsule; flat centred glyph.
**States:** rest; press: grow 1.06 + brighter glow; active: tint.
**Rules:**
- Space siblings ≥ 8 px so they read as separate lenses (or deliberately merge them with morph).
- Tooltips open 6–8 px above, never overlapping the button.

@@5518
# Task: the input component
Build the input component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## input
Text entry. Layer: controls.

| Property | Value |
|---|---|
| Material | regular trough (slightly darker than surrounding glass) · OTP: one rim/lens tile per digit |
| Profile | bevel |
| Geometry | height 36–44, radius 10–12 (or capsule), padding-x 12; label above 12–13 semibold; OTP slots 36–44 square, radius 10, gap 8 |
| Bezel / displacement / blur (px) | 10–12 (= radius) · OTP 10 / 0.4 × bezel (4–5) · OTP rim 0.15 × bezel / 1–2 |

**Anatomy:** glass trough; placeholder secondary colour; text primary; helper text below.
**States:** rest; focus: 2 px accent ring; error: red ring + helper; disabled.
**Rules:**
- A fieldset container stays clear; each field is its own glass.
- Inside a dialog the field is a flat trough, not a second lens.

@@6404
# Task: the checkbox component
Build the checkbox component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## checkbox
Multi-select. Layer: controls.

| Property | Value |
|---|---|
| Material | unchecked: small lens/rim tile · checked: solid accent with white check |
| Profile | rim |
| Geometry | 16–18 px square, radius 5; group gap 10–12 |
| Bezel / displacement / blur (px) | 4–6 (= radius) / 0.15 × bezel (≤ 1 px) / 0.5 |

**Anatomy:** box; check or dash glyph; label.
**States:** unchecked; checked; indeterminate (dash); disabled 40 %.
**Rules:**
- Tiny controls barely show refraction; rim + fill carry them.

@@6846
# Task: the toggle component
Build the toggle component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## toggle
On/off toggle buttons and single-choice radios. Layer: controls.

| Property | Value |
|---|---|
| Material | lens (off) → solid accent or tint (on) |
| Profile | bevel |
| Geometry | capsule like button; radios 16–18 px circles |
| Bezel / displacement / blur (px) | h/2 / 0.4 × bezel (6.5 at 32 px) / 0.5–1 |

**Anatomy:** glass capsule or small circle; label.
**States:** off: clear glass; on: solid accent or tint; disabled: tinted flat at 45 %.
**Rules:**
- On state must differ by colour AND weight/fill, not only rim brightness.
- Chips inside a sheet, bar or any other glass body are flat: a flat fill off (the flat chip token: white 52 % light, white 18 % dark), the accent tint with accent text or a solid accent on; no glass of their own.

@@7289
# Task: the switch component
Build the switch component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## switch
Binary setting. Layer: controls.

| Property | Value |
|---|---|
| Material | track: flat/tinted (off grey 30 %, on accent) · knob: white capsule, becomes a clear lens while dragged |
| Profile | convex knob |
| Geometry | track 46×26 (desktop) or 64×28 (iOS 26 style); knob height = track height − 4, knob width = 1.15–1.3 × knob height (capsule), inset 2 — scale with the track |
| Bezel / displacement / blur (px) | knob h/2 / 0.5 × knob h/2 while dragged (convex, up to 0.6) / 0 |

**Anatomy:** track; knob; row label on the left.
**States:** off; on; drag: knob grows 1.3× and turns to clear glass refracting the track; disabled 40 %.
**Rules:**
- The knob is the only lens; the track is flat.

@@7731
# Task: the popover component
Build the popover component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## popover
Rich floating panel anchored to a trigger. Layer: overlay.

| Property | Value |
|---|---|
| Material | regular (clearest overlay; strong bend at the rim) |
| Profile | bevel |
| Geometry | radius 20–24, width 240–320, padding 16, optional arrow |
| Bezel / displacement / blur (px) | 22–24 (= radius) / 0.4 × bezel (9–9.5) / 2–6 |

**Anatomy:** glass panel; title 14 semibold + secondary description; flat rows with switches; small glass Done button bottom-right.
**States:** closed; open from trigger.
**Rules:**
- 6–8 px from the trigger.
- Non-modal: no dim layer.

@@8174
# Task: the slider component
Build the slider component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## slider
Continuous value. Layer: controls.

| Property | Value |
|---|---|
| Material | track: flat glass groove · fill: solid accent · thumb: white capsule, clear lens while dragged |
| Profile | convex thumb |
| Geometry | track 6–8 tall, radius 4; thumb capsule 36×22 (iOS 26 style) or circle 22–28 — keep the thumb ≥ 3× the track height |
| Bezel / displacement / blur (px) | thumb h/2 / 0.5 × thumb h/2 while dragged (convex, up to 0.6) / 0 |

**Anatomy:** label + value row; track; accent fill; thumb.
**States:** rest; drag: thumb grows 1.2–1.4× and becomes clear glass magnifying the track; disabled.
**Rules:**
- Drag must change thickness/size, not only colour.
- Value label above right, secondary text colour.

@@9061
# Task: the sheet component
Build the sheet component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## sheet
Task surface from the bottom (mobile) or side. Layer: overlay.

| Property | Value |
|---|---|
| Material | frost |
| Profile | bevel |
| Geometry | inset from screen edges 8 px (iOS 26 floating sheet), top radius 28–36, grabber 36×5 capsule at top |
| Bezel / displacement / blur (px) | 28 / 0.4 × bezel (11) / 12–20 |

**Anatomy:** dim the world behind a modal sheet; a non-modal peek sheet (map, player) leaves it undimmed and interactive; frosted sheet; grabber; flat content.
**States:** collapsed/peek; expanded (becomes more opaque); dragging: follows the finger with spring.
**Rules:**
- A modal sheet dims the world behind it; the sheet itself refracts at its rim.
- Avoid an opaque solid panel that hides all backdrop.

@@9504
# Task: the menu component
Build the menu component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## menu
Command list opened from a trigger. Layer: overlay.

| Property | Value |
|---|---|
| Material | frost (long) · regular (short) |
| Profile | bevel |
| Geometry | radius 14–18, min-width 200, rows 30–34, padding 6, separators 1 px, section labels 11 px caps |
| Bezel / displacement / blur (px) | 16–18 (= radius) / 0.4 × bezel (6.5–7) / 8–14 |

**Anatomy:** glass panel; flat rows (label, shortcut right-aligned secondary); checked items ✓; destructive row red text; submenu chevron.
**States:** closed; open: grows from the trigger (0.92 → 1); row highlight: flat tint pill; disabled 40 %.
**Rules:**
- Trigger and popup are two lenses kept apart: 6–8 px gap.
- Rows are flat; only the panel refracts.

@@9947
# Task: the context-menu component
Build the context-menu component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## context-menu
Menu at the pointer. Layer: overlay.

| Property | Value |
|---|---|
| Material | frost |
| Profile | bevel |
| Geometry | as menu; opens at the pointer offset 4 px |
| Bezel / displacement / blur (px) | 16–18 (= radius) / 0.4 × bezel (6.5–7) / 10–16 |

**Anatomy:** glass panel; grouped flat rows; separators.
**States:** open; row highlight.
**Rules:**
- Same material as menu — it is a menu, not a new component.
- Glass, not a dark opaque panel: current platforms render context menus as frost glass over the dimmed content.

@@10390
# Task: the tooltip component
Build the tooltip component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## tooltip
Short label for a control. Layer: overlay.

| Property | Value |
|---|---|
| Material | tint or regular |
| Profile | bevel |
| Geometry | capsule 24–28 tall, text 12 px, 6–8 px above the control |
| Bezel / displacement / blur (px) | 12 / 0.4 × bezel (5) / 1–2 |

**Anatomy:** small glass capsule; text + shortcut (e.g. Undo — ⌘Z).
**States:** hidden; shown after 400–600 ms.
**Rules:**
- Never overlaps its control.

@@10832
# Task: the toast component
Build the toast component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## toast
Transient feedback. Layer: overlay.

| Property | Value |
|---|---|
| Material | regular |
| Profile | bevel |
| Geometry | capsule or 16-radius card 48–64 tall, width 280–360; column with 8 px gaps |
| Bezel / displacement / blur (px) | 18 (= radius) / 0.4 × bezel (7) / 3–8 |

**Anatomy:** glass body; flat title + secondary line; flat close ×; optional small action.
**States:** enter (slide + scale from 0.96); rest; swipe to dismiss.
**Rules:**
- A stack is a lens on a lens: lay toasts out in a column, never overlapping.
- Everything inside the toast is flat.

@@11275
# Task: the card component
Build the card component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## card
Grouping surface in the controls/overlay layer (settings group, playground card, widget panel). Layer: controls.

| Property | Value |
|---|---|
| Material | regular · frost when it carries 3+ lines of body text, a form of text fields, or a long list (a few switches and a slider stay regular) |
| Profile | bevel |
| Geometry | radius 24–28, padding 16–22 |
| Bezel / displacement / blur (px) | 24–28 (= radius) / 0.4 × bezel (9.5–11) / 2–6 regular / 10–20 frost |

**Anatomy:** glass panel; flat content: headings, rows, flat inputs or separate small lenses with gaps.
**States:** rest; drag (if draggable): lifts with stronger shadow.
**Rules:**
- Do not use glass cards for feed or list items (posts, photos, messages) — content stays in the content layer. A few summary modules floating over a wallpaper (weather, home widgets, a dashboard's metrics) may be glass cards.
- Controls inside a card are separate bodies (lens buttons, trough inputs), not a card-in-card.
- Stat tiles, chips and badges inside the card are flat fills (white/black 8–12 %), not glass.

@@11719
# Task: the progress component
Build the progress component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## progress
Completion or level. Layer: controls.

| Property | Value |
|---|---|
| Material | track: flat glass groove · fill: solid accent (or tinted liquid) |
| Profile | flat |
| Geometry | track 6–8 tall, radius h/2; label left + value right above |
| Bezel / displacement / blur (px) | 0 / 0 / 0 |

**Anatomy:** label/value row; groove; fill.
**States:** determinate; indeterminate (moving highlight).
**Rules:**
- Thin tracks carry no refraction; do not fake it with gradients.

@@12607
# Task: the widget component
Build the widget component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## widget
Glanceable home/lock-screen or dashboard tile. Layer: controls.

| Property | Value |
|---|---|
| Material | regular or clear with dim |
| Profile | bevel |
| Geometry | iOS widget radius 22–24 (small 158², medium 338×158) |
| Bezel / displacement / blur (px) | 20–24 (= radius) / 0.4 × bezel (8–9.5) / 3–8 |

**Anatomy:** glass tile; large flat numerals/labels; flat charts.
**States:** rest.
**Rules:**
- Big white or dark numerals; contrast checked over the wallpaper.

@@13493
# Task: the list component
Build the list component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## list
Scrolling rows of content. Layer: content (inside a glass container or under glass chrome).

| Property | Value |
|---|---|
| Material | flat rows |
| Profile | flat |
| Geometry | rows 44–56 (touch) / 32–36 (desktop); a grouped list sits in a glass card (radius 16–24, rows flush with its padding, separators inset past the icon) |
| Bezel / displacement / blur (px) | 0 / 0 / 0 |

**Anatomy:** rows with leading icon tile, title, secondary, trailing chevron/switch; 1 px separators white 25 %; capsule scroll thumb on hover.
**States:** rest; row press: flat tint; selected.
**Rules:**
- Rows are flat; a list inside a glass card is not glass-on-glass as long as rows have no own optics.

@@14377
# Task: the badge component
Build the badge component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## badge
Count or status. Layer: content on controls.

| Property | Value |
|---|---|
| Material | solid (red #D6363B or accent #2B6BFF under the white count) — not glass |
| Profile | flat |
| Geometry | 16–18 tall capsule, 10–11 px bold white |
| Bezel / displacement / blur (px) | 0 / 0 / 0 |

**Anatomy:** solid capsule; number.
**States:** rest.
**Rules:**
- Sits on the glass item corner; must look attached (overlap the icon by ~30 %), not a floating sticker.

@@18805
# Task: the toolbar component
Build the toolbar component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## toolbar
Group of related actions. Layer: controls.

| Property | Value |
|---|---|
| Material | regular |
| Profile | bevel |
| Geometry | two looks. Strip, when you draw one bar yourself (web, desktop format bars, custom bars): a capsule 36–44 tall, items 28–32, 1 px separators between groups, optional inset field. Grouped, as iOS 26+ draws system toolbars: 2–3 separate capsules 44 tall, 8 px apart (the platform draws 6–8; at 8 or more they read as separate bodies), the navigation group leading, the actions in the middle and one tinted prominent action alone at the trailing end; a one-icon group is a 44 circle; text items get a capsule of their own |
| Bezel / displacement / blur (px) | 18–20 / 0.4 × bezel (7.5–8) / 2–4 |

| Part | Material, profile | Bezel | Displacement | Blur (px) |
|---|---|---|---|---|
| grouped: each multi-item capsule | regular, bevel | 18–20 (19 at 44) | 0.4 × bezel (7.5) | 2–4 |
| grouped: a one-icon group (44 circle) | regular, convex | = radius (22) | 0.5 × radius (11) | 2–4 |
| grouped: the prominent action (44 circle, or a capsule for a text label) | tint, convex (circle) · bevel (capsule) | = radius (22) | 0.5 × radius (11) · 0.4 × bezel (9) | 1–4 |

**Anatomy:** strip: one glass capsule; flat icon/text buttons; active item solid accent or tint; strip: separators 1 px white 25 %; grouped: one capsule per group, a 44 circle for a one-icon group, the prominent action alone in tint glass with a primary-ink glyph.
**States:** rest; item active; item press; grouped: the prominent action and one-icon circles grow 1.05 on press.
**Rules:**
- The strip is the lens; items are flat — do not frost every glyph.
- Inset search field inside a toolbar is a darker flat trough, not a second lens.
- A top toolbar gets the same uniform scroll-edge band as the navigation bar once content scrolls under it; items that do not fit go into one overflow (…) menu at the trailing end.
- Separators when you draw one bar yourself; separate capsules on iOS 26+. Never both in one toolbar.
- Grouped: text items and icon items never share a capsule; at most one tinted prominent action, alone at the trailing end; capsules stay ≥ 8 px apart or merge.

@@21470
# Task: the media-controls component
Build the media-controls component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## media-controls
Playback controls over media. Layer: controls over content.

| Property | Value |
|---|---|
| Material | clear lens with a dim layer under it over bright video |
| Profile | convex (round buttons) / bevel (bar) |
| Geometry | play button 56–64 circle, secondary 40–44; scrubber as slider |
| Bezel / displacement / blur (px) | 20–24 (bar) / 0.4 × bezel / 1–2 |

| Part | Material, profile | Bezel | Displacement | Blur (px) |
|---|---|---|---|---|
| round buttons | lens, convex | = radius | 0.5 × radius | 0–1 |

**Anatomy:** round lens buttons; scrubber; time labels.
**States:** playing; paused; scrubbing (thumb lens grows).
**Rules:**
- Over video always add a subtle dim or gradient scrim for legibility.

@@22346
# Task: the control-module component
Build the control-module component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## control-module
Quick settings tiles: round toggles, labelled tiles, level sliders and a media tile over the dimmed system. Layer: overlay (over a dimmed world).

| Property | Value |
|---|---|
| Material | lens (clear), one body per tile |
| Profile | convex (1×1 circles) · bevel (tiles and sliders) |
| Geometry | a 64 px grid unit with 16 px gaps (four columns: 304 wide); 1×1 round toggle 60–64; 2×1 tile 144 × 64, radius 22–26 (26); 2×2 tile 144², radius 26–28 (28); tall slider 64 × 144, radius 22–26 (26); flat round buttons inside a tile 52 (2×2) or 40 (2×1); artwork radius = tile radius − inset (14 at inset 14); glyphs 22–24; labels 13–14 weight 600 over a state line 12 |
| Bezel / displacement / blur (px) | 1×1: = radius (32) · tiles: = corner radius (26–28) / 0.5 × radius (16) · 0.4 × bezel (10.5–11) / 0.5–1 |

| Part | Material, profile | Bezel | Displacement | Blur (px) |
|---|---|---|---|---|
| 2×1, 2×2 and slider tiles (rounded, separate bodies) | lens, bevel | = corner radius (26–28) | 0.4 × bezel (10.5–11) | 0.5–1 |

**Anatomy:** the world behind dimmed (black 55–60 % light / 50 % dark) and blurred 2–4 px; separate clear-glass tiles, no glass panel behind the grid; 1×1 round toggles: a white glyph, no label; 2×1 tile: a flat round button, then the label and its state; 2×2 tiles: four flat round buttons, or artwork, title and flat transport glyphs; tall slider: a flat white fill rising inside the glass, the glyph at the bottom.
**States:** toggle off: clear glass, white glyph; toggle on: accent-filled (#2B6BFF in both themes) with a white glyph; rim and edge line stay; slider: the fill follows the finger; the glyph turns dark (#1D1D1F 82 %) where the fill covers it; press: a tile grows 1.05.
**Rules:**
- Each tile is its own glass body, 16 px from the next (never under 8); no glass panel behind the grid and no glass buttons inside a tile: inner buttons are flat (solid accent on, white 18 % off).
- Labels only on 2×1 and larger tiles; 1×1 toggles and sliders carry an accessible name and no visible label.
- Glyphs and labels are white in both themes; raise the dim until labels reach 4.5:1 over the brightest wallpaper (55–60 % over a light sky).
- The slider level is a flat fill clipped by the tile's corners; it never refracts.

@@22795
# Task: the tab-accessory component
Build the tab-accessory component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## tab-accessory
A persistent strip above the tab bar for one ongoing task: a mini player, a running timer, an upload in progress. Layer: controls (floating).

| Property | Value |
|---|---|
| Material | regular |
| Profile | bevel |
| Geometry | its own capsule 48–56 tall (52), as wide as the tab bar row it sits on (the bar plus its search lens), 8 px above the bar; a flat artwork tile 32–36 (34, radius 8) at an inset of 8–10, title 13–14 weight 600 over a subtitle 12, then 1–2 flat 36–40 px icon buttons (play/pause, next). Inline, once the bar collapses on scroll: 44–48 tall (48) between the collapsed tab circle and the search lens with 8 px gaps, artwork 28–30, title only, one button |
| Bezel / displacement / blur (px) | 18–22 (20 on a 52 strip) / 0.4 × bezel (8 at bezel 20) / 2–6 |

| Part | Material, profile | Bezel | Displacement | Blur (px) |
|---|---|---|---|---|
| collapsed tab circle and search lens (inline state, the strip's height; the selected tab's icon in the accent text colour) | lens, convex | = radius (24 at 48) | 0.5 × radius (12) | 0.5–1 |

**Anatomy:** a glass capsule of its own, separate from the tab bar; flat artwork tile (an image, never glass); title and subtitle, one line each, truncated; 1–2 flat icon buttons with a hover/press fill (white 34 % / 10 %), no glass of their own.
**States:** expanded: 8 px above the tab bar; inline: the tab bar has collapsed to one circle holding the selected tab; the accessory sits between that circle and the search lens; playing / paused; tap: opens the full player, growing from the strip.
**Rules:**
- A separate glass body 8 px above the bar: never a second row inside the tab bar, never touching it.
- As wide as the tab bar row in both states; it moves inline when the bar collapses and back above it when the bar expands, with a spring.
- Everything inside is flat: the artwork is an image tile and the buttons are glyphs; no lens on a lens.
- One accessory at a time. The scroll-edge band behind the bar reaches 16 px above the accessory so its title holds 4.5:1.

@@23686
# Task: the separator component
Build the separator component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## separator
Divide rows inside a glass body. Layer: content.

| Property | Value |
|---|---|
| Material | 1 px line white 25–35 % (light) / white 12–18 % (dark), inset 12–16 from the edges |
| Profile | flat |
| Geometry | 1 px |
| Bezel / displacement / blur (px) | 0 / 0 / 0 |

**Anatomy:** hairline.
**States:** —.
**Rules:**
- Grooves inside the glass, never dark grey lines.

@@25460
# Task: the app-icon component
Build the app-icon component as liquid glass to the spec below: over a detailed backdrop, in each state the spec lists, in light and in dark mode.

## app-icon
App or feature icon in the glass style. Layer: content.

| Property | Value |
|---|---|
| Material | layered glass (Icon Composer style): translucent foreground shapes over a colour or clear background |
| Profile | convex |
| Geometry | squircle icon grid (iOS 1024 master, continuous corners); 2–3 layers |
| Bezel / displacement / blur (px) | 8–12 % of size / light / 0–2 |

**Anatomy:** background layer; glass foreground layers with specular edges; optional dark/clear/tinted variants.
**States:** default; dark; clear; tinted.
**Rules:**
- Specular highlight on top-left edges of each layer; keep shapes simple and bold.
- Current generation: 2–4 glass layers, each may refract what is under it; design every appearance — default, dark, clear (light and dark) and tinted (light and dark).