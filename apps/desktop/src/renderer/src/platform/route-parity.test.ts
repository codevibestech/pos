import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as C from '@pos/contracts'
import { desktopRoutes, matches, pattern, webRoutes } from '../../../../tests/route-table.ts'
import { MAIN_NAV, CREATE_MENU, SETTINGS_NAV } from '../../../../../../packages/ui/src/workspace/config/navigation.ts'

/**
 * DWP-035: every Web route and every shared navigation destination Web serves must
 * have a desktop route, unless it is listed below as an intentional difference.
 */
const WEB_ONLY: Record<string, string> = {
  '/store/:/*': 'Public shopper storefront stays on Web; desktop opens it in the default browser.',
  '/preview/store/:/*': 'Session preview of the storefront is Web-only.',
  '/preview/online-orders/*': 'Session preview of Online Orders is Web-only.',
  '/preview/online-orders/quotation/view/:': 'Session preview of Online Orders is Web-only.',
  '/preview/online-orders/quotation/history/:': 'Session preview of Online Orders is Web-only.',
  '/preview/online-orders/quotation/create/:': 'Session preview of Online Orders is Web-only.',
  [pattern(C.USER_INVITATION_ROUTE)]: 'Invitation acceptance links open on Web; account management needs a connection.',
}

const web = webRoutes(), desktop = desktopRoutes().map(pattern)

test('every Web route has a desktop route or a documented Web-only reason', () => {
  const missing = web.filter(path => !WEB_ONLY[path] && !desktop.some(route => matches(route, path)))
  assert.deepEqual(missing, [], 'Add a desktop route or a WEB_ONLY reason for: ' + missing.join(', '))
  for (const path of Object.keys(WEB_ONLY)) assert.ok(web.includes(path), 'Stale WEB_ONLY entry: ' + path)
})

test('shared navigation destinations served on Web are served on desktop', () => {
  const links = [
    ...[...MAIN_NAV, ...CREATE_MENU].flatMap(section => section.items.flatMap(item => [item, ...(item.children ?? [])])),
    ...SETTINGS_NAV,
  ].map(item => item.path)
  const servedOnWeb = links.filter(path => web.some(route => matches(route, path)))
  const missing = servedOnWeb.filter(path => !desktop.some(route => matches(route, path)))
  assert.deepEqual(missing, [], 'Desktop does not route these shared navigation links: ' + missing.join(', '))
  assert.ok(servedOnWeb.length > 20, 'navigation parsing found too few links')
})
