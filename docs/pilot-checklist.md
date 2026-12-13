# Pilot visit checklist

For the visit to the first shop, which starts on **staging** (https://auto-crm-staging.oleksiyriabiy.workers.dev). Each item says what to do, what should happen, and what to write down if it doesn't. Anything written down becomes the next round of fixes.

## Before the visit

- [ ] **Staging runs the latest code.** Push `main` and wait for the CI `deploy-staging` job to go green. Open the staging site and check a recent change is there (for example, «Друкувати чек після кожного продажу» on the Shift page).
- [ ] **Staging won't pause during the trial.** The staging Supabase project is on the Free plan, which pauses after about a week without activity. A paused project means no syncing and no sign-in on new devices. Either upgrade it for the trial, or check the dashboard every few days and resume it. Free projects also have no backups: run `pnpm backup --env staging` after the first day's data is in.
- [ ] **The shop and its accounts exist** (see «Provisioning shops» in `docs/operations.md`):
  - `pnpm provision --env staging create-shop --shop "<name>" --email <owner> --name "<owner's name>"`, then keep the shop id
  - `pnpm provision --env staging add-user --tenant <shop id> --email <email> --name "<name>" --role staff` for each seller, `--role admin` for anyone who corrects shifts or counts stock
  - set-password links expire after about an hour, so make them on the day: `pnpm provision --env staging password-link --email <email>`
- [ ] **Bring:** a phone with a camera, a USB cable, a printed copy of the Ukrainian guide, and a few products with barcodes in case the shop's are awkward.

## At the shop

### 1. Counter computer

- [ ] **Browser:** Chrome or Edge, up to date. Note the operating system and browser version.
- [ ] **Sign-in:** each person sets their password from their link and signs in once on the counter computer. The first sign-in loads the whole shop (a few seconds for a small shop).
- [ ] **Install the app:** Chrome's install icon in the address bar (or menu → «Встановити»). It should open in its own window and appear in the Start menu or Dock.
- [ ] **Shop details:** in Налаштування, fill in the name, address, phone and ІПН/ЄДРПОУ. They print on every slip.
- [ ] **Registers and shifts:** turn on «Увімкнути каси та зміни», add the registers (one per cash drawer), and on the Shift page choose this computer's register.

### 2. Barcode scanner

- [ ] **Scans are recognised:** with any screen open (not inside a text field), scan a product. If it's unknown, the "unknown barcode" panel should open with the right code; otherwise the product opens.
  - **If nothing happens, or the code lands as typed text:** the scanner types slower than 40 ms between keys (`SCAN_MAX_KEY_GAP_MS` in `packages/core/src/barcode.ts`). Note the scanner model and whether it's USB or Bluetooth. Bluetooth scanners are often slower.
  - **If the scan opens but nothing is submitted:** the scanner isn't sending Enter after the code. Set its "Enter suffix" from the scanner's manual.
- [ ] **Keyboard layout:** switch the computer to the Ukrainian layout and scan again. Number-only codes (EAN-13) should still work.
  - **If a code with letters comes out as Cyrillic:** note which products have such codes. The fix is a scanner setting, not the app.
- [ ] **Fast scanning:** on the scan screen in «Надходження», scan the same product ten times quickly. The quantity should reach 10 with a tone each time, and no scan should be lost.

### 3. Phone camera

- [ ] On the phone, open the staging site, sign in, and on the scan screen tap «Сканувати камерою». Allow the camera.
  - It should read a barcode within a second or two in normal shop light.
  - **If it doesn't:** note the phone model and browser, and whether small or curved barcodes fail.

### 4. Receipt printer

- [ ] Follow «Setting up a shop's receipt printer» in `docs/operations.md`:
  - the printer is the default, with 80 mm paper, no margins, and headers and footers off
  - the Shift page switch is ticked on the counter computer only
- [ ] **Test sale:** sell one item with a discount, paid in parts. The slip should show the shop's details, register, seller, line, discount, «До сплати», both payments and «Не є фіскальним чеком». Nothing else from the page should print.
  - **If anything is cut off, too small or blank:** note the printer model and take a photo of the slip.
- [ ] **Return:** a «Повернення» slip should print.
- [ ] **Optional:** start Chrome with `--kiosk-printing` and check the slip prints without a dialog.

### 5. Offline at the counter

- [ ] **Work offline:** unplug the network (or turn off Wi-Fi). The sidebar status should change to «Немає зв’язку». Then:
  - sell, record a return, put cash in, and close the shift
  - each should work, marked «Не синхронізовано»
  - slips should still print
- [ ] **Reconnect:** within a minute everything should sync and the marks should go. Check the shift report on another device shows the same.
- [ ] **Note:** a device can stay signed in offline for 14 days (`OFFLINE_WINDOW_DAYS`); after that it needs the network to sign in again.

### 6. Two devices on one register

- [ ] On the phone and the computer, choose the same register. With both offline, open the shift on each, then reconnect. There should be one shift, with the first opening's cash.
- [ ] Sell on both. The shift report should show both sellers' receipts.

### 7. First-day dry run, with the owner

- [ ] **Add products by scanning:** add ten of the shop's products by scanning them. For each one, choose «Створити товар із цим штрихкодом», then fill in the name, price and cost. Note anything that slows them down (missing fields, too many fields, how long ten products take).
- [ ] **Opening counts:** start an «Інвентаризація», scan or pick those ten products, enter the counted quantities, and apply. Each product page should show the stock and an adjustment marked «Інвентаризація».
- [ ] **A day's work:** open the shift with the cash in the drawer, sell a few items (one with a discount, one by card), record a return and take cash out with a note, then close the shift with the counted cash.
- [ ] **Reports:** as admin, read the shift report together (expected against counted cash, the history), then the daily report. Try correcting a payment and cancelling a receipt so the owner sees how mistakes are fixed.
- [ ] **Change log:** check that «Журнал змін» lists the corrections.

## After the visit

- [ ] Write up everything noted above, with photos of slips and the scanner and printer models, as the next round of fixes.
- [ ] Back up staging: `pnpm backup --env staging`.
- [ ] Agree what must change before the shop moves to production («Before the first real shop» in `docs/operations.md`).
