import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { ADMIN, signIn, STAFF } from './helpers'

const navLinks = (page: Page) => page.getByRole('navigation').getByRole('link')

test('each role sees only the pages it may open', async ({ page }) => {
  await signIn(page, STAFF)
  await expect(navLinks(page)).toHaveText(['Товари', 'Сканування', 'Потребує уваги'])
})

test('an admin sees every page, and the current one is marked', async ({ page }) => {
  await signIn(page, ADMIN)
  await expect(navLinks(page)).toHaveText([
    'Товари',
    'Сканування',
    'Інвентаризація',
    'Категорії',
    'Звіти',
    'Імпорт і експорт',
    'Журнал змін',
    'Налаштування',
    'Потребує уваги',
  ])

  await navLinks(page).filter({ hasText: 'Категорії' }).click()
  await expect(page.getByRole('heading', { name: 'Категорії', exact: true })).toBeVisible()
  await expect(navLinks(page).filter({ hasText: 'Категорії' })).toHaveAttribute('aria-current', 'page')
})

test('a signed-out visit to a page asks to sign in, then opens that page', async ({ page }) => {
  await page.goto('/categories')
  await expect(page).toHaveURL(/\/login\?redirect=\/categories$/)

  await page.getByLabel('Електронна пошта').fill(ADMIN)
  await page.getByLabel('Пароль').fill('password123')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await expect(page.getByRole('heading', { name: 'Категорії', exact: true })).toBeVisible()
})

test('a staff member is sent away from a page their role may not open', async ({ page }) => {
  await signIn(page, STAFF)
  await page.goto('/categories')
  await expect(page.getByRole('heading', { name: 'Товари' })).toBeVisible()
})

test('the desk sidebar collapses to an icon rail, keeps its link names and stays collapsed after a reload', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.getByRole('button', { name: 'Згорнути бічну панель' }).click()
  // Labels are hidden in the rail but still name each link.
  await expect(navLinks(page).filter({ hasText: 'Категорії' })).toBeVisible()
  await expect(page.getByText('Андрій Адмін')).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('button', { name: 'Розгорнути бічну панель' })).toBeVisible()
  await page.getByRole('button', { name: 'Розгорнути бічну панель' }).click()
  await expect(page.getByText('Андрій Адмін')).toBeVisible()
})

test('on a phone the menu opens from the top bar, closes after navigating, and sync stays in view', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await phone.newPage()
  await signIn(page, ADMIN)
  await expect(page.getByRole('img', { name: /Синхронізовано/ })).toBeVisible()
  await expect(page.getByRole('navigation')).toBeHidden()

  await page.getByRole('button', { name: 'Меню' }).click()
  await expect(navLinks(page).first()).toBeFocused()
  await navLinks(page).filter({ hasText: 'Категорії' }).click()
  await expect(page.getByRole('heading', { name: 'Категорії', exact: true })).toBeVisible()
  await expect(page.getByRole('navigation')).toBeHidden()

  // Esc closes it too.
  await page.getByRole('button', { name: 'Меню' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Меню' })).toBeFocused()
  await phone.close()
})
