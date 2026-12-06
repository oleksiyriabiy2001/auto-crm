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
    'Потребує уваги',
  ])

  await navLinks(page).filter({ hasText: 'Категорії' }).click()
  await expect(page.getByRole('heading', { name: 'Категорії' })).toBeVisible()
  await expect(navLinks(page).filter({ hasText: 'Категорії' })).toHaveAttribute('aria-current', 'page')
})

test('a signed-out visit to a page asks to sign in, then opens that page', async ({ page }) => {
  await page.goto('/categories')
  await expect(page).toHaveURL(/\/login\?redirect=\/categories$/)

  await page.getByLabel('Електронна пошта').fill(ADMIN)
  await page.getByLabel('Пароль').fill('password123')
  await page.getByRole('button', { name: 'Увійти' }).click()
  await expect(page.getByRole('heading', { name: 'Категорії' })).toBeVisible()
})

test('a staff member is sent away from a page their role may not open', async ({ page }) => {
  await signIn(page, STAFF)
  await page.goto('/categories')
  await expect(page.getByRole('heading', { name: 'Товари' })).toBeVisible()
})
