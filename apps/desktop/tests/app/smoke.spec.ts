import { test, expect } from '../playwright.ts'
import { launch } from './fixtures.ts'

test('desktop app starts with an isolated profile', async ({}, info) => {
  const app = await launch(info.outputPath('profile'))
  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await page.screenshot({ path: info.outputPath('landing.png') })
    const userData = await app.evaluate(({ app: electron }) => electron.getPath('userData'))
    expect(userData).toBe(info.outputPath('profile'))
  } finally { await app.close() }
})
