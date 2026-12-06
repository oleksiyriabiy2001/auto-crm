import { expect, test } from '@playwright/test'

import { STAFF } from './helpers'

// Local Supabase delivers auth emails to Mailpit (supabase/config.toml).
const MAILPIT = 'http://127.0.0.1:54324'
// No other test signs in as the owner, so its reset emails are this file's.
const OWNER = 'owner@example.com'

interface MailpitMessage { ID: string, Created: string }

// The link in the newest email to `to` sent after `since`.
const resetLink = async (to: string, since: Date): Promise<string> => {
  let link: string | undefined
  await expect.poll(async () => {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    const { messages } = await search.json() as { messages: MailpitMessage[] }
    const latest = messages.find((message) => new Date(message.Created) >= since)
    if (!latest) return undefined
    const message = await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json() as { Text: string }
    link = /https?:\/\/\S+verify\S+/.exec(message.Text)?.[0]
    return link
  }, { timeout: 15_000 }).toBeDefined()
  return link ?? ''
}

test('a wrong password is explained, and the user stays at sign-in', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Електронна пошта').fill(STAFF)
  await page.getByLabel('Пароль').fill('not-the-password')
  await page.getByRole('button', { name: 'Увійти' }).click()

  await expect(page.getByRole('alert')).toHaveText('Неправильна пошта або пароль')
  await expect(page).toHaveURL(/\/login$/)
})

test('empty or malformed fields are flagged before anything is sent', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Електронна пошта').fill('not-an-email')
  await page.getByRole('button', { name: 'Увійти' }).click()

  await expect(page.getByText('Вкажіть коректну електронну пошту')).toBeVisible()
  await expect(page.getByText('Вкажіть пароль')).toBeVisible()
  await expect(page.getByLabel('Електронна пошта')).toHaveAttribute('aria-invalid', 'true')
})

test('a forgotten password: the email\'s link opens the new-password form, which checks the password', async ({ page }) => {
  const since = new Date(Date.now() - 1_000)
  await page.goto('/login')
  await page.getByRole('link', { name: 'Забули пароль?' }).click()
  await page.getByLabel('Електронна пошта').fill(OWNER)
  await page.getByRole('button', { name: 'Надіслати посилання' }).click()
  await expect(page.getByRole('status')).toHaveText(/лист із посиланням уже надіслано/)

  await page.goto(await resetLink(OWNER, since))
  await expect(page.getByRole('heading', { name: 'Новий пароль' })).toBeVisible()

  await page.getByLabel('Новий пароль').fill('short')
  await page.getByLabel('Повторіть пароль').fill('different')
  await page.getByRole('button', { name: 'Зберегти пароль' }).click()
  await expect(page.getByText('Пароль має містити щонайменше 8 символів')).toBeVisible()
  await expect(page.getByText('Паролі не збігаються')).toBeVisible()

  // The seeded password again: the server refuses it, so the account stays
  // as other tests expect it.
  await page.getByLabel('Новий пароль').fill('password123')
  await page.getByLabel('Повторіть пароль').fill('password123')
  await page.getByRole('button', { name: 'Зберегти пароль' }).click()
  await expect(page.getByRole('alert')).toHaveText('Новий пароль має відрізнятися від поточного')
})

test('an invalid or expired link explains itself and offers a new one', async ({ page }) => {
  await page.goto('/set-password')
  await expect(page.getByRole('alert')).toHaveText('Посилання недійсне або застаріло.')
  await page.getByRole('link', { name: 'Надіслати нове посилання' }).click()
  await expect(page.getByRole('heading', { name: 'Відновлення пароля' })).toBeVisible()
})
