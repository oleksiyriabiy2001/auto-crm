---
version: 1
slug: "src"
primary_target: "src"
related_targets: []
---

# Auto CRM app (signed-in app and its scan screen)

Mode: Operate. Surfaces: the app shell with the product list at the desk; the scan screen on a phone. Every other screen inherits this world.

Audience and job: a shop owner or storekeeper at a desk PC with a USB scanner finds, receives, sells and counts parts; a mechanic in the bay scans one-handed on a phone. Success: stock and sync state are trusted at a glance, and a dense list stays instant.

Constraints: Ukrainian only, UAH only, offline-first PWA, light screens (bright bays, office daylight). The user ruled out a playful consumer look, grey corporate ERP, a dark "tech" look, and airy desk layouts. Errors stay inline; one app-wide notice line for results that are not visible in place.

Decided since the direction lock: the logo is option A, "Plate tag" (`.impeccable/mocks/logo/mark-a.svg`, approved 6 Dec 2026, shipped as `src/assets/brand/logo-mark.svg`); the colour values are the `@theme` tokens in `src/styles/main.css` (graphite `#1e2430`, ground `#e9eef6`, plate blue `#1f4fa3`); icons are Lucide (`@lucide/vue`), 18px with a 1.75 stroke.

## Direction contract

THESIS: A calm, dense working app whose signature is product codes framed like number plates. It refuses the category's white-and-grey admin with one stray blue accent.

OWN-WORLD: A collapsible graphite sidebar tinted towards slate; a cool blue-grey ground under white panels; plate blue for primary actions, selection and table headers; deep ink text; amber and red only for low and negative stock. Onest throughout with tabular figures; codes in thin ink-framed, letter-spaced plate tags; one-stroke line icons.

STORY: The storekeeper sees what is in stock, finds a part by name, code or scan, records a movement, and trusts the number and the sync state without thinking. The mechanic scans and reads stock one-handed.

FIRST VIEWPORT: Desk: graphite sidebar (wordmark, shop, icon-and-label navigation with the attention badge, sync status and collapse control at its foot); on the blue-grey ground, the "Товари" heading with its count and "Додати товар" top right, a filter row, then a dense white table: plate-tag code, name, stock with low or negative colour, price. Phone: graphite top bar with a menu button; the scan screen with mode tabs, a large camera button, and the last scanned product with its code in a large plate frame.

FORM: Number-plate world, toned down; from the user-requested safer lineup (card 1, "Plate codes"), combined by the user with card 2's graphite sidebar and card 1's Onest type and blue-grey palette. seed:332f54120e376d2c

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
