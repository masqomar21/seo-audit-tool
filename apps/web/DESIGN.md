---
name: SEO Audit Tool
description: Technical SEO audit dashboard — weighted score, 12 modules, ranked fixes, honest data provenance.
colors:
  accent: "#7c3aed"
  accent-strong: "#6d28d9"
  accent-tint: "#f5f3ff"
  accent-ink: "#5b21b6"
  success: "#047857"
  success-fill: "#10b981"
  success-tint: "#ecfdf5"
  warn: "#b45309"
  warn-fill: "#f59e0b"
  warn-tint: "#fffbeb"
  danger: "#be123c"
  danger-fill: "#ef4444"
  danger-tint: "#fff1f2"
  info: "#0369a1"
  info-fill: "#0ea5e9"
  info-tint: "#f0f9ff"
  ink: "#0f172a"
  ink-2: "#45556c"
  ink-3: "#5b6b80"
  line: "#e2e8f0"
  line-soft: "#eef2f6"
  sunken: "#f1f5f9"
  canvas: "#f6f7f9"
  surface: "#ffffff"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.11
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  prose:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.63
  stat:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 600
    lineHeight: 1.35
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.025em"
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
rounded:
  default: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  "0.5": "2px"
  "1": "4px"
  "1.5": "6px"
  "2": "8px"
  "2.5": "10px"
  "3": "12px"
  "3.5": "14px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "14": "56px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "10px 20px"
  button-primary-hover:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "10px 20px"
  button-primary-compact:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  button-dark:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.2xl}"
    padding: "20px"
  chip-status:
    backgroundColor: "{colors.success-tint}"
    textColor: "{colors.success}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  chip-filter:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  chip-filter-off:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  badge-provenance:
    backgroundColor: "{colors.success-tint}"
    textColor: "{colors.success}"
    rounded: "{rounded.md}"
    padding: "2px 8px"
  nav-item-active:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  nav-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
---

# Design System: SEO Audit Tool

## Overview

**Creative North Star: "The Instrument Panel"**

This is a calibrated diagnostic instrument, not a dashboard. The interface exists to
be read at a glance and then acted on: a score you can trust, the modules that
produced it, and the fixes ranked by impact. Its character is **precise and
restrained** — quiet, unhurried, dense without being cramped. Colour is never
atmosphere; it appears only where it carries status or action, which is why the
page reads as near-neutral with small, sharp signals.

The system is built for one person doing one job: a consultant reading a long
report and deciding what to tell a client. That makes scanability and trust the
governing qualities. Every status is stated twice — as a coloured mark and as a
word — so a finding can never be misread by colour alone. Surfaces are flat and
separated by tone, not by shadow, so depth never competes with data. The one
deliberate flourish is the score gauge: the single place where scale, colour, and
motion carry the verdict together, with the arc and the number drawn in the same
colour so the ring and the value read as one instrument.

**Key Characteristics:**
- Flat surfaces separated by tonal layering, not shadow
- Near-neutral page with four status hues used sparingly
- Nothing below 11px; 11px carries uppercase metadata and count badges, 12px and up carries anything readable
- Compact, calibrated controls with ≥24px hit areas
- Status carried by icon or dot + label + colour, never colour alone

## Colors

A cool neutral ramp carries almost every surface; the accent is violet and the
status hues are four deep, AA-safe inks that read on their own tints.

### Primary
- **Signal Violet** (#7c3aed): the one action colour — primary button fills, the
  active navigation dot, the audit progress bar, the focus outline, and the
  loading accents on the pending-audit screen. Chosen so white text clears
  5.7:1; the deeper step is hover only.
- **Signal Violet, Deep** (#6d28d9): hover state for primary actions.
- **Signal Violet, Tint** (#f5f3ff) and **Signal Violet, Ink** (#5b21b6): the
  selected-state pair. Tint is the background of the active navigation row,
  highlight pills, and the active step chip; Ink is the 8.2:1 label that sits on
  it. Tint is never used as a page background.

### Neutral
- **Carbon Ink** (#0f172a): headings, values, the dark button fill, the code-block
  background, and the drawer scrim (at 30%). The only near-black in the system.
- **Graphite Ink** (#45556c): body text, labels, inactive nav items. 7.6:1 on
  surface.
- **Pencil Ink** (#5b6b80): metadata, timestamps, secondary labels, placeholders.
  5.4:1 on surface, 5.0:1 on sunken — the lightest text the system allows.
- **Cool Paper** (#f6f7f9): the page canvas.
- **Sheet** (#ffffff): card and input surfaces.
- **Sunken** (#f1f5f9): tinted bands inside cards, track fills, disabled inputs.
- **Hairline** (#e2e8f0) and **Hairline, Soft** (#eef2f6): borders and dividers.
  Soft is for interior dividers, Hairline for card edges.

### Status
- **Verification Green** (#047857): pass states, live-data badges, good scores.
- **Caution Amber** (#b45309): warnings, needs-improvement scores.
- **Alert Crimson** (#be123c): errors, poor scores, broken-link panels.
- **Info Blue** (#0369a1): informational provenance, external-link fills,
  framework/library chips.

**The Two-Channel Rule.** Status is always carried by at least two channels —
icon or dot, plus a text label — and colour is the third. A pass state without
its label is a defect.

**The Fill-Is-Graphic Rule.** `*-fill` tokens (#10b981, #f59e0b, #ef4444,
#0ea5e9) exist for 6px status dots and the two-tone internal/external link-ratio
bar — never for text, and not for the score gauge. The gauge arc, the module
score bars, and the gauge number all use the score's ink hex, so the ring and the
number are one colour.

**The One Literal Colour.** The SERP preview title uses Google's link blue
(#1a0dab) literally rather than a token. That preview's job is to look like the
search result, so it is the single intentional exception to the token system.

## Typography

**Display Font:** Inter (with ui-sans-serif, system-ui fallbacks)
**Body Font:** Inter
**Label/Mono Font:** system monospace stack for IDs, DNS values, headers, and code

**Character:** One family, used with discipline. Inter's tight tracking at
heading sizes and its tabular figures in tables do the work that a second
typeface would otherwise be hired for. The system is deliberately single-voice —
this is an instrument, and a second display face would read as decoration.

### Hierarchy
- **Display** (700, 2.25rem / 36px at `sm` and up with 1.11 line-height, 1.875rem
  / 30px below with 1.2, -0.025em): the home hero headline only.
- **Score value** (700, 2.25rem / 36px, 1.11, -0.025em, tabular): the number
  inside the gauge. The report header repeats the same verdict at 1.5rem.
- **Headline** (600–700, 1.5rem / 24px, 1.33, tabular): KPI tile values (600),
  accessibility impact counts, PageSpeed scores, the report domain heading at
  `sm` and up (700).
- **Title** (600, 1rem / 16px, 1.5, -0.025em): card and section headers, the
  error and loading page headings.
- **Stat** (600, 1.125–1.25rem / 18–20px, tabular): single-figure facts inside a
  module — link counts, schema counts, NAP values.
- **Body** (400, 0.875rem / 14px, 1.43): table cells, labels, controls.
- **Prose** (400, 0.8125rem / 13px, 1.63): issue messages, recommendations, SERP
  description, explanatory copy. This is the reading size.
- **Meta** (400, 0.75rem / 12px, 1.33): timestamps, hints, secondary rows.
- **Label** (600, 0.6875rem / 11px, 0.025em, uppercase): metadata eyebrows, table
  column heads, tile labels. This is the floor.
- **Mono** (400, 0.75rem / 12px): record IDs, DNS values, header names, code.

**The 11px Floor Rule.** Nothing in the interface is smaller than 11px, and 11px
is reserved for uppercase metadata and the numeric count badges on filter chips.
Anything a user reads as prose, a value, or a target is 12px or larger. There is
no 9px or 10px step.

**The Tabular Rule.** Every number that sits in a column or a gauge uses
`tabular-nums`. Score values, counts, percentages, weights, and durations never
shift width.

## Layout

Two layouts share one system.

**Report** — a 1500px max-width shell with a 280px sticky sidebar and a content
column that takes the remaining 75% at `lg`. The sidebar holds the score pill,
the 12 module links, and the "Check Another Site" form. Content is a vertical
stack of cards with a 20px gap at every width. Below `lg` the sidebar becomes a
slide-over drawer over a 30% ink scrim and the content column takes the full
width.

**Home** — a 1024px max-width column, centered. Hero, then a two-column recent
audits list, then a three-column capability grid. Same cards, same controls.

**Spacing rhythm:** a 4px base with a heavy preference for 8/12/16/20/24px.
Card padding is 20px, 24px at `sm` and up. Internal gaps run 8–12px; section
gaps 16–20px. Density is high but never tight: 12px of vertical padding on table
rows, 8px on compact nav rows.

**Breakpoints:** `sm` 640px, `md` 768px, `lg` 1024px. `lg` is the structural
breakpoint (sidebar appears, multi-column grids open). `sm` is where card
padding, type scale, and multi-column grids start. `md` is used only by the
issues table — its 520px min-width and the visibility of the Finding column.

**Grid:** summary tiles are 2-up on mobile, 4-up at `sm`. Module fact grids are
2-up on mobile and open to 3, 4, 5, or 6-up at `sm`/`lg` depending on how many
facts the module reports (link stats reach 6-up, accessibility categories and
schema types 5-up). Tables scroll inside their own container with a 520px
(issues, links) or 560px (keywords) minimum width rather than reflowing.

## Elevation & Depth

**Flat with tonal layering.** Depth is conveyed by three surface tones — canvas
(#f6f7f9) behind sheet (#ffffff) behind sunken (#f1f5f9) — plus tinted status
bands at 25–60% of a status hue. The card carries one hairline shadow,
`0 1px 2px rgba(15,23,42,0.04)`, which reads as a subtle edge rather than a lift.
Nested panels inside a card drop their border and use a sunken tint instead, so
the outer card remains the container.

### Shadow Vocabulary
- **Card hairline** (`0 1px 2px rgba(15,23,42,0.04)`): cards, the report header
  bar, the desktop sidebar, and the error/loading panels. Never stacked.
- **Segmented thumb** (`0 1px 3px rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)`):
  the selected pill inside the PageSpeed mobile/desktop control.
- **Drawer** (`0 25px 50px -12px rgba(0,0,0,0.25)`): the mobile slide-over only,
  where the panel must visibly sit above the page.

**The Card-Is-The-Container Rule.** Data panels inside a card use a sunken tint
band with no border. Form controls keep their own 1px border — they are controls,
not panels. Where a panel needs a second level (the NAP entity list), the inner
row steps to a deeper tint rather than adding a border.

**The Flat-By-Default Rule.** Surfaces do not lift on hover. Hover changes tone
(sunken tint) or text colour, not elevation.

## Shapes

Rounded but not soft. Cards are 16px, inner bands and controls 8px, badges and
the segmented control 6px, inline code and tag chips 4px, icon tiles and list
rows 12px, and status pills fully round. There is no sharp corner anywhere.

Borders are always 1px. Tinted status badges carry a 1px ring at 30% of the hue
rather than a border; tinted bands carry no outline at all. Dashed borders appear
only on empty states.

**The Radius Ladder Rule.** 16px for a container that holds a section, 12px for
icon tiles and tappable list rows, 8px for anything you click or that groups data
inside one, 6px for a badge or segmented control, 4px for inline code and tags,
full round for a status pill. Never mix two radii at the same nesting level.

## Components

**Calibrated and compact.** Controls read as instrument parts: low chrome, clear
hit areas, no decorative flourish.

### Buttons
- **Shape:** 8px radius; minimum 24px tall for inline text actions, 36px for
  icon-only buttons.
- **Primary:** Signal Violet fill, white text, 14px semibold. Padding is 10px/20px
  on the home hero and 8px/12–16px in the tighter sidebar and pending-audit
  contexts. Hover deepens to accent-strong. Disabled drops to 60% opacity.
- **Secondary:** Sheet fill, Hairline border, Graphite Ink text, 6px/12px padding,
  12px medium. Hover fills with Sunken.
- **Dark:** Carbon Ink fill, white text — used for Export PDF so it reads as the
  terminal action without competing with the violet primary.
- **Focus:** one global treatment — 2px Signal Violet outline at 2px offset.
  Mouse clicks never show it (`:focus-visible` only). No component draws its own
  ring; inputs are the exception, and they suppress the outline because they draw
  an inset ring instead.

### Chips
- **Status pill:** fully round, `*-tint` background, matching `*-` ink text, 1px
  ring at 30% of the hue, and a 6px dot in the `*-fill` colour. Padding 2px/10px.
- **Filter chip:** 8px radius, minimum height 32px. Selected is Carbon Ink with
  white text; unselected is Sunken with Graphite Ink text. The count badge inside
  is an 11px tabular number.
- **Provenance badge:** 6px radius, `*-tint` fill, 1px ring at 30%, 2px/8px
  padding, and a leading 6px dot that is solid green for live data and
  current-colour at 60% opacity for everything else.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** Sheet on Cool Paper canvas.
- **Shadow Strategy:** the card hairline only.
- **Border:** 1px Hairline.
- **Internal Padding:** 20px, 24px at `sm` and up.
- **Inner grouping:** sunken tint band at 40–60% opacity, 8px radius, no border.

### Inputs / Fields
- **Style:** Sheet fill, 1px Hairline border, 8px radius. Padding is 8px/12px in
  the sidebar; the home hero field is 10px tall with 14px right padding and 40px
  left to clear the leading search icon; the table filter is 6px/10px with 32px
  left. 16px text on mobile (prevents iOS zoom), 14px at `sm` and up.
- **Focus:** border shifts to Signal Violet plus a 2px violet ring at 25% opacity.
  The outer outline is suppressed because the inset ring is the focus signal.
- **Placeholder:** Pencil Ink — the same token as metadata, never a lighter grey.
- **Disabled:** Sunken fill on inputs; buttons drop to 60% opacity.

### Navigation
- **Sidebar (desktop):** a sticky Sheet card. The active item is an accent-tint
  row with accent-ink semibold text and a leading 6px accent dot — no side border.
  Inactive items are Graphite Ink and fill with Sunken on hover.
- **Mobile:** the same list inside a slide-over drawer with a modal dialog, focus
  trap, Escape-to-close, and focus return to the trigger.
- **Top bar:** 36px icon buttons, a 32px letter mark, and the export actions,
  sticky over a 90%-opaque sheet with a hairline border.

### Score Gauge (signature)
An SVG ring (168px, 14px stroke) whose arc is drawn in the score's ink hex with a
700ms ease-out dash transition, and whose centre value is set in that same hex —
one colour for the ring and the number. A 12px band label sits beneath the value,
`/100` sits beside it in Pencil Ink, and a screen-reader label is rendered in an
`sr-only` span. The module score bars repeat the treatment at 6px tall with the
same 700ms ease-out scale transition (transform: scaleX, so the bar never triggers layout).

## Do's and Don'ts

### Do:
- **Do** keep every text pair at ≥4.5:1 against the surface it ships on; check
  the sunken and `*-tint` surfaces, not just white.
- **Do** use `*-fill` only for dots and the link-ratio bar, and the `*-` ink for
  any text or gauge stroke of the same hue.
- **Do** state status twice — icon or dot plus a label — before colour.
- **Do** keep the 11px floor for metadata and 12px for anything readable.
- **Do** give every interactive target at least 24×24px of hit area, even when
  the visual mark is smaller.
- **Do** let the card be the container; group inner data with a sunken band or a
  divider.
- **Do** honour `prefers-reduced-motion` — shorten transitions, stop smooth
  scroll, and swap state instantly instead of animating it. Loading spinners
  swap their rotation for a slow opacity pulse (`.motion-pulse`) rather than
  freezing mid-turn.

### Don't:
- **Don't** introduce a second typeface or a display face; Inter plus tabular
  figures is the whole voice.
- **Don't** add a shadow to lift a surface on hover; change tone instead.
- **Don't** use Signal Violet as decoration or a background wash — it is the
  action colour and its scarcity is the point.
- **Don't** put a bordered rounded panel inside a card.
- **Don't** use `text-slate-*` / `bg-emerald-700` style raw palette utilities;
  colour resolves through the semantic tokens in `globals.css`. The one literal
  hex allowed in a component is the SERP preview's Google link blue.
- **Don't** drop below 11px, and don't use 11px for anything but uppercase
  metadata and count badges.
- **Don't** apply `opacity-*` to text to soften it; pick the next ink step.
- **Don't** draw a per-component focus ring; the global `:focus-visible` rule owns
  it.
