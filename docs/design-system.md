# CareQueue design system

Dealt by the taste skill (tasteskill 2.5.1) on 2026-12-03. A deal is random by design, so
pages do not all look alike. These results are fixed now: build exactly this.

## The deal

| Part | Result | Why it fits |
|---|---|---|
| Kind | software | CareQueue sells software (booking, records, AI chat). |
| Palette | `three-stones`: stone ground `#eeecea`, surface `#e4e1dd`, ink `#333231`, muted olive accent `#5c6b54` | Made for clinics. A calm stone room and a plant-like green, in place of the usual hospital blue. |
| Type | `funnel`: Funnel Display (headings, 400-500), Funnel Sans (text), DM Mono (figures, codes) | Friendly and clear; easy to read for patients with low literacy. |
| Radius | soft (`--radius: 0.625rem`) | The default for software. |
| Hero (landing) | `centred`: a centred headline over one window (the chat assistant booking a slot) | CareQueue's main thing a patient sees is one window: the chat and its slot cards. |
| Moments (landing) | 1. `liquid-hover` (needs a photograph); 2. `counter-rolls` (real figures only) | Dealt. Counter-rolls must use true numbers, never invented ones. |
| Lists | nav `nav-centre`, footer `footer-dark`, close `close-word`, rhythm `surface-pairs`, buttons `arrow`, mark `arc` | Dealt. |

Landing and auth pages wait for the Mobbin screenshots (plan Phases 8-9).

## Where it lives

- Tokens: `app/globals.css`. The dealt `--p-*` palette is kept exactly as printed. shadcn's names
  (`--background`, `--primary`, ...) point at it, so Tailwind classes (`bg-primary`,
  `text-muted-foreground`), shadcn components and charts share one set of colours.
- State colours: `success`, `warning`, `error`, `info`, each with `-light` (ground) and `-text`
  (words on that ground). Earthy, to sit on stone. Never violet.
- Charts: `--chart-1` to `--chart-5` (the accent first).
- Fonts: `app/layout.tsx`, self-hosted with `next/font` (no request to Google, CSP stays at 'self').
- Components: `components/ui/*` (shadcn, Radix based). Motion: `components/motion/*`.

## Rules

- Use the semantic names (`bg-card`, `text-muted-foreground`, `border-border`). The old
  `primary-50..900` and `neutral-50..900` scales are marked LEGACY in `globals.css` and are
  removed in Phase 7.
- Hover: a linked card lifts 2px; a button presses to 0.98. No tilt, no carousel.
- No fade-in on every section while scrolling.
- Motion respects `prefers-reduced-motion` (`MotionConfig reducedMotion="user"`).
- The taste kit's own `motion.js` is a plain script, which the nonce CSP blocks. The dashboard does
  not load it: the `lift` utility (globals.css), the button press and `components/motion/*` do the
  same job. The landing page (Phase 8) loads the kit with `next/script` and the request nonce.
