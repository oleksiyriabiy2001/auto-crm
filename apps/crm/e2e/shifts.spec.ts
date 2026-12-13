import type { BrowserContext, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { ADMIN, openProduct, PRODUCT, signIn, STAFF, waitForServiceWorker, waitForSync } from './helpers'

// Cash registers and shifts, part A. The tests share the seeded shop with
// every other spec, so this one turns shifts off and deletes its register
// before it ends.

const unique = () => crypto.randomUUID().slice(0, 8)

// Back online until the changes made offline reached the server: the status
// line's unsynced count, seen while still offline, is gone. Seen first,
// because a count not shown yet would pass at once with changes still waiting.
const goOnline = async (context: BrowserContext, page: Page): Promise<void> => {
  await expect(page.getByText(/Не синхронізовано: \d/)).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText(/Не синхронізовано: \d/)).toBeHidden({ timeout: 15_000 })
}

// The change just made on this page reached the server: its badge shows from
// the save (the sync waits 500 ms after a write) until the server has it.
const pageSynced = async (page: Page): Promise<void> => {
  const badge = page.getByRole('main').getByText('Не синхронізовано', { exact: true })
  await expect(badge.first()).toBeVisible()
  await expect(badge).toHaveCount(0, { timeout: 15_000 })
}

const chooseRegister = async (page: Page, register: string): Promise<void> => {
  await page.goto('/shift')
  await page.getByLabel('Каса на цьому пристрої').selectOption({ label: register })
}

const openShift = async (page: Page, cash: string): Promise<void> => {
  await page.getByLabel('Гроші в касі на початку, грн').fill(cash)
  await page.getByRole('button', { name: 'Відкрити зміну' }).click()
  await expect(page.getByText(/Зміну відкрито о/)).toBeVisible()
}

// One unit of the seeded product, at 290,00, less any discount; paid one way,
// or 'Частинами' with the card part given.
const sell = async (page: Page, payment: string, discount = '', card = ''): Promise<void> => {
  await page.getByRole('link', { name: 'Товари', exact: true }).click()
  await openProduct(page, PRODUCT)
  await page.getByLabel('Тип').selectOption({ label: 'Продаж' })
  await page.getByLabel('Кількість').fill('1')
  await page.getByLabel('Спосіб оплати').selectOption({ label: payment })
  await page.getByLabel('Знижка, грн').fill(discount)
  if (card) await page.getByLabel('Карткою, грн').fill(card)
  await page.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(page.getByText('Записано: Продаж')).toBeVisible()
}

test('two devices open one shift offline and sell; the admin\'s report adds it up, late sale included', async ({ browser }) => {
  // Two devices, offline and back, twice: longer than the usual limit.
  test.setTimeout(90_000)
  const register = `Каса ${unique()}`
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin, ADMIN)
  await waitForSync(admin)
  await waitForServiceWorker(admin)

  // The admin turns shifts on and adds a register.
  await admin.goto('/settings')
  await expect(admin.getByLabel('Назва магазину')).not.toHaveValue('')
  await admin.getByLabel('Увімкнути каси та зміни').check()
  await admin.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(admin.getByText('Налаштування збережено')).toBeVisible()
  await admin.getByRole('textbox', { name: 'Нова каса' }).fill(register)
  await admin.getByRole('button', { name: 'Додати касу' }).click()
  await expect(admin.getByText(register, { exact: true })).toBeVisible()
  await pageSynced(admin)

  const staffContext = await browser.newContext()
  const staff = await staffContext.newPage()
  await signIn(staff, STAFF)
  await waitForSync(staff)
  await waitForServiceWorker(staff)

  // Both devices at the same register, offline: each opens the shift and sells.
  await chooseRegister(admin, register)
  await chooseRegister(staff, register)
  await adminContext.setOffline(true)
  await staffContext.setOffline(true)
  await openShift(staff, '300')
  await sell(staff, 'Картка')
  // Part by card, the rest in cash: 100,00 + 190,00.
  await sell(staff, 'Частинами', '', '100')
  await openShift(admin, '500')
  // A discount can't be more than the purchase; 50,00 off is fine.
  await admin.getByRole('link', { name: 'Товари', exact: true }).click()
  await openProduct(admin, PRODUCT)
  await admin.getByLabel('Тип').selectOption({ label: 'Продаж' })
  await admin.getByLabel('Кількість').fill('1')
  await admin.getByLabel('Знижка, грн').fill('10000')
  await admin.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(admin.getByText('Знижка більша за суму покупки.')).toBeVisible()
  await sell(admin, 'Готівка', '50')

  // The staff device reaches the server first, so its opening stays.
  await goOnline(staffContext, staff)
  await goOnline(adminContext, admin)

  // The admin's device goes offline again; meanwhile staff close the shift
  // with the count, never shown what it should be.
  await adminContext.setOffline(true)
  await staff.goto('/shift')
  await expect(staff.getByText(/Зміну відкрито о/)).toBeVisible()
  await expect(staff.getByText(/Має бути/)).toHaveCount(0)
  // 300,00 opening + 290,00 − 50,00 sold for cash + 190,00, the cash part of
  // the split sale.
  await staff.getByLabel('Гроші в касі зараз, грн').fill('730')
  await staff.getByRole('button', { name: 'Закрити зміну' }).click()
  await staff.getByRole('dialog').getByRole('button', { name: 'Закрити зміну' }).click()
  await expect(staff.getByText(/Зміну закрито о/)).toBeVisible()
  await pageSynced(staff)

  // The offline admin device still sells: after the close, so it is late.
  await sell(admin, 'Готівка')
  await goOnline(adminContext, admin)

  // Staff cannot open the report.
  await staff.goto('/reports/shifts')
  await expect(staff.getByRole('heading', { name: 'Товари' })).toBeVisible()

  // The admin's report: both sellers, totals by payment, cash compared, the
  // late sale shown and left out of the expected cash.
  await admin.goto('/reports')
  await admin.getByRole('link', { name: 'Зміни' }).click()
  const card = admin.getByRole('region', { name: register })
  await expect(card.getByText('Перераховано', { exact: true })).toBeVisible()
  await expect(card.getByText('Каса зійшлася.')).toBeVisible()
  await expect(card.getByText(/^Продажі після закриття зміни: 1/)).toBeVisible()
  await expect(card.getByRole('row').filter({ hasText: 'Андрій Адмін' })).toContainText('чеків: 2')
  await expect(card.getByRole('row').filter({ hasText: 'Андрій Адмін' })).toContainText('знижки: 50,00')
  await expect(card.getByText(/Знижки: 50,00/)).toBeVisible()
  await expect(card.getByRole('row').filter({ hasText: 'Сергій Механік' })).toContainText('чеків: 2')
  // Card: 290,00 + 100,00; cash: 240,00 + 190,00 + the late 290,00.
  await expect(card.getByRole('row').filter({ hasText: 'Картка' })).toContainText('390,00')
  await expect(card.getByRole('row').filter({ hasText: 'Готівка' })).toContainText('720,00')
  await expect(card.getByText('На початку зміни: 300,00 грн.')).toBeVisible()
  // The register's receipts of the day: what was sold, when and how.
  await card.getByText('Чеки (4)').click()
  const receipts = card.locator('details').getByRole('row').filter({ hasText: PRODUCT })
  await expect(receipts).toHaveCount(4)
  await expect(receipts.filter({ hasText: 'після закриття' })).toHaveCount(1)
  // Exact case: the split receipt's "картка" must not match.
  await expect(receipts.filter({ hasText: /Картка/ })).toContainText('Сергій Механік')
  await expect(receipts.filter({ hasText: 'Частинами' })).toContainText('готівка 190,00 грн, картка 100,00 грн')
  await expect(receipts.filter({ hasText: '50,00' })).toContainText('Андрій Адмін')
  await card.screenshot({ path: 'test-results/shift-report.png' })

  // The daily report takes the discount off too.
  await admin.goto('/reports/daily')
  await expect(admin.getByText('Знижки', { exact: true })).toBeVisible()

  // Back as the seed left it: the register gone, then shifts off. Changes are
  // sent in order, so once the settings are synced the deletion is too.
  await admin.goto('/settings')
  await expect(admin.getByLabel('Назва магазину')).not.toHaveValue('')
  await admin.getByRole('listitem').filter({ hasText: register }).getByRole('button', { name: 'Видалити' }).click()
  await admin.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await expect(admin.getByText(register, { exact: true })).toBeHidden()
  await admin.getByLabel('Увімкнути каси та зміни').uncheck()
  await admin.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(admin.getByText('Налаштування збережено')).toBeVisible()
  await pageSynced(admin)

  await staffContext.close()
  await adminContext.close()
})

test('a refund gives money back from the shift: off its revenue and, in cash, off the expected cash', async ({ page }) => {
  test.setTimeout(60_000)
  const register = `Каса ${unique()}`
  await signIn(page, ADMIN)
  await waitForSync(page)

  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  await page.getByLabel('Увімкнути каси та зміни').check()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
  await page.getByRole('textbox', { name: 'Нова каса' }).fill(register)
  await page.getByRole('button', { name: 'Додати касу' }).click()
  await expect(page.getByText(register, { exact: true })).toBeVisible()
  await chooseRegister(page, register)
  await openShift(page, '500')

  // Sold for 290,00 in cash; brought back, 250,00 given back in cash.
  await sell(page, 'Готівка')
  await page.getByLabel('Тип').selectOption({ label: 'Повернення' })
  await page.getByLabel('Кількість').fill('1')
  await page.getByLabel('Як повернули гроші').selectOption({ label: 'Готівка' })
  await page.getByLabel('Сума повернення, грн').fill('250')
  await page.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(page.getByText('Записано: Повернення')).toBeVisible()

  await page.goto('/reports/shifts')
  const card = page.getByRole('region', { name: register })
  await expect(card.getByText(/Повернення: 250,00/)).toBeVisible()
  // 500,00 opening + 290,00 − 250,00.
  await expect(card.getByText('540,00 грн').first()).toBeVisible()
  await card.getByText('Чеки й повернення (2)').click()
  const refundRow = card.locator('details').getByRole('row').filter({ hasText: 'повернення' })
  await expect(refundRow).toContainText('-250,00')
  await expect(refundRow).toContainText('Готівка')

  // Back as the seed left it: the register gone, then shifts off.
  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  await page.getByRole('listitem').filter({ hasText: register }).getByRole('button', { name: 'Видалити' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await expect(page.getByText(register, { exact: true })).toBeHidden()
  await page.getByLabel('Увімкнути каси та зміни').uncheck()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
  await pageSynced(page)
})

// The big stock figure on the product page, as a number.
const stockOf = async (page: Page): Promise<number> => {
  await page.getByRole('link', { name: 'Товари', exact: true }).click()
  await openProduct(page, PRODUCT)
  const text = await page.getByText('Залишок', { exact: true }).locator('xpath=following-sibling::p[1]').innerText()
  return Number(text.replace(/[^\d,-]/g, '').replace(',', '.'))
}

test('cash taken out counts in the shift; an admin corrects its cash, a receipt\'s payment, and cancels a receipt', async ({ page }) => {
  test.setTimeout(90_000)
  const register = `Каса ${unique()}`
  await signIn(page, ADMIN)
  await waitForSync(page)

  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  await page.getByLabel('Увімкнути каси та зміни').check()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
  await page.getByRole('textbox', { name: 'Нова каса' }).fill(register)
  await page.getByRole('button', { name: 'Додати касу' }).click()
  await expect(page.getByText(register, { exact: true })).toBeVisible()
  await chooseRegister(page, register)
  await openShift(page, '500')

  // Two sales of 290,00 in cash, then 50,00 taken out for a supplier.
  await sell(page, 'Готівка')
  await sell(page, 'Готівка')
  const stockAfterSales = await stockOf(page)
  await page.goto('/shift')
  await page.getByRole('button', { name: 'Вилучення' }).click()
  await page.getByLabel('Сума, грн').fill('50')
  await page.getByLabel('Навіщо').fill('Постачальнику')
  await page.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(page.getByText('Записано вилучення 50,00 грн')).toBeVisible()
  // 500,00 + 580,00 − 50,00, counted right.
  await page.getByLabel('Гроші в касі зараз, грн').fill('1030')
  await page.getByRole('button', { name: 'Закрити зміну' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Закрити зміну' }).click()
  await expect(page.getByText(/Зміну закрито о/)).toBeVisible()
  await pageSynced(page)

  await page.goto('/reports/shifts')
  const card = page.getByRole('region', { name: register })
  await expect(card.getByText(/Вилучено: 50,00/)).toBeVisible()
  await expect(card.getByText('Каса зійшлася.')).toBeVisible()

  // The opening cash was 400,00, not 500,00.
  await card.getByRole('button', { name: 'Виправити суми готівки' }).click()
  await card.getByLabel('На початку зміни, грн').fill('400')
  await card.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Суми готівки виправлено')).toBeVisible()
  await expect(card.getByText(/Суму на початку зміни виправлено: було 500,00/)).toBeVisible({ timeout: 15_000 })
  await expect(card.getByText('Надлишок 100,00 грн.')).toBeVisible()

  // The first receipt was paid by card; the second was recorded by mistake.
  await card.getByText(/Чеки, повернення та гроші в касі \(3\)/).click()
  const history = card.locator('details')
  const receipts = history.getByRole('row').filter({ has: page.getByRole('button', { name: 'Змінити оплату' }) })
  await receipts.first().getByRole('button', { name: 'Змінити оплату' }).click()
  await history.getByLabel('Як оплатили').selectOption({ label: 'Картка' })
  await history.getByRole('button', { name: 'Зберегти оплату' }).click()
  await expect(page.getByText('Оплату чека змінено')).toBeVisible()
  await expect(history.getByText(/оплату змінено, було: Готівка/)).toBeVisible({ timeout: 15_000 })

  await receipts.nth(1).getByRole('button', { name: 'Скасувати чек' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Скасувати чек' }).click()
  await expect(page.getByText('Чек скасовано')).toBeVisible()
  await expect(history.getByRole('row').filter({ hasText: /скасовано/ })).toHaveCount(1)
  // One receipt by card left; in the drawer 400,00 − 50,00.
  await expect(card.getByText('290,00 грн').first()).toBeVisible()
  await expect(card.getByText('350,00 грн').first()).toBeVisible()
  await pageSynced(page)
  expect(await stockOf(page)).toBe(stockAfterSales + 1)

  // Back as the seed left it: the register gone, then shifts off.
  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  await page.getByRole('listitem').filter({ hasText: register }).getByRole('button', { name: 'Видалити' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await expect(page.getByText(register, { exact: true })).toBeHidden()
  await page.getByLabel('Увімкнути каси та зміни').uncheck()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
  await pageSynced(page)
})

test('a computer that prints receipts prints a slip after each sale, and only that', async ({ page }) => {
  test.setTimeout(60_000)
  const register = `Каса ${unique()}`
  // The print dialog can't be driven: count the calls instead.
  await page.addInitScript(() => {
    const counted = window as Window & { prints?: number }
    counted.prints = 0
    window.print = () => {
      counted.prints = (counted.prints ?? 0) + 1
    }
  })
  const prints = () => page.evaluate(() => (window as Window & { prints?: number }).prints ?? 0)
  await signIn(page, ADMIN)
  await waitForSync(page)

  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  const shopName = await page.getByLabel('Назва магазину').inputValue()
  await page.getByLabel('Увімкнути каси та зміни').check()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
  await page.getByRole('textbox', { name: 'Нова каса' }).fill(register)
  await page.getByRole('button', { name: 'Додати касу' }).click()
  await expect(page.getByText(register, { exact: true })).toBeVisible()
  await chooseRegister(page, register)
  await openShift(page, '500')
  await page.getByLabel('Друкувати чек після кожного продажу').check()

  await sell(page, 'Картка', '40')
  await expect.poll(prints).toBe(1)
  await page.emulateMedia({ media: 'print' })
  const slip = page.getByText('Не є фіскальним чеком').locator('..')
  await expect(slip).toBeVisible()
  await expect(slip).toContainText(shopName)
  await expect(slip).toContainText(`Каса: ${register}`)
  await expect(slip).toContainText(PRODUCT)
  await expect(slip).toContainText(/До сплати\s*250,00/)
  await expect(slip).toContainText('Картка')
  // The page itself stays off the paper.
  await expect(page.getByRole('main')).toBeHidden()
  await page.emulateMedia({ media: 'screen' })

  // Turned off on this computer: a sale prints nothing. Through the menu, as
  // a reload would reset the count.
  await page.getByRole('link', { name: 'Зміна', exact: true }).click()
  await page.getByLabel('Друкувати чек після кожного продажу').uncheck()
  await sell(page, 'Готівка')
  expect(await prints()).toBe(1)

  // Back as the seed left it: the register gone, then shifts off.
  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  await page.getByRole('listitem').filter({ hasText: register }).getByRole('button', { name: 'Видалити' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await expect(page.getByText(register, { exact: true })).toBeHidden()
  await page.getByLabel('Увімкнути каси та зміни').uncheck()
  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
  await pageSynced(page)
})
