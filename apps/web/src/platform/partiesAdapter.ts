import { useEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, createPartySave } from '@pos/api-client'
import { partiesQuerySchema, type PartyProfile, type PartyDefinition, type PartyPreviewDraft, type PartySettingsPreview } from '@pos/contracts'
import { partyForm, partyFormInput, partyFormBank, toast, type PartyRow, type PartyIntegration } from '@pos/ui'
import { PARTIES_PATH } from '../config'
import { useAuth } from './AuthProvider'
import { sessionController } from './session'

export function usePartiesAdapter() {
  const { context } = useAuth()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const cache = useQueryClient()
  const userId = context?.userId ?? '', businessId = context?.businessId ?? ''
  const scope = `${userId}:${businessId}`
  const enabled = !!businessId && (location.pathname === PARTIES_PATH || location.pathname.startsWith(`${PARTIES_PATH}/`))
  const canWrite = context?.role === 'owner'
  const parsed = partiesQuerySchema.safeParse(Object.fromEntries(['page','search','categoryId','type','sortOrder','includeArchived'].flatMap(key => params.has(key) ? [[key, params.get(key)!]] : [])))
  const query = parsed.success ? parsed.data : partiesQuerySchema.parse({})
  const [search, setSearch] = useState(query.search)
  useEffect(() => { const timer = setTimeout(() => setSearch(query.search), 250); return () => clearTimeout(timer) }, [query.search])
  const listQuery = { ...query, search }
  const prefix = ['parties', scope] as const
  const call = <T,>(operation: Parameters<typeof sessionController.withBusiness<T>>[2]) => sessionController.withBusiness(userId, businessId, operation)
  const metadata = useQuery({ queryKey: [...prefix, 'definitions'], enabled, retry: false, queryFn: () => call(async api => {
    const read = async (kind: 'categories' | 'customFields') => {
      const result: PartyDefinition[] = []
      for (let page = 1; ; page++) {
        const response = await api.parties[kind].list({ page, perPage: 100, includeArchived: 'true' })
        result.push(...response.definitions)
        if (result.length >= response.totalCount || !response.definitions.length) return result
      }
    }
    return { categories: await read('categories'), fields: await read('customFields') }
  }) })
  const listing = useQuery({ queryKey: [...prefix, 'list', listQuery], enabled, retry: false, queryFn: () => call(api => api.parties.list(listQuery)) })
  const count = useQuery({ queryKey: [...prefix, 'count'], enabled, retry: false, queryFn: () => call(api => api.parties.list({ perPage: 1 })) })
  const categories = metadata.data?.categories ?? []
  const row = (profile: Pick<PartyProfile,'id'|'name'|'phone'|'type'|'categoryId'|'archivedAt'>): PartyRow => ({ id: profile.id, name: profile.name, phone: profile.phone ?? '', type: profile.type === 'customer' ? 'Customer' : 'Supplier', category: categories.find(item => item.id === profile.categoryId)?.name ?? '', direction: 'settled', displayBalance: '—', archived: !!profile.archivedAt })
  const editors = useRef(new Map<string, { profile: PartyProfile; draft: PartyPreviewDraft; scope: string }>())
  const commands = useRef(new Map<string, { json: string; save: ReturnType<typeof createPartySave>; scope: string }>())
  // Commands and bank data never survive account/business changes.
  const previous = useRef(scope)
  if (previous.current !== scope) { editors.current.clear(); commands.current.clear(); previous.current = scope }
  const loadEditor = async (id: string): Promise<PartyRow> => call(async api => {
    let profile = (await api.parties.get(id)).party
    const bank = canWrite ? await api.parties.bankDetails(id) : null
    if (bank && bank.version !== profile.version) {
      profile = (await api.parties.get(id)).party
      if (bank.version !== profile.version) throw new Error('Party changed while loading. Try again.')
    }
    const draft = partyForm(profile, categories.find(item => item.id === profile.categoryId)?.name ?? '', bank?.details ?? null)
    editors.current.set(`${id}:${profile.version}`, { profile, draft, scope })
    return { ...row(profile), version: profile.version, details: draft }
  })
  const detailId = enabled ? location.pathname.slice(PARTIES_PATH.length + 1) : ''
  const selected = useQuery({
    queryKey: [...prefix, 'detail', detailId, metadata.dataUpdatedAt],
    enabled: enabled && !!metadata.data && !!detailId && detailId !== 'new', retry: false,
    placeholderData: (party, previous) => previous?.queryKey[1] === scope && party?.id === detailId ? party : undefined,
    queryFn: () => loadEditor(detailId),
  })
  const refresh = async () => { await cache.invalidateQueries({ queryKey: prefix }) }
  const requireOwner = () => { if (!canWrite) throw new Error('Only the current business owner can make this change.') }
  const operations = useRef(new Map<string, { scope: string; run: () => Promise<unknown> }>())
  if ([...operations.current.values()].some(value => value.scope !== scope)) operations.current.clear()
  const stable = async (key: string, build: () => () => Promise<unknown>) => {
    requireOwner()
    let operation = operations.current.get(key)
    if (!operation) { operation = { scope, run: build() }; operations.current.set(key, operation) }
    await operation.run(); operations.current.delete(key); await refresh()
  }
  const definitions = (kind: 'categories' | 'customFields') => kind === 'categories' ? categories : metadata.data?.fields ?? []
  const saveDefinition = (kind: 'categories' | 'customFields', previous: string | null, name: string) => stable(`${kind}:${previous}:${name}`, () => {
    const found = previous === null ? null : definitions(kind).find(item => item.name === previous && !item.archivedAt)
    if (previous !== null && !found) throw new Error('Definition changed. Reload before saving.')
    const mutationId = crypto.randomUUID(), id = found?.id ?? crypto.randomUUID()
    return () => call(api => found ? api.parties[kind].rename(id, { mutationId, baseVersion: found.version, name }) : api.parties[kind].create({ id, mutationId, name }))
  })
  const lifecycle = (id: string, restore: boolean) => stable(`party:${id}:${restore}`, () => {
    let command: { mutationId: string; baseVersion: number } | undefined
    return () => call(async api => {
      command ??= { mutationId: crypto.randomUUID(), baseVersion: (await api.parties.get(id)).party.version }
      return restore ? api.parties.restore(id, command) : api.parties.archive(id, command)
    })
  })
  const integration: PartyIntegration = {
    scope, canWrite, loading: parsed.success && (listing.isFetching || metadata.isFetching) && (!listing.data || !metadata.data),
    refreshing: Boolean(listing.data && metadata.data && (listing.isFetching || metadata.isFetching)),
    error: !parsed.success ? 'Invalid party filters. Clear the URL filters and retry.'
      : listing.error || metadata.error || listing.isPaused || metadata.isPaused ? 'Could not load parties.' : '',
    retry: () => { void refresh() }, total: listing.data?.totalCount ?? 0, query,
    setQuery: changes => { const next = new URLSearchParams(params); next.set('page','1'); for (const [key,value] of Object.entries(changes)) { if (value === undefined || value === '') next.delete(key); else next.set(key,String(value)) } setParams(next, { replace: true }) },
    selected: selected.data,
    selectedLoading: !selected.data && (selected.isFetching || (!metadata.data && metadata.isFetching)),
    selectedRefreshing: Boolean(selected.data && (selected.isFetching || metadata.isFetching)),
    selectedNotFound: selected.error instanceof ApiError && selected.error.status === 404,
    selectedError: (selected.error ?? metadata.error)?.message ?? '',
    retrySelected: () => { if (metadata.data) void selected.refetch(); else void metadata.refetch() },
    loadEditor,
    filterCategory: name => { const next = new URLSearchParams(params); next.set('page','1'); const id = categories.find(row => row.name === name)?.id; if (id) next.set('categoryId',id); else next.delete('categoryId'); setParams(next, {replace:true}) },
    categoryName: categories.find(row => row.id === query.categoryId)?.name ?? 'all',
    save: async (draft, initial, operationId) => {
      requireOwner()
      const id = initial?.id
      const json = JSON.stringify(draft)
      let command = commands.current.get(operationId)
      if (command && (command.json !== json || command.scope !== scope)) throw new Error('A previous save is unresolved. Retry the unchanged form before making further changes.')
      if (!command) {
        const existing = initial ? editors.current.get(`${initial.id}:${initial.version}`) : undefined
        if (id && (!existing || existing.scope !== scope)) throw new Error('Load this party again before editing.')
        if (!id && draft.openingBalance !== '0' && draft.openingBalance !== '0.00') throw new Error('Opening balance entry is pending backend clarification.')
        const category = draft.category ? categories.find(item => item.name === draft.category) : null
        if (draft.category && !category) throw new Error('Choose an existing category.')
        const profile = partyFormInput(draft, category?.id ?? null, id ?? crypto.randomUUID(), crypto.randomUUID())
        const bank = partyFormBank(draft)
        command = { json, scope, save: createPartySave({ profile, ...(existing ? { existing: existing.profile } : {}), bank, bankChanged: JSON.stringify(bank) !== JSON.stringify(existing ? partyFormBank(existing.draft) : null), bankMutationId: crypto.randomUUID() }) }
        commands.current.set(operationId, command)
      }
      await call(api => command.save.save(api))
      commands.current.delete(operationId)
      toast.success('Party saved.'); await refresh()
    }, restore: id => lifecycle(id, true),
  }
  return enabled ? {
    partyIntegration: integration, parties: listing.data?.parties.map(row) ?? [],
    partyCategories: categories.filter(item => !item.archivedAt).map(item => item.name),
    partySettings: { milestonesEnabled: false, milestoneTemplate: 'thanks', birthdayEnabled: false, birthdayTemplate: 'smiles', customFields: (metadata.data?.fields ?? []).filter(item => !item.archivedAt).map(({ id,name }) => ({ id,name })) } satisfies PartySettingsPreview,
    partySummary: { count: count.data ? String(count.data.totalCount) : '—', collect: 'Unavailable', pay: 'Unavailable' },
    savePartyCategory: (previous: string | null, name: string) => saveDefinition('categories', previous, name),
    deletePartyCategory: (name: string) => stable(`archive-category:${name}`, () => {
      const found = categories.find(item => item.name === name && !item.archivedAt)
      if (!found) throw new Error('Category changed. Reload before archiving.')
      const command = { mutationId: crypto.randomUUID(), baseVersion: found.version }
      return () => call(api => api.parties.categories.archive(found.id, command))
    }),
    savePartySettings: (value: PartySettingsPreview) => stable(`fields:${JSON.stringify(value.customFields)}`, () => {
      const old = (metadata.data?.fields ?? []).filter(item => !item.archivedAt)
      const tasks = value.customFields.flatMap(field => {
        const existing = old.find(item => item.id === field.id)
        if (existing?.name === field.name) return []
        const mutationId = crypto.randomUUID()
        return [() => call(api => existing ? api.parties.customFields.rename(field.id, { mutationId, baseVersion: existing.version, name: field.name }) : api.parties.customFields.create({ id: field.id, mutationId, name: field.name }))]
      })
      for (const field of old.filter(field => !value.customFields.some(item => item.id === field.id))) {
        const input = { mutationId: crypto.randomUUID(), baseVersion: field.version }
        tasks.push(() => call(api => api.parties.customFields.archive(field.id, input)))
      }
      let index = 0
      return async () => { while (index < tasks.length) { await tasks[index]!(); index++ } }
    }),
    deleteParty: (id: string) => lifecycle(id, false),
  } : {}
}
