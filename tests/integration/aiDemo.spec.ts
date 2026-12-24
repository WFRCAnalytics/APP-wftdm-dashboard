import { test, expect, type Page } from '@playwright/test'
import { DEMO_SCRIPT } from '../../src/services/ai/demoScript'

// The assistant's offline Demo on the PUBLISHED demo data (public/demo-*), the only data its script describes. Runs on the
// `public` project, so a change to the demo data that breaks the script fails here.

async function boot(page: Page) {
  await page.goto('/')
  await page.waitForFunction(
    () => (window as unknown as { __wftdm?: { appState: { get(n: string): { availableMetrics?: string[] } | undefined } } }).__wftdm?.appState.get('subarea-a')?.availableMetrics?.length,
    null,
    { timeout: 60_000 },
  )
}

async function openChat(page: Page) {
  const panel = page.getByRole('dialog', { name: 'AI assistant' })
  if (!(await panel.isVisible())) await page.getByRole('button', { name: 'Open AI assistant' }).click()
  await expect(panel).toBeVisible()
  return panel
}

test.describe('assistant demo', () => {
  test('the offline Demo provider (Try the demo button): the question is pre-filled, replies are scripted, the user only presses Send', async ({ page }) => {
    await boot(page)
    const panel = await openChat(page)
    await panel.getByTestId('ai-try-demo').click()
    const box = panel.getByLabel('Ask a question')
    await expect(panel.getByTestId('ai-demo-note')).toBeVisible()
    await expect(box).toHaveValue(DEMO_SCRIPT[0].question)
    await expect(box).toHaveJSProperty('readOnly', true)

    // every scripted question runs for real: nine succeed with a result table, the last is refused by the guard
    const questions = DEMO_SCRIPT.map((s) => s.question)
    expect(questions).toHaveLength(10)
    for (let i = 0; i < questions.length; i++) {
      await expect(box).toHaveValue(questions[i])
      await panel.getByRole('button', { name: 'Send' }).click()
      await expect(panel.getByText(DEMO_SCRIPT[i].answer.slice(0, 40))).toBeVisible({ timeout: 30_000 })
      const outcome = panel.getByTestId('ai-attempt-outcome').last()
      if (i < questions.length - 1) {
        await expect(outcome).toHaveText('Ran')
        const table = panel.getByTestId('ai-result-table').last()
        await expect(table).toBeVisible()
        // the live query returns the expected first row (and the expected row count)
        const expected = DEMO_SCRIPT[i].result!
        await expect(table.getByRole('row').nth(1).getByRole('cell').first()).toHaveText(String(expected.rows[0][0]))
        await expect(table.getByRole('row')).toHaveCount(expected.rows.length + 1)
      } else {
        await expect(outcome).toHaveText('Refused')
      }
    }
    // the first answer's table is the three-scenario comparison
    await expect(panel.getByTestId('ai-result-table').first().getByRole('row')).toHaveCount(4)

    // the script cycles
    await expect(box).toHaveValue(questions[0])

    // leaving the demo returns to the not-set-up state
    await panel.getByRole('button', { name: 'Exit demo' }).click()
    await expect(panel.getByTestId('ai-unconfigured')).toBeVisible()
  })
})
