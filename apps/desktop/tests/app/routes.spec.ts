import { test, expect } from '../playwright.ts'
import { account, launch, login, startProxy, visit, waitReady } from './fixtures.ts'
import { desktopRoutes } from '../route-table.ts'

/** DWP-035: every static desktop route renders without a crash, online and offline. */
const staticRoutes = [...new Set(desktopRoutes().filter(path => path.startsWith('/app/') && !path.includes(':') && !path.includes('*')))]
const crash = /Something went wrong|Unexpected Application Error|This page is not connected yet/i

test('every desktop route renders online and offline without errors', async ({}, info) => {
  const proxy = await startProxy(), owner = await account()
  const app = await launch(info.outputPath('profile'))
  const errors: string[] = []
  try {
    const page = await app.firstWindow()
    page.on('pageerror', error => errors.push(page.url() + ' ' + error.message))
    await login(page, owner.phone)
    await waitReady(page)
    for (const online of [true, false]) {
      proxy.online = online
      for (const path of staticRoutes) {
        await visit(page, path)
        await page.waitForTimeout(300)
        const text = await page.locator('main, body').first().innerText()
        expect.soft(text, (online ? 'online ' : 'offline ') + path).not.toMatch(crash)
      }
    }
    await page.screenshot({ path: info.outputPath('last-route.png') })
    expect(errors).toEqual([])
  } finally { await app.close(); await proxy.close() }
})
