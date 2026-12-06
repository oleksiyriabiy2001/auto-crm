import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { ADMIN, signIn, waitForSync } from './helpers'

const unique = () => crypto.randomUUID().slice(0, 8)

const createCategory = async (page: Page, name: string, parent?: string): Promise<void> => {
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Додати' }) })
  await form.getByLabel('Назва категорії').fill(name)
  await form.getByLabel('Батьківська категорія').selectOption({ label: parent ?? 'Верхній рівень' })
  await form.getByRole('button', { name: 'Додати' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: name }).first()).toBeVisible()
}

// The inline form of the category being edited.
const editForm = (page: Page) => page.locator('form').filter({ has: page.getByRole('button', { name: 'Зберегти' }) })

test('an admin creates, nests, renames, moves, deletes and restores categories', async ({ page }) => {
  const id = unique()
  const parent = `E2E група ${id}`
  const child = `E2E підгрупа ${id}`
  const other = `E2E інша ${id}`
  await signIn(page, ADMIN)
  await page.getByRole('navigation').getByRole('link', { name: 'Категорії' }).click()

  // A blank name is explained.
  await page.getByRole('button', { name: 'Додати' }).click()
  await expect(page.getByRole('alert')).toHaveText('Вкажіть назву категорії')

  await createCategory(page, parent)
  await createCategory(page, other)
  await createCategory(page, child, parent)

  // A category can't move under itself or its own subcategory.
  await page.getByRole('listitem').filter({ hasText: parent }).filter({ hasNotText: child }).getByRole('button', { name: 'Редагувати' }).click()
  const parentOptions = editForm(page).getByLabel('Батьківська категорія').locator('option')
  await expect(parentOptions.filter({ hasText: `${parent} / ${child}` })).toHaveCount(0)
  await expect(parentOptions.filter({ hasText: other })).toHaveCount(1)
  await editForm(page).getByRole('button', { name: 'Скасувати' }).click()

  // Rename the subcategory and move it under the other group.
  await page.getByRole('listitem').filter({ hasText: child }).getByRole('button', { name: 'Редагувати' }).click()
  await editForm(page).getByLabel('Назва категорії').fill(`${child} 2`)
  await editForm(page).getByLabel('Батьківська категорія').selectOption({ label: other })
  await editForm(page).getByRole('button', { name: 'Зберегти' }).click()
  await expect(editForm(page)).toHaveCount(0)
  await expect(page.getByLabel('Батьківська категорія').locator('option').filter({ hasText: `${other} / ${child} 2` })).toHaveCount(1)

  // Delete the other group: the dialog names it, and Cancel keeps it.
  const deleteOther = page.getByRole('listitem').filter({ hasText: other }).filter({ hasNotText: child }).getByRole('button', { name: 'Видалити' })
  await deleteOther.click()
  await expect(page.getByRole('dialog')).toContainText(`«${other}»`)
  await page.getByRole('dialog').getByRole('button', { name: 'Скасувати' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(deleteOther).toBeVisible()

  // Confirmed, it is deleted; then restore it.
  await deleteOther.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Видалити' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Категорію «${other}» видалено` })).toBeVisible()
  const deleted = page.getByRole('heading', { name: 'Видалені категорії' }).locator('xpath=following-sibling::ul[1]')
  await expect(deleted.getByRole('listitem').filter({ hasText: other })).toBeVisible()
  await deleted.getByRole('listitem').filter({ hasText: other }).getByRole('button', { name: 'Відновити' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Категорію «${other}» відновлено` })).toBeVisible()
  await expect(page.getByLabel('Батьківська категорія').locator('option').filter({ hasText: other }).first()).toBeAttached()

  await expect(page.getByText(/Не синхронізовано/)).toHaveCount(0, { timeout: 15_000 })
  await waitForSync(page)
})
