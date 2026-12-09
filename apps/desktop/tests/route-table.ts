import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import * as C from '@pos/contracts'

/** Route tables parsed from the Web and desktop App.tsx files (DWP-035 parity checks). */
// Works from both node:test (ESM) and Playwright (CommonJS): walk up to the workspace root.
function workspaceRoot(start = process.cwd()): string {
  if (existsSync(join(start, 'pnpm-workspace.yaml'))) return start + '/'
  const parent = dirname(start)
  if (parent === start) throw new Error('pnpm workspace root not found')
  return workspaceRoot(parent)
}
const root = workspaceRoot()
const read = (path: string) => readFileSync(root + path, 'utf8')
const webConfig = Object.fromEntries([...read('apps/web/src/config.ts').matchAll(/export const (\w+) = '([^']+)'/g)].map(m => [m[1], m[2]]))
const constants: Record<string, unknown> = { ...C, ...webConfig, PARTIES_PATH: C.WORKSPACE_PARTIES_PATH }

function resolve(expression: string): string {
  const literal = expression.match(/^["'`](.*)["'`]$/s)
  if (literal && !literal[1]!.includes('${')) return literal[1]!
  const template = expression.match(/^`\$\{(\w+)\}(.*)`$/)
  if (template) return value(template[1]!) + template[2]
  const sum = expression.match(/^(\w+)(?:\s*\+\s*['"]([^'"]*)['"])?$/)
  if (sum) return value(sum[1]!) + (sum[2] ?? '')
  throw new Error('Unsupported route expression: ' + expression)
}
function value(name: string) {
  const found = constants[name]
  if (typeof found !== 'string') throw new Error('Unknown route constant: ' + name)
  return found
}
/** Absolute route paths of an App.tsx; paths after the `/app` layout are its children. */
export function routePaths(file: string) {
  const source = read(file)
  const layout = source.indexOf('path="/app"')
  return [...source.matchAll(/<Route path=(?:"([^"]*)"|\{(.*?)\}\s+element=)/g)].map(match => {
    const raw = match[1] ?? resolve(match[2]!.trim())
    return raw.startsWith('/') ? raw : (match.index > layout ? '/app/' + raw : '/' + raw)
  }).filter(path => path !== '/app/*' && path !== '/app')
}
export function pattern(path: string) { return path.replace(/:\w+/g, ':').replace(/\/+$/, '') || '/' }
export function matches(route: string, path: string) {
  const r = pattern(route).split('/'), p = pattern(path).split('/')
  if (r.at(-1) === '*') return p.length >= r.length - 1 && r.slice(0, -1).every((part, i) => part === ':' ? p[i] !== undefined : part === p[i])
  return r.length === p.length && r.every((part, i) => part === ':' || part === p[i])
}
export const webRoutes = () => routePaths('apps/web/src/App.tsx').map(pattern)
export const desktopRoutes = () => routePaths('apps/desktop/src/renderer/src/App.tsx')
