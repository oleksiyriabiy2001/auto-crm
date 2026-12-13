import { expect, test } from '@playwright/test'

import { ADMIN, PRODUCT, scan, signIn, waitForServiceWorker, waitForSync } from './helpers'

// Seeded barcode of PRODUCT (supabase/seed.sql).
const PRODUCT_BARCODE = '4011558000000'

test.beforeEach(async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await page.getByRole('link', { name: 'Інвентаризація' }).click()
  await expect(page.getByRole('heading', { name: 'Інвентаризація' })).toBeVisible()
})

// Counts one more than the ledger says (at least 1: other tests can leave the
// stock negative), so a run changes the seeded stock only a little.
test('a count done offline survives a reload and is applied as an adjustment with a note', async ({ page, context }) => {
  await waitForServiceWorker(page)
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Почати інвентаризацію' }).click()
  await scan(page, PRODUCT_BARCODE)
  const counted = page.getByLabel(`Пораховано: ${PRODUCT}`)
  await expect(counted).toHaveValue('1')

  await page.reload()
  await expect(counted).toHaveValue('1')

  const expectedText = await page.getByText(/За обліком на момент підрахунку:/).textContent() ?? ''
  // Intl may write the minus as U+2212.
  const expected = Number(/: ([-\u2212]?[\d\s,]+)/.exec(expectedText)?.[1]?.replace(/\s/g, '').replace('\u2212', '-').replace(',', '.'))
  const count = Math.max(expected, 0) + 1
  await counted.fill(String(count).replace('.', ','))
  await expect(page.getByText('Коригувань до застосування: 1')).toBeVisible()
  await page.getByRole('button', { name: 'Застосувати коригування (1)' }).click()
  await expect(page.getByText('Інвентаризацію завершено. Застосовано коригувань: 1')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Почати інвентаризацію' })).toBeVisible()

  await page.getByRole('link', { name: 'Товари' }).click()
  await page.getByRole('link', { name: PRODUCT, exact: true }).filter({ visible: true }).click()
  const row = page.getByRole('row').filter({ hasText: 'Коригування' }).filter({ hasText: 'Інвентаризація' }).first()
  await expect(row).toContainText(`+${String(count - expected).replace('.', ',')}`)

  await context.setOffline(false)
  await waitForSync(page)
})

test('cancelling a count asks again on the page, then forgets it', async ({ page }) => {
  await page.getByRole('button', { name: 'Почати інвентаризацію' }).click()
  await scan(page, PRODUCT_BARCODE)
  await page.getByRole('button', { name: 'Скасувати підрахунок' }).click()
  await page.getByRole('button', { name: 'Ні, продовжити' }).click()
  await expect(page.getByLabel(`Пораховано: ${PRODUCT}`)).toBeVisible()
  await page.getByRole('button', { name: 'Скасувати підрахунок' }).click()
  await page.getByRole('button', { name: 'Так, видалити' }).click()
  await expect(page.getByRole('button', { name: 'Почати інвентаризацію' })).toBeVisible()
})

// The panel shows the unknown code in place, so the scan only plays the tone:
// no toast says it a second time.
test('an unknown barcode during a count opens the panel, with no toast', async ({ page }) => {
  await page.getByRole('button', { name: 'Почати інвентаризацію' }).click()
  const code = `29${String(Date.now()).slice(-11)}`
  await scan(page, code)
  await expect(page.getByRole('dialog', { name: /Невідомий штрихкод/ })).toBeVisible()
  // The toast would come with the panel, in the same update; counted once,
  // since a retrying assertion would just wait for it to fade.
  expect(await page.getByRole('status').filter({ hasText: 'Невідомий штрихкод:' }).count()).toBe(0)

  await page.getByRole('dialog', { name: /Невідомий штрихкод/ }).press('Escape')
  await page.getByRole('button', { name: 'Скасувати підрахунок' }).click()
  await page.getByRole('button', { name: 'Так, видалити' }).click()
  await expect(page.getByRole('button', { name: 'Почати інвентаризацію' })).toBeVisible()
})
