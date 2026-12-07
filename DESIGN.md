# Morrow design language

Inspired by the feel of Mochy Music (GPL-3.0). Only the visual language is borrowed: no code, icons or assets.
The aim is a calm, editorial tool for people who think too much: quiet surfaces, one warm accent, no decoration.

## Color (near-monochrome, one accent)
- Dark: bg `#060607`, surface `#141415`, raised `#212123`, text warm white `#F5F3EF`, muted at 58%.
- Light: warm paper `#F3F1EC`, surface `#FFFDF9`, near-black primary, darker coral.
- Hairlines are 7% / 13% alpha, never solid grey. Primary action is a light-grey pill with dark text.
- Accent coral `#FF8A80`: record state, stamps, one italic word per heading, focus ring. No gradients, no glow blobs.
- Tag dots: idea coral, insight blue, worry amber, task pink, habit green.

## Type
- Display and note text: Instrument Serif (bundled, OFL), 46-68 on headings, 26 in the composer, 32-44 on cards.
- One word per heading is italic and coral. UI text, eyebrows and times are the system sans (Inter / Segoe UI Variable / Roboto), 13 muted. No monospace.

## Shape and depth
- Radii: 12 ticks, 18 cards, 28 deck cards and sheets, 999 chips and buttons.
- Cards are filled surfaces with an inset hairline. Glass (blur 24 + saturate) is only for floating chrome: nav, mini bar, sheet, toast.

## Layout
- Phone: single column, floating pill nav with labels; the highlight slides between items and the bar hides while scrolling down. Wide screens: 640px column, icon-only left rail.
- Menus replace native selects: glass popover that opens from the trigger, keyboard-driven, check on the current value.

## The deck (morning card and Rediscover)
- Cards stack three deep; the next card scales up as the top card is dragged.
- Drag with tilt. Stamps fade in with distance: right Keep, left Done, up Later. Worry notes read "Still matters" and "Let go".
- Release past 100px or with a flick to commit; the card keeps its direction and speed on the way out. Otherwise it springs back. Dragging down is rubber-banded. Haptic tick at the threshold.
- Round buttons mirror the gestures and light up (green, coral, blue) and grow as you drag toward them. Rewind returns the card from the side it left. Snap-back is a real spring that keeps your release velocity. First open shows a one-time wiggle.
- Finishing shows a one-line summary and offers Rediscover: a few older kept notes in the same deck.
- Wind down reuses the full-screen layer: one question per screen, serif card, then a 10s breathing circle (in 4s, out 6s). Copy stays plain and never scolds.

## Motion
- Durations: fast 160ms (press), 240ms (state), 420ms (cards, sheets, view entry); all scale with the speed setting, and reduced motion sets it to 0.
- Easing: standard `(.2,0,0,1)`, emphasized `(.2,.8,.2,1)`, spring `(.34,1.4,.64,1)` for press and snap-back. Drags only move layers (transform, opacity), never repaint.
- New notes rise in once with a short stagger; lists do not re-animate on every save. Finishing an open loop slides it away.

## Media
- Voice: round play button plus a waveform recorded from the real input level; bars fill coral as it plays.
- Photos: cropped to 2.4:1 in lists, full in the sheet and deck, downscaled to 1600px on capture.
