---
name: Auto CRM
description: A calm, dense, light working app for auto-shop stock, signed by product codes framed like number plates.
colors:
  ground: "#e9eef6"
  surface: "#ffffff"
  surface-muted: "#f2f6fc"
  line: "#d9e1ee"
  line-soft: "#eef2f8"
  line-strong: "#7f8ba0"
  ink: "#15213a"
  ink-muted: "#47536b"
  ink-subtle: "#5f6a81"
  accent: "#1f4fa3"
  accent-hover: "#193f84"
  accent-tint: "#e3ebf8"
  rail: "#1e2430"
  rail-raised: "#363c48"
  rail-line: "#343b49"
  rail-ink: "#c7cdd8"
  rail-ink-strong: "#ffffff"
  rail-muted: "#98a1b2"
  success: "#1d7a45"
  success-tint: "#e2f3e9"
  warning: "#8f5600"
  warning-tint: "#fdf1dc"
  danger: "#b8232b"
  danger-hover: "#9a1d24"
  danger-tint: "#fbe4e3"
  backdrop: "rgb(21 33 58 / 0.45)"
  series-1: "#257de0"
  series-2: "#f47230"
typography:
  headline:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.333
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  title:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  section:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: "tnum"
  body:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  body-dense:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.429
    fontFeature: "tnum"
  label:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.429
    fontFeature: "tnum"
  table-head:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.333
    fontFeature: "tnum"
  plate:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.08em"
    fontFeature: "tnum"
  plate-lg:
    fontFamily: "Onest Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.08em"
    fontFeature: "tnum"
rounded:
  plate: "3px"
  sm: "4px"
  plate-lg: "5px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  hairline: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  page-x: "32px"
  page-y: "28px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-muted}"
  button-danger:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.danger}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-danger-hover:
    backgroundColor: "{colors.danger-tint}"
  button-link:
    textColor: "{colors.accent}"
    rounded: "{rounded.sm}"
  button-danger-link:
    textColor: "{colors.danger}"
    rounded: "{rounded.sm}"
  button-rail:
    textColor: "{colors.rail-ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-rail-hover:
    backgroundColor: "{colors.rail-raised}"
    textColor: "{colors.rail-ink-strong}"
  button-lg:
    rounded: "{rounded.md}"
    padding: "12px 20px"
  button-sm:
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  input-disabled:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.ink-subtle}"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "16px"
  empty-state:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-subtle}"
    rounded: "{rounded.lg}"
    padding: "24px"
  table-head:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.accent}"
    typography: "{typography.table-head}"
    padding: "10px 16px"
  table-row-hover:
    backgroundColor: "{colors.surface-muted}"
  plate-code:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.plate}"
    rounded: "{rounded.plate}"
    padding: "2px 6px"
  plate-code-lg:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.plate-lg}"
    rounded: "{rounded.plate-lg}"
    padding: "4px 10px"
  pending-badge:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.warning}"
    rounded: "{rounded.sm}"
    padding: "1px 6px"
  error-alert:
    backgroundColor: "{colors.danger-tint}"
    textColor: "{colors.danger}"
    typography: "{typography.body-dense}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  notice-success:
    backgroundColor: "{colors.success}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
  notice-warning:
    backgroundColor: "{colors.warning}"
    textColor: "{colors.surface}"
  notice-error:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.surface}"
  segmented-option-active:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent}"
    rounded: "{rounded.sm}"
    padding: "4px 12px"
  sidebar:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.rail-ink}"
    width: "240px"
  sidebar-rail:
    backgroundColor: "{colors.rail}"
    width: "64px"
  nav-item-active:
    backgroundColor: "{colors.rail-raised}"
    textColor: "{colors.rail-ink-strong}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  confirm-dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "24px"
    width: "448px"
---

# Design System: Auto CRM

## Overview

**Creative North Star: "The Parts Counter Ledger"**

Auto CRM is a working tool for a shop's stock: a storekeeper at a desk with a USB scanner, a mechanic in the bay with a phone. The system is calm and dense. A graphite sidebar holds the shell. The work happens on a cool blue-grey ground under white panels, and plate blue marks the one thing to do next, the current selection, and the column headers. Everything else is deep ink on white, set in Onest with tabular figures so stock, prices and quantities line up in columns.

The signature is the product code framed like a number plate: a thin ink border, letter-spaced semibold type, never broken across lines. It is the one decorative device, and it carries real data. Colour beyond blue appears only when it means something: green for done, amber for low stock and unconfirmed work, red for negative stock, errors and destructive actions.

The system is light only. Shop bays are bright and offices run on daylight, so there is no dark theme and no `dark:` variant anywhere in the build; the only dark surface is the sidebar (and the phone's top bar). The user ruled out a playful consumer look, grey corporate ERP, a dark "tech" look and airy desk layouts.

**Key Characteristics:**
- Graphite sidebar beside a blue-grey ground under white panels.
- One accent, plate blue, for primary actions, selection, current page and table headers.
- Onest everywhere, tabular figures by default.
- Product codes in plate frames, the system's only ornament.
- Dense rows (14px table text, 8px row padding) at the desk; 44px and larger targets on the phone's scan screen.
- Flat panels outlined by a 1px line; shadows only on floating layers.
- State colours only where they carry meaning.

## Colors

A cool, low-chroma blue-grey family with one saturated blue, a graphite shell, and three state colours held back for meaning. Every text pair is checked at 4.5:1 or better and field borders at 3:1 (noted in `src/styles/main.css`). Screens use these tokens only; ESLint refuses Tailwind's raw palette classes.

### Primary
- **Plate Blue** (accent): primary buttons, links, the active option of a segmented control, the product table's column headers, focus outlines, caret, checkbox fill. Its darker **Plate Blue Pressed** (accent-hover) is the hover and active state of primary buttons. **Plate Blue Wash** (accent-tint) is the background of a selected option and of text selection.

### Neutral
- **Blue-Grey Ground** (ground): the page behind everything, and the PWA manifest's background colour.
- **Panel White** (surface): panels, tables, fields, cards, the dialog. Also the text colour on blue and on toasts.
- **Cool Mist** (surface-muted): table header band, row hover, secondary button hover, disabled fields.
- **Panel Line** (line): the 1px outline round panels and segmented controls.
- **Soft Rule** (line-soft): dividers between table rows; secondary button press.
- **Field Edge** (line-strong): borders of inputs, selects, textareas and secondary buttons, at 3:1 against white.
- **Deep Ink** (ink): body text, headings, plate frames and plate text.
- **Muted Ink** (ink-muted): small table headers on secondary tables, inactive segmented options, the select chevron.
- **Subtle Ink** (ink-subtle): counts beside headings, units after quantities, empty-state text, placeholders, missing values (an em dash).

### The Graphite Shell
- **Graphite** (rail): the sidebar and the phone's top bar; also the PWA theme colour and the app icon tile.
- **Graphite Raised** (rail-raised): the current nav item and hover on any dark control.
- **Graphite Rule** (rail-line): the divider above the sidebar's sync block.
- **Rail Ink** (rail-ink), **Rail White** (rail-ink-strong), **Rail Muted** (rail-muted): nav labels; the logo, wordmark, current page and unsynced counts; the shop name, last-sync time and the offline dot.

### States
- **Done Green** (success), with **Green Wash** (success-tint): synced dot, positive movement quantities, success toasts, the password-reset confirmation.
- **Low-Stock Amber** (warning), with **Amber Wash** (warning-tint): low stock, the dashed "not yet synced" badge, sync errors, warning toasts.
- **Negative Red** (danger), its pressed shade (danger-hover) and **Red Wash** (danger-tint): negative stock, negative movement quantities, field errors, error alerts, the attention badge in the nav, destructive buttons and links, sign-in-required banners.
- **Backdrop** (backdrop): deep ink at 45% behind the confirm dialog.
- **Chart Series** (series-1 blue, series-2 orange): the two series of the movements chart. Series 2 falls below 3:1 on white, so every chart ships a table view.

### Named Rules
**The One Blue Rule.** Plate blue is the only accent. It marks what to do next, what is selected, and where you are. It is never decoration, never a background fill for a panel, and never a second shade of state.

**The Meaning-Only Colour Rule.** Green, amber and red appear only when they say something about stock, sync or an error. A row is never tinted for style.

**The Tokens-Only Rule.** Colours come only from the `@theme` tokens. A new colour is a new token with its contrast checked, never a raw palette class.

## Typography

**Display Font:** none (headings use the body family)
**Body Font:** Onest Variable (with ui-sans-serif, system-ui, sans-serif), self-hosted and precached so it works offline.

**Character:** One humanist grotesque at four weights does all the work. Tabular figures are switched on for the whole page, so numbers in tables, cards and the sync block line up without per-cell classes.

### Hierarchy
- **Headline** (700, 24px, tight tracking -0.025em): the one page heading ("Товари", "Сканування"), often with a subtle-ink count beside it.
- **Title** (700, 20px, tight tracking): the sign-in card heading and the scanned product's name on the scan card.
- **Section** (600, 16px): headings inside panels (history, barcodes, summary).
- **Body** (400, 16px, 1.5): forms, dialog messages, default text.
- **Body dense** (400, 14px): table rows, alerts, toasts, the sidebar's sync block.
- **Label** (500, 14px): field labels above every control, small buttons, toasts.
- **Table head** (600, 12px, plate blue): the product table's sortable column headers. Secondary tables use 14px medium in muted ink instead.
- **Plate** (600, 12px, 0.08em tracking, line-height 1) and **Plate large** (600, 20px): product codes; see Components.
- **Wordmark** (700, 18px, tight tracking, rail white): "Auto CRM" beside the logo mark.

### Named Rules
**The Tabular Figures Rule.** `font-variant-numeric: tabular-nums` is set on the root and never turned off. Numeric columns are right-aligned, with the unit in 12px subtle ink after the number.

**The No-Caps Rule.** No uppercase labels, no letter-spaced eyebrows. The only letter-spaced text is a plate code (and barcodes at a slight 0.025em).

## Layout

A two-part shell: the graphite sidebar and the work area.

- **Sidebar:** 240px wide on screens 768px and up, sticky at full height. It collapses to a 64px icon rail; the choice is remembered per device. Below 768px it becomes a 288px slide-in menu opened from a 56px graphite top bar.
- **Work area:** content capped at 1280px and centred, with 16px side and 20px top padding on phones, 32px and 28px from 768px. Single-task pages narrow further (448 to 896px). Any sync banner sits at the very top of the work area, full width. Notices float as a toast at the bottom: right on desk, centred on phones.
- **Density:** the desk is dense on purpose. Table cells are 16px left and right and 8px top and bottom; panels pad 16px; empty states and the dialog pad 24px. Gaps between controls are 8 or 12px. The spacing scale is Tailwind's 4px step.
- **Phone:** the product table becomes a list of cards (12px padding). The scan screen uses large targets: mode buttons at least 44px tall in a two-column grid that becomes four columns from 640px, and the large button size.

## Elevation & Depth

Flat by default. Depth comes from tone (white panels on the blue-grey ground, graphite against both) and from a 1px panel line, not from shadows.

### Shadow Vocabulary
- **Floating layer** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): the confirm dialog only, over the backdrop.
- **Lift** (`box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): the sign-in card on the empty ground, and the chart tooltip.

### Named Rules
**The Outline-Not-Shadow Rule.** Panels, tables, cards and segmented controls in the work area are outlined by a 1px line and never carry a shadow. A shadow means the layer floats above the page.

## Shapes

Gently rounded, with radius growing with size: small controls inside groups 4px, buttons and fields 6px, empty-state boxes 8px, panels, tables, cards and the dialog 12px. Status dots and the nav badge are fully round. The plate frame has its own tighter corners (3px, 5px large) so it reads as a stamped tag rather than a button. The logo is the same idea: "AC" in monoline strokes inside a rounded plate frame (96 by 56, 10-unit corner radius), rendered as a mask so it takes the text colour.

Icons are Lucide line icons, 18px with a 1.75 stroke by default (16px inside alerts and notices, 14px for sort arrows), sitting 8px from their label.

## Components

### Buttons
Quiet and solid; one blue button per view at most.
- **Shape:** gently rounded (6px); icon and text 8px apart; colour transitions over 150ms.
- **Primary:** plate blue with white text, medium weight, 8px by 16px; darkens to the pressed blue on hover and press.
- **Secondary:** white with a field-edge border and ink text; cool mist on hover, soft rule on press.
- **Danger:** white with a 40% red border and red text; red wash on hover. Used for destructive confirmation, never filled red.
- **Link and danger link:** bare blue or red text that underlines on hover (row actions such as "Редагувати" and "Видалити").
- **Rail:** for the graphite sidebar and top bar: rail ink text, graphite raised with rail white on hover.
- **Sizes:** large (12px by 20px, 16px semibold) for the phone scan screen; medium (default); small (6px by 12px, 14px); icon (a 42px square, as tall as a field beside it) for an icon alone, which then needs an `aria-label`.
- **Disabled:** stays readable at 55% opacity with a not-allowed cursor.
- **Focus:** a 2px plate-blue outline offset by 2px, from the base layer, on every focusable element.

### Segmented control
A white strip outlined in panel line holding plain buttons; the selected one is plate-blue text on the blue wash (4px corners), the others muted ink that turn ink on hover. Exposes its state with `aria-pressed`. One shared component, `SegmentedControl` (`v-model`, `options`, `label`): medium (4px by 12px, 14px) for Active/Deleted on the product list; large (44px tall targets, two per row on phones) for the scan modes.

### Inputs / Fields
- **Style:** white, field-edge border (3:1), 6px corners, 8px by 12px padding, 16px ink text, subtle-ink placeholder.
- **Focus:** border turns plate blue plus a 3px plate-blue ring at 20%.
- **Error:** border turns red, focus ring red at 20%; the message sits under the field in 14px red, inside the label so it is read with the field name.
- **Disabled:** cool mist background, subtle ink text.
- **Select:** same shell, system arrow removed for a Lucide chevron in muted ink, 12px from the right edge.
- **Label:** every field has a visible 14px medium label 4px above it.

### Cards / Containers
- **Corner Style:** 12px (8px for empty-state boxes).
- **Background:** white on the blue-grey ground.
- **Shadow Strategy:** none; a 1px panel-line ring (see Elevation).
- **Internal Padding:** 16px; empty states 24px, centred, in subtle ink.

### Tables
The product table is the desk's main surface: a white 12px-cornered panel with a cool-mist header band of 12px semibold plate-blue sortable headers (a 14px arrow shows the sort), rows divided by soft rules, cool mist on row hover, plate code first, the name as an ink link that turns blue and underlines on hover, stock right-aligned in semibold with amber for low and red for negative, price right-aligned.

### Navigation
The sidebar stacks the logo mark (36px) and wordmark, the shop name in rail muted, icon-and-label links (medium weight, 6px corners, 12px gap), then the sync block above a graphite rule, the user, sign-out and the collapse control. The current page is graphite raised with rail white text; hover is the same. A red pill shows the count of items needing attention; in the rail it moves to the icon's corner. In the rail, labels become tooltips and accessible names.

### Plate Code (signature)
The product code as a number plate: white fill, ink frame (1.5px, 3px corners, 2px by 6px padding) with 12px semibold ink text tracked at 0.08em and line-height 1, never wrapped. Every SKU in the app renders through it. The large size (2px frame, 5px corners, 4px by 10px, 20px text) is used only for the scanned product on the scan screen, read at arm's length.

### Pending badge
A small dashed amber outline on white with 12px medium amber text, marking a row the server has not confirmed yet. Dashed so it never reads as low stock or an error.

### Sync status
On the graphite shell: a coloured dot (green synced, blue syncing, rail muted offline, amber error, red sign-in needed) with its label, unsynced and rejected counts in rail white, and the last sync time. In the icon rail and phone top bar it shrinks to the dot and the unsynced count, with the full words as its accessible name.

### Error alert
Red wash, red 14px text, 6px corners, 8px by 12px, a 16px alert icon; announced as an alert. Errors always appear next to what failed.

### Toast
One app-wide toast floating at the bottom of the screen, 24px from the right and bottom edge on desk and 16px from each side on phones, at most 448px wide: success green, warning amber or error red, 8px corners with the floating-layer shadow, white 14px medium text (each pair at 6:1 or better) with a 16px icon, 12px by 16px padding. It fades in (150ms, none with reduced motion), shows for 2.5 seconds, and a new one replaces it. It is announced as a status and never takes focus.

### Confirm dialog
A native modal dialog: white, 12px corners, 24px padding, at most 448px wide, the floating-layer shadow over the deep-ink backdrop. The message, then Cancel (secondary) and the action (primary, or danger when destructive), right-aligned. Cancel has focus first; Esc cancels. Cancel says what it keeps instead ("Залишити чек") when "Скасувати" would read like the action.

### Named Rules
**The Plate Signature Rule.** Every product code renders as a plate tag through the shared component, and the plate frame is used for nothing else. Large plates appear only on the scan screen.

**The Toast Rule.** The toast confirms what was just done (a movement or a scan list recorded, a stocktake applied, a price or the settings saved) and reports results the user cannot see where they are (a scan, a restore from the deleted list, a category delete, a removed barcode). Confirmations are never written inline. Errors stay inline next to what failed. A scan whose result already shows in place plays only the tone.

**The Confirm Rule.** No browser dialogs. Actions that need confirming go through the one shared confirm dialog; a small choice inside a form may be confirmed inline on the page.

## Do's and Don'ts

### Do:
- **Do** use the tokens only: ground under white panels, plate blue for the next action and the selection, ink for text.
- **Do** render every product code through the plate tag, at 12px; use the large plate only for the scanned product.
- **Do** outline work-area containers with a 1px panel line and 12px corners; keep them shadowless.
- **Do** keep numbers tabular and right-aligned, with the unit in small subtle ink after them.
- **Do** colour stock amber when low and red when negative, and mark unconfirmed rows with the dashed pending badge.
- **Do** keep sync status visible everywhere: full in the open sidebar, compact in the rail and on the phone.
- **Do** use Lucide line icons at 18px with a 1.75 stroke, and give icon-only buttons an accessible name.
- **Do** give phone scan targets at least 44px and use the large button size there.

### Don't:
- **Don't** add a dark theme or `dark:` variants; the only dark surfaces are the sidebar and the phone's top bar.
- **Don't** introduce a second accent, raw palette classes, or state colours used for decoration.
- **Don't** put shadows on panels, tables or cards; shadows belong to the dialog, the sign-in card and tooltips.
- **Don't** use uppercase labels, eyebrows or letter-spaced headings; letter spacing belongs to plate codes.
- **Don't** use text glyphs (arrows, ticks) as icons.
- **Don't** use `window.confirm` or `alert`, and don't report errors in the toast.
- **Don't** spread the desk layout out: airy padding and oversized rows are ruled out.
