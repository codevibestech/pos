import {
  startDownloadSchema, downloadManifestSchema, downloadPageSchema, downloadPageQuerySchema,
  uploadBatchSchema, uploadBatchResponseSchema, commandLookupSchema, type UploadBatchInput,
  offlineGrantInputSchema, offlineGrantRequestSchema, offlineGrantResponseSchema,
  createStaffSchema, putStaffAttendanceSchema, putStaffSettingsSchema, staffAttendanceEntrySchema,
  staffAttendanceParamsSchema, staffAttendanceQuerySchema, staffAttendanceResponseSchema,
  staffListQuerySchema, staffListResponseSchema, staffMemberSchema, staffPath,
  staffSettingsResponseSchema, updateStaffSchema, staffDailyQuerySchema, staffDailyResponseSchema,
  type CreateStaffInput, type UpdateStaffInput, type StaffListInput, type StaffDailyInput,
  type PutStaffAttendanceInput, type PutStaffSettingsInput,
  cancelQuotationSchema, convertQuotationSchema, createQuotationSchema, quotationListQuerySchema, quotationListResponseSchema,
  quotationPath, quotationSchema, updateQuotationSchema, type ConvertQuotationInput, type CreateQuotationInput, type UpdateQuotationInput,
  cashBankEntryResponseSchema, cashBankStatementQuerySchema, cashBankStatementSchema, cashBankSummarySchema, createCashBankEntrySchema,
  type CashBankStatementInput, type CreateCashBankEntryInput,
  itemSerialQuerySchema,
  itemSerialOpeningSchema,
  itemSerialListResponseSchema,
  itemSerialOpeningResponseSchema,
  type ItemSerialQuery,
  type ItemSerialOpening,
  itemSettingsResponseSchema,
  patchItemSettingsSchema,
  type PatchItemSettingsInput,
  itemBatchListQuerySchema,
  itemBatchMutationSchema,
  itemBatchListResponseSchema,
  itemBatchMutationResponseSchema,
  type ItemBatchListQuery,
  type ItemBatchMutation,
  createItemCategorySchema,
  updateItemCategorySchema,
  itemCategoryPath,
  itemCategoriesResponseSchema,
  itemCategoryResponseSchema,
  type CreateItemCategoryInput,
  type UpdateItemCategoryInput,
  accountProfileResponseSchema,
  patchAccountProfileSchema,
  type PatchAccountProfileInput,
  inventoryListResponseSchema,
  inventorySearchQuerySchema,
  inventorySearchResponseSchema,
  type InventorySearchQuery,
  adjustStockSchema,
  createGodownSchema,
  godownPath,
  godownResponseSchema,
  godownsResponseSchema,
  openingStockSchema,
  patchGodownSchema,
  stockBalanceQuerySchema,
  stockBalanceResponseSchema,
  stockHistoryQuerySchema,
  stockHistoryResponseSchema,
  stockWriteResponseSchema,
  transferStockSchema,
  type AdjustStockRequest,
  type CreateGodownRequest,
  type OpeningStockRequest,
  type PatchGodownRequest,
  type StockBalanceQuery,
  type StockHistoryQuery,
  type TransferStockRequest,
  financialReportQuerySchema,
  outstandingResponseSchema,
  ageingResponseSchema,
  type FinancialReportQuery,
  allocatePaymentSchema,
  cancelTransactionSchema,
  createTransactionPaymentSchema,
  createTransactionReturnSchema,
  createTransactionSchema,
  partyLedgerQuerySchema,
  partyLedgerResponseSchema,
  type PartyLedgerQuery,
  partyBalanceQuerySchema,
  partyBalanceResponseSchema,
  paymentAllocationResponseSchema,
  transactionPath,
  transactionResponseSchema,
  previewInvoiceSchema,
  previewInvoiceResponseSchema,
  transactionsQuerySchema,
  transactionsResponseSchema,
  type AllocatePaymentInput,
  type CancelTransactionInput,
  type CreateTransactionInput,
  type PreviewInvoiceInput,
  type CreateTransactionPaymentInput,
  type CreateTransactionReturnInput,
  type PartyBalanceQuery,
  type TransactionsQuery,
  apiPath,
  apiRoutes,
  reviseInvoiceSchema,
  invoiceHistoryQuerySchema,
  invoiceHistoryResponseSchema,
  type ReviseInvoiceInput,
  type InvoiceHistoryQuery,
  itemPath,
  accountContextResponseSchema,
  healthResponseSchema,
  otpRequestResponseSchema,
  authConfigResponseSchema,
  businessCatalogsResponseSchema,
  businessCreatedResponseSchema,
  businessProfileResponseSchema,
  createBusinessSchema,
  createItemSchema,
  errorResponseSchema,
  itemResponseSchema,
  uuidSchema,
  itemPricingResponseSchema,
  patchItemPricingSchema,
  putItemPartyPriceSchema,
  deleteItemPartyPriceSchema,
  type PatchItemPricingInput,
  type PutItemPartyPriceInput,
  type DeleteItemPartyPriceInput,
  itemsResponseSchema,
  loginSchema,
  patchBusinessSchema,
  pullQuerySchema,
  pullResponseSchema,
  refreshSchema,
  registerSchema,
  requestOtpSchema,
  sessionResponseSchema,
  switchBusinessSchema,
  verifyOtpSchema,
  type SessionResponse,
  type CreateBusinessInput,
  type CreateItemRequest,
  type LoginInput,
  type PatchBusinessInput,
  type RegisterInput,
  type SwitchBusinessInput,
  type UpdateItemRequest,
  type VerifyOtpInput,
  updateItemSchema,
  deleteItemSchema,
  type DeleteItemRequest,
  restoreItemSchema,
  itemActivityResponseSchema,
  type RestoreItemRequest,
  onlineStoreSettingsResponseSchema,
  onlineCheckoutSchema,
  onlineInvoicePreviewResponseSchema,
  onlineInvoicePreviewSchema,
  onlineInvoiceResponseSchema,
  onlineInvoiceSubmitSchema,
  onlineOrderCancelSchema,
  onlineOrderDetailResponseSchema,
  onlineOrderPath,
  merchantOnlineOrdersQuerySchema,
  merchantOnlineOrdersResponseSchema,
  onlineOrderSubmitResponseSchema,
  onlineOrderSubmitSchema,
  onlineQuoteResponseSchema,
  shopperLoginSchema,
  shopperOrdersQuerySchema,
  shopperOrdersResponseSchema,
  onlineShopperProfileResponseSchema,
  saveOnlineShopperProfileSchema,
  shopperRegisterSchema,
  shopperSessionSchema,
  storefrontPath,
  type OnlineCheckoutInput,
  type OnlineInvoicePreviewInput,
  type OnlineInvoiceSubmitInput,
  type OnlineOrderCancelInput,
  type OnlineOrderSubmitInput,
  type MerchantOnlineOrdersQuery,
  type ShopperLoginInput,
  type ShopperOrdersQuery,
  type SaveOnlineShopperProfileInput,
  type ShopperRegisterInput,
  patchOnlineStoreSchema,
  storefrontCatalogPath,
  storefrontCatalogQuerySchema,
  storefrontCatalogResponseSchema,
  type PatchOnlineStoreInput,
  type StorefrontCatalogQuery,
  invoiceSettingsResponseSchema,
  invoiceSettingsCatalogsSchema,
  patchInvoiceSettingsSchema,
  type PatchInvoiceSettingsInput,
  bankAccountPath,
  bankAccountsQuerySchema,
  bankAccountsResponseSchema,
  bankAccountResponseSchema,
  createBankAccountSchema,
  patchBankAccountSchema,
  archiveBankAccountSchema,
  paymentQrResponseSchema,
  type BankAccountsQuery,
  type CreateBankAccountInput,
  type PatchBankAccountInput,
  type ArchiveBankAccountInput,
  userManagementPath,
  acceptInvitationPath,
  membersQuerySchema,
  invitationsQuerySchema,
  userActivitiesQuerySchema,
  userActivityFiltersSchema,
  memberResponseSchema,
  membersResponseSchema,
  invitationsResponseSchema,
  invitationResponseSchema,
  invitationDeliveryResponseSchema,
  userRolesResponseSchema,
  userManagementSummarySchema,
  userActivitiesResponseSchema,
  userActivityStatsResponseSchema,
  createUserInvitationSchema,
  patchMemberSchema,
  memberMutationSchema,
  acceptUserInvitationSchema,
  acceptUserInvitationResponseSchema,
  type MembersQuery,
  type InvitationsQuery,
  type UserActivitiesQuery,
  type UserActivityFilters,
  type CreateUserInvitationInput,
  type PatchMemberInput,
  type MemberMutationInput,
  type AcceptUserInvitationInput,
  partyPath,
  partyDefinitionPath,
  partiesQuerySchema,
  partySummaryQuerySchema, partySummaryResponseSchema, type PartySummaryQuery,
  partiesResponseSchema,
  partyResponseSchema,
  createPartyOpeningEntrySchema,
  createPartySchema,
  patchPartySchema,
  partyMutationSchema,
  partyBankDetailsResponseSchema,
  setPartyBankDetailsSchema,
  partyBankMutationResponseSchema,
  partyDefinitionsQuerySchema,
  partyDefinitionsResponseSchema,
  partyDefinitionResponseSchema,
  createPartyDefinitionSchema,
  renamePartyDefinitionSchema,
  type PartiesQuery,
  type CreatePartyInput,
  type PatchPartyInput,
  type CreatePartyOpeningEntryInput,
  type PartyMutationInput,
  type SetPartyBankDetailsInput,
  type PartyDefinitionsQuery,
  type CreatePartyDefinitionInput,
  type RenamePartyDefinitionInput,
} from "@pos/contracts";

export interface TokenStorage {
  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  saveTokens(access: string, refresh: string): Promise<void>;
  clearTokens(): Promise<void>;
}
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
interface ResponseParser<T> {
  parse(value: unknown): T;
}
export type ApiRequestOptions<T> = RequestInit & {
  auth?: boolean;
  responseSchema?: ResponseParser<T>;
  bodyFactory?: () => Promise<string>;
};

/** Portable transport; callers inject environment configuration and secure storage. */
export function createApiClient(options: {
  baseUrl: string;
  tokens: TokenStorage;
  fetch?: typeof fetch;
  onSession?: (session: SessionResponse) => Promise<void>;
  beforeRefresh?: () => Promise<void>;
  onRefreshRejected?: () => Promise<void>;
}) {
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const request = options.fetch ?? fetch;
  const tokens = options.tokens;
  let refreshing: Promise<string | null> | null = null;

  async function responseError(response: Response): Promise<ApiError> {
    const parsed = errorResponseSchema.safeParse(await response.json().catch(() => null));
    const validationDetails = parsed.success ? parsed.data.error.issues?.flatMap(issue => {
      if (!issue || typeof issue !== 'object' || !('message' in issue) || typeof issue.message !== 'string') return [];
      const path = 'path' in issue && Array.isArray(issue.path) && issue.path.every(part => typeof part === 'string' || typeof part === 'number') ? issue.path.join('.') : '';
      return [(path ? path + ': ' : '') + issue.message];
    }).slice(0, 20).join('\n') : undefined;
    return new ApiError(
      response.status,
      parsed.success ? parsed.data.error.code : "error",
      parsed.success ? (parsed.data.error.message ?? (validationDetails || response.statusText || 'Request failed')) : (response.statusText || 'Request failed'),
    );
  }
  async function refreshSession(): Promise<string | null> {
    const refreshToken = await tokens.getRefreshToken();
    if (!refreshToken) return null;
    await options.beforeRefresh?.();
    const response = await request(baseUrl + apiPath(apiRoutes.auth, "refresh"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(refreshSchema.parse({ refreshToken })),
    });
    if (response.status === 401 || response.status === 403) {
      await tokens.clearTokens();
      return null;
    }
    if (!response.ok) {
      if (response.status < 500) await options.onRefreshRejected?.();
      throw await responseError(response);
    }
    const session = sessionResponseSchema.parse(await response.json());
    await tokens.saveTokens(session.accessToken, session.refreshToken);
    await options.onSession?.(session);
    return session.accessToken;
  }
  async function refreshAfter(failedToken: string | null): Promise<string | null> {
    const current = await tokens.getAccessToken();
    if (current && current !== failedToken) return current;
    // All concurrent 401s share one rotation, preventing refresh-family reuse.
    refreshing ??= refreshSession().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }
  async function api<T = unknown>(path: string, init: ApiRequestOptions<T> = {}): Promise<T> {
    const { auth = true, responseSchema, bodyFactory, ...rest } = init;
    const send = async (token: string | null) => {
      const headers = new Headers(rest.headers);
      if (!headers.has("content-type")) headers.set("content-type", "application/json");
      if (token) headers.set("authorization", `Bearer ${token}`);
      return request(baseUrl + path, { ...rest, ...(bodyFactory ? { body: await bodyFactory() } : {}), headers });
    };
    const access = auth ? await tokens.getAccessToken() : null;
    let response = await send(access);
    if (response.status === 401 && auth) {
      const refreshed = await refreshAfter(access);
      if (!refreshed) throw new ApiError(401, "unauthorized", "Session expired");
      response = await send(refreshed);
    }
    if (!response.ok) throw await responseError(response);
    if (response.status === 204) return undefined as T;
    const data: unknown = await response.json();
    return responseSchema ? responseSchema.parse(data) : (data as T);
  }
  const jsonRequest = <T>(
    path: string,
    method: string,
    input: unknown,
    responseSchema: ResponseParser<T>,
    auth = true,
  ) => api(path, { method, body: JSON.stringify(input), responseSchema, auth });
  const shopperHeaders = (shopperToken: string) => ({ authorization: `Bearer ${shopperToken}` });
  const shopperPost = <T>(
    path: string,
    shopperToken: string,
    input: unknown,
    responseSchema: ResponseParser<T>,
  ) => api(path, {
    method: "POST", auth: false, headers: shopperHeaders(shopperToken),
    body: JSON.stringify(input), responseSchema,
  });

  function partyDefinitionClient(
    paths: typeof apiRoutes.partyCategories | typeof apiRoutes.partyCustomFields,
  ) {
    return {
      list: (input: PartyDefinitionsQuery = {}) =>
        api(apiPath(paths, "collection") + queryString(partyDefinitionsQuerySchema.parse(input)), {
          responseSchema: partyDefinitionsResponseSchema,
        }),
      create: (input: CreatePartyDefinitionInput) =>
        jsonRequest(
          apiPath(paths, "collection"),
          "POST",
          createPartyDefinitionSchema.parse(input),
          partyDefinitionResponseSchema,
        ),
      rename: (id: string, input: RenamePartyDefinitionInput) =>
        jsonRequest(
          partyDefinitionPath(paths, "byId", id),
          "PATCH",
          renamePartyDefinitionSchema.parse(input),
          partyDefinitionResponseSchema,
        ),
      archive: (id: string, input: PartyMutationInput) =>
        jsonRequest(
          partyDefinitionPath(paths, "archive", id),
          "POST",
          partyMutationSchema.parse(input),
          partyDefinitionResponseSchema,
        ),
      restore: (id: string, input: PartyMutationInput) =>
        jsonRequest(
          partyDefinitionPath(paths, "restore", id),
          "POST",
          partyMutationSchema.parse(input),
          partyDefinitionResponseSchema,
        ),
    };
  }
  return {
    api,
    health: () =>
      api(apiPath(apiRoutes.ops, "health"), { auth: false, responseSchema: healthResponseSchema }),
    auth: {
      offlineGrant: (input: import('@pos/contracts').OfflineGrantInput) => {
        const requestInput = offlineGrantInputSchema.parse(input);
        return api(apiPath(apiRoutes.auth, 'offlineGrant'), { method: 'POST', responseSchema: offlineGrantResponseSchema,
          bodyFactory: async () => JSON.stringify(offlineGrantRequestSchema.parse({ ...requestInput, refreshToken: await tokens.getRefreshToken() })) });
      },
      refresh: (refreshToken: string) =>
        jsonRequest(
          apiPath(apiRoutes.auth, "refresh"),
          "POST",
          refreshSchema.parse({ refreshToken }),
          sessionResponseSchema,
          false,
        ),
      config: () =>
        api(apiPath(apiRoutes.auth, "config"), {
          auth: false,
          responseSchema: authConfigResponseSchema,
        }),
      requestRegistrationOtp: (phone: string) =>
        jsonRequest(
          apiPath(apiRoutes.auth, "registrationOtp"),
          "POST",
          requestOtpSchema.parse({ phone }),
          otpRequestResponseSchema,
          false,
        ),
      register: (input: RegisterInput) =>
        jsonRequest(
          apiPath(apiRoutes.auth, "register"),
          "POST",
          registerSchema.parse(input),
          sessionResponseSchema,
          false,
        ),
      login: (input: LoginInput) =>
        jsonRequest(
          apiPath(apiRoutes.auth, "login"),
          "POST",
          loginSchema.parse(input),
          sessionResponseSchema,
          false,
        ),
      requestOtp: (phone: string) =>
        api(apiPath(apiRoutes.auth, "otpRequest"), {
          method: "POST",
          auth: false,
          body: JSON.stringify(requestOtpSchema.parse({ phone })),
          responseSchema: otpRequestResponseSchema,
        }),
      verifyOtp: (input: VerifyOtpInput) =>
        jsonRequest(
          apiPath(apiRoutes.auth, "otpVerify"),
          "POST",
          verifyOtpSchema.parse(input),
          sessionResponseSchema,
          false,
        ),
      switchBusiness: (input: SwitchBusinessInput) =>
        jsonRequest(
          apiPath(apiRoutes.auth, "switchBusiness"),
          "POST",
          switchBusinessSchema.parse(input),
          sessionResponseSchema,
          false,
        ),
      logout: (refreshToken: string) =>
        api<void>(apiPath(apiRoutes.auth, "logout"), {
          method: "POST",
          auth: false,
          body: JSON.stringify(refreshSchema.parse({ refreshToken })),
        }),
    },
    account: {
      profile: () =>
        api(apiPath(apiRoutes.account, "profile"), {
          responseSchema: accountProfileResponseSchema,
        }),
      updateProfile: (input: PatchAccountProfileInput) =>
        jsonRequest(
          apiPath(apiRoutes.account, "profile"),
          "PATCH",
          patchAccountProfileSchema.parse(input),
          accountProfileResponseSchema,
        ),
      me: () =>
        api(apiPath(apiRoutes.account, "me"), { responseSchema: accountContextResponseSchema }),
      createBusiness: (input: CreateBusinessInput) =>
        jsonRequest(
          apiPath(apiRoutes.account, "businesses"),
          "POST",
          createBusinessSchema.parse(input),
          businessCreatedResponseSchema,
        ),
    },
    businesses: {
      current: () =>
        api(apiPath(apiRoutes.businesses, "current"), {
          responseSchema: businessProfileResponseSchema,
        }),
      catalogs: () =>
        api(apiPath(apiRoutes.businesses, "catalogs"), {
          responseSchema: businessCatalogsResponseSchema,
        }),
      patch: (input: PatchBusinessInput) =>
        jsonRequest(
          apiPath(apiRoutes.businesses, "current"),
          "PATCH",
          patchBusinessSchema.parse(input),
          businessProfileResponseSchema,
        ),
    },
    itemSettings: {
      current: () =>
        api(apiPath(apiRoutes.businesses, "itemSettings"), {
          responseSchema: itemSettingsResponseSchema,
        }),
      patch: (input: PatchItemSettingsInput) =>
        jsonRequest(
          apiPath(apiRoutes.businesses, "itemSettings"),
          "PATCH",
          patchItemSettingsSchema.parse(input),
          itemSettingsResponseSchema,
        ),
    },
    staff: {
      list: (input: StaffListInput = {}) =>
        api(apiPath(apiRoutes.staff, "collection") + queryString(staffListQuerySchema.parse(input)), {
          responseSchema: staffListResponseSchema,
        }),
      create: (input: CreateStaffInput) =>
        jsonRequest(apiPath(apiRoutes.staff, "collection"), "POST", createStaffSchema.parse(input), staffMemberSchema),
      get: (staffId: string) =>
        api(staffPath("member", staffId), { responseSchema: staffMemberSchema }),
      update: (staffId: string, input: UpdateStaffInput) =>
        jsonRequest(staffPath("member", staffId), "PATCH", updateStaffSchema.parse(input), staffMemberSchema),
      daily: (input: StaffDailyInput) =>
        api(apiPath(apiRoutes.staff, "daily") + queryString(staffDailyQuerySchema.parse(input)), {
          responseSchema: staffDailyResponseSchema,
        }),
      attendance: (staffId: string, month: string) =>
        api(staffPath("attendance", staffId) + queryString(staffAttendanceQuerySchema.parse({ month })), {
          responseSchema: staffAttendanceResponseSchema,
        }),
      saveAttendance: (staffId: string, date: string, input: PutStaffAttendanceInput) => {
        const params = staffAttendanceParamsSchema.parse({ staffId, date });
        return jsonRequest(staffPath("day", params.staffId, params.date), "PUT", putStaffAttendanceSchema.parse(input), staffAttendanceEntrySchema);
      },
      settings: () =>
        api(apiPath(apiRoutes.staff, "settings"), { responseSchema: staffSettingsResponseSchema }),
      saveSettings: (input: PutStaffSettingsInput) =>
        jsonRequest(apiPath(apiRoutes.staff, "settings"), "PUT", putStaffSettingsSchema.parse(input), staffSettingsResponseSchema),
    },
    /** Cash & Bank (DWP-040): derived balances and statements; owner-only. */
    cashBank: {
      summary: () => api(apiPath(apiRoutes.cashBank, "summary"), { responseSchema: cashBankSummarySchema }),
      statement: (input: CashBankStatementInput) =>
        api(apiPath(apiRoutes.cashBank, "statement") + queryString(cashBankStatementQuerySchema.parse(input)), {
          responseSchema: cashBankStatementSchema,
        }),
      createEntry: (input: CreateCashBankEntryInput) =>
        jsonRequest(apiPath(apiRoutes.cashBank, "entries"), "POST", createCashBankEntrySchema.parse(input), cashBankEntryResponseSchema),
    },
    quotations: {
      list: (input: { status?: "open" | "converted" | "cancelled"; limit?: number; offset?: number } = {}) =>
        api(apiPath(apiRoutes.quotations, "collection") + queryString(quotationListQuerySchema.parse(input)), {
          responseSchema: quotationListResponseSchema,
        }),
      get: (quotationId: string) => api(quotationPath(quotationId), { responseSchema: quotationSchema }),
      create: (input: CreateQuotationInput) =>
        jsonRequest(apiPath(apiRoutes.quotations, "collection"), "POST", createQuotationSchema.parse(input), quotationSchema),
      update: (quotationId: string, input: UpdateQuotationInput) =>
        jsonRequest(quotationPath(quotationId), "PATCH", updateQuotationSchema.parse(input), quotationSchema),
      cancel: (quotationId: string, input: { mutationId: string; baseVersion: number }) =>
        jsonRequest(quotationPath(quotationId, "cancel"), "POST", cancelQuotationSchema.parse(input), quotationSchema),
      convert: (quotationId: string, input: ConvertQuotationInput) =>
        jsonRequest(quotationPath(quotationId, "convert"), "POST", convertQuotationSchema.parse(input), quotationSchema),
    },
    onlineStore: {
      current: () =>
        api(apiPath(apiRoutes.businesses, "onlineStore"), {
          responseSchema: onlineStoreSettingsResponseSchema,
        }),
      patch: (input: PatchOnlineStoreInput) =>
        jsonRequest(
          apiPath(apiRoutes.businesses, "onlineStore"),
          "PATCH",
          patchOnlineStoreSchema.parse(input),
          onlineStoreSettingsResponseSchema,
        ),
      catalog: (slug: string, input: StorefrontCatalogQuery = {}) =>
        api(storefrontCatalogPath(slug) + queryString(storefrontCatalogQuerySchema.parse(input)), {
          auth: false,
          responseSchema: storefrontCatalogResponseSchema,
        }),
    },
    storefront: {
      register: (slug: string, input: ShopperRegisterInput) =>
        jsonRequest(storefrontPath("register", slug), "POST", shopperRegisterSchema.parse(input), shopperSessionSchema, false),
      login: (slug: string, input: ShopperLoginInput) =>
        jsonRequest(storefrontPath("login", slug), "POST", shopperLoginSchema.parse(input), shopperSessionSchema, false),
      profile: (slug: string, shopperToken: string) =>
        api(storefrontPath("profile", slug), {
          auth: false,
          headers: shopperHeaders(shopperToken),
          responseSchema: onlineShopperProfileResponseSchema,
        }),
      saveProfile: (slug: string, shopperToken: string, input: SaveOnlineShopperProfileInput) =>
        api(storefrontPath("profile", slug), {
          method: "PUT",
          auth: false,
          headers: shopperHeaders(shopperToken),
          body: JSON.stringify(saveOnlineShopperProfileSchema.parse(input)),
          responseSchema: onlineShopperProfileResponseSchema,
        }),
      quote: (slug: string, shopperToken: string, input: OnlineCheckoutInput) =>
        shopperPost(storefrontPath("quote", slug), shopperToken, onlineCheckoutSchema.parse(input), onlineQuoteResponseSchema),
      submit: (slug: string, shopperToken: string, input: OnlineOrderSubmitInput) =>
        shopperPost(storefrontPath("orders", slug), shopperToken, onlineOrderSubmitSchema.parse(input), onlineOrderSubmitResponseSchema),
      orders: (slug: string, shopperToken: string, input: ShopperOrdersQuery = {}) =>
        api(storefrontPath("orders", slug) + queryString(shopperOrdersQuerySchema.parse(input)), {
          auth: false,
          headers: shopperHeaders(shopperToken),
          responseSchema: shopperOrdersResponseSchema,
        }),
      order: (slug: string, shopperToken: string, id: string) =>
        api(storefrontPath("order", slug, id), {
          auth: false, headers: shopperHeaders(shopperToken), responseSchema: onlineOrderSubmitResponseSchema,
        }),
    },
    onlineOrders: {
      list: (input: MerchantOnlineOrdersQuery = {}) =>
        api(apiPath(apiRoutes.onlineOrders, "collection") + queryString(merchantOnlineOrdersQuerySchema.parse(input)), {
          responseSchema: merchantOnlineOrdersResponseSchema,
        }),
      detail: (id: string) =>
        api(onlineOrderPath("byId", id), { responseSchema: onlineOrderDetailResponseSchema }),
      cancel: (id: string, input: OnlineOrderCancelInput) =>
        jsonRequest(onlineOrderPath("cancel", id), "POST", onlineOrderCancelSchema.parse(input), onlineOrderDetailResponseSchema),
      invoicePreview: (id: string, input: OnlineInvoicePreviewInput) =>
        jsonRequest(onlineOrderPath("invoicePreview", id), "POST", onlineInvoicePreviewSchema.parse(input), onlineInvoicePreviewResponseSchema),
      invoice: (id: string, input: OnlineInvoiceSubmitInput) =>
        jsonRequest(onlineOrderPath("invoice", id), "POST", onlineInvoiceSubmitSchema.parse(input), onlineInvoiceResponseSchema),
    },
    invoiceSettings: {
      current: () =>
        api(apiPath(apiRoutes.businesses, "invoiceSettings"), {
          responseSchema: invoiceSettingsResponseSchema,
        }),
      catalogs: () =>
        api(apiPath(apiRoutes.businesses, "invoiceSettingsCatalogs"), {
          responseSchema: invoiceSettingsCatalogsSchema,
        }),
      patch: (input: PatchInvoiceSettingsInput) =>
        jsonRequest(
          apiPath(apiRoutes.businesses, "invoiceSettings"),
          "PATCH",
          patchInvoiceSettingsSchema.parse(input),
          invoiceSettingsResponseSchema,
        ),
    },
    bankAccounts: {
      list: (input: BankAccountsQuery = {}) => {
        const query = bankAccountsQuerySchema.parse(input);
        return api(
          apiPath(apiRoutes.bankAccounts, "collection") +
            (query.includeArchived === undefined
              ? ""
              : `?includeArchived=${query.includeArchived}`),
          { responseSchema: bankAccountsResponseSchema },
        );
      },
      get: (id: string) => api(bankAccountPath(id), { responseSchema: bankAccountResponseSchema }),
      create: (input: CreateBankAccountInput) =>
        jsonRequest(
          apiPath(apiRoutes.bankAccounts, "collection"),
          "POST",
          createBankAccountSchema.parse(input),
          bankAccountResponseSchema,
        ),
      patch: (id: string, input: PatchBankAccountInput) =>
        jsonRequest(
          bankAccountPath(id),
          "PATCH",
          patchBankAccountSchema.parse(input),
          bankAccountResponseSchema,
        ),
      archive: (id: string, input: ArchiveBankAccountInput) =>
        jsonRequest(
          bankAccountPath(id, "archive"),
          "POST",
          archiveBankAccountSchema.parse(input),
          bankAccountResponseSchema,
        ),
      restore: (id: string, input: ArchiveBankAccountInput) =>
        jsonRequest(
          bankAccountPath(id, "restore"),
          "POST",
          archiveBankAccountSchema.parse(input),
          bankAccountResponseSchema,
        ),
      paymentQr: (id: string) =>
        api(bankAccountPath(id, "paymentQr"), { responseSchema: paymentQrResponseSchema }),
    },
    reports: {
      outstanding: (input: FinancialReportQuery = {}) =>
        api(
          apiPath(apiRoutes.reports, "outstanding") +
            queryString(financialReportQuerySchema.parse(input)),
          { responseSchema: outstandingResponseSchema },
        ),
      ageing: (input: FinancialReportQuery = {}) =>
        api(
          apiPath(apiRoutes.reports, "ageing") +
            queryString(financialReportQuerySchema.parse(input)),
          { responseSchema: ageingResponseSchema },
        ),
    },
    transactions: {
      revise: (id: string, input: ReviseInvoiceInput) =>
        jsonRequest(
          transactionPath(id, "revisions"),
          "POST",
          reviseInvoiceSchema.parse(input),
          transactionResponseSchema,
        ),
      history: (id: string, input: InvoiceHistoryQuery = {}) =>
        api(
          transactionPath(id, "revisions") + queryString(invoiceHistoryQuerySchema.parse(input)),
          { responseSchema: invoiceHistoryResponseSchema },
        ),
      preview: (input: PreviewInvoiceInput) =>
        jsonRequest(
          apiPath(apiRoutes.transactions, "preview"),
          "POST",
          previewInvoiceSchema.parse(input),
          previewInvoiceResponseSchema,
        ),
      list: (input: TransactionsQuery = {}) =>
        api(
          apiPath(apiRoutes.transactions, "collection") +
            queryString(transactionsQuerySchema.parse(input)),
          { responseSchema: transactionsResponseSchema },
        ),
      get: (id: string) => api(transactionPath(id), { responseSchema: transactionResponseSchema }),
      create: (input: CreateTransactionInput) =>
        jsonRequest(
          apiPath(apiRoutes.transactions, "collection"),
          "POST",
          createTransactionSchema.parse(input),
          transactionResponseSchema,
        ),
      createReturn: (input: CreateTransactionReturnInput) =>
        jsonRequest(
          apiPath(apiRoutes.transactions, "returns"),
          "POST",
          createTransactionReturnSchema.parse(input),
          transactionResponseSchema,
        ),
      createPayment: (input: CreateTransactionPaymentInput) =>
        jsonRequest(
          apiPath(apiRoutes.transactions, "payments"),
          "POST",
          createTransactionPaymentSchema.parse(input),
          transactionResponseSchema,
        ),
      allocatePayment: (id: string, input: AllocatePaymentInput) =>
        jsonRequest(
          transactionPath(id, "allocations"),
          "POST",
          allocatePaymentSchema.parse(input),
          paymentAllocationResponseSchema,
        ),
      cancel: (id: string, input: CancelTransactionInput) =>
        jsonRequest(
          transactionPath(id, "cancel"),
          "POST",
          cancelTransactionSchema.parse(input),
          transactionResponseSchema,
        ),
    },
    parties: {
      summary: (input: PartySummaryQuery = {}) =>
        api(apiPath(apiRoutes.parties, "summary") + queryString(partySummaryQuerySchema.parse(input)), {
          responseSchema: partySummaryResponseSchema,
        }),
      ledger: (id: string, input: PartyLedgerQuery = {}) =>
        api(partyPath(id, "ledger") + queryString(partyLedgerQuerySchema.parse(input)), {
          responseSchema: partyLedgerResponseSchema,
        }),
      balance: (id: string, input: PartyBalanceQuery = {}) =>
        api(partyPath(id, "balance") + queryString(partyBalanceQuerySchema.parse(input)), {
          responseSchema: partyBalanceResponseSchema,
        }),
      list: (input: PartiesQuery = {}) =>
        api(
          apiPath(apiRoutes.parties, "collection") + queryString(partiesQuerySchema.parse(input)),
          { responseSchema: partiesResponseSchema },
        ),
      get: (id: string) => api(partyPath(id), { responseSchema: partyResponseSchema }),
      create: (input: CreatePartyInput) =>
        jsonRequest(
          apiPath(apiRoutes.parties, "collection"),
          "POST",
          createPartySchema.parse(input),
          partyResponseSchema,
        ),
      createOpeningEntry: (id: string, input: CreatePartyOpeningEntryInput) =>
        jsonRequest(
          partyPath(id, "openingEntry"),
          "POST",
          createPartyOpeningEntrySchema.parse(input),
          partyResponseSchema,
        ),
      patch: (id: string, input: PatchPartyInput) =>
        jsonRequest(partyPath(id), "PATCH", patchPartySchema.parse(input), partyResponseSchema),
      archive: (id: string, input: PartyMutationInput) =>
        jsonRequest(
          partyPath(id, "archive"),
          "POST",
          partyMutationSchema.parse(input),
          partyResponseSchema,
        ),
      restore: (id: string, input: PartyMutationInput) =>
        jsonRequest(
          partyPath(id, "restore"),
          "POST",
          partyMutationSchema.parse(input),
          partyResponseSchema,
        ),
      bankDetails: (id: string) =>
        api(partyPath(id, "bankDetails"), { responseSchema: partyBankDetailsResponseSchema }),
      setBankDetails: (id: string, input: SetPartyBankDetailsInput) =>
        jsonRequest(
          partyPath(id, "bankDetails"),
          "PATCH",
          setPartyBankDetailsSchema.parse(input),
          partyBankMutationResponseSchema,
        ),
      categories: partyDefinitionClient(apiRoutes.partyCategories),
      customFields: partyDefinitionClient(apiRoutes.partyCustomFields),
    },
    manageUsers: {
      self: () => api(userManagementPath("self"), { responseSchema: memberResponseSchema }),
      list: (input: MembersQuery = {}) =>
        api(userManagementPath("users") + queryString(membersQuerySchema.parse(input)), {
          responseSchema: membersResponseSchema,
        }),
      get: (id: string) =>
        api(userManagementPath("member", id), { responseSchema: memberResponseSchema }),
      roles: () => api(userManagementPath("roles"), { responseSchema: userRolesResponseSchema }),
      summary: () =>
        api(userManagementPath("summary"), { responseSchema: userManagementSummarySchema }),
      patch: (id: string, input: PatchMemberInput) =>
        jsonRequest(
          userManagementPath("member", id),
          "PATCH",
          patchMemberSchema.parse(input),
          memberResponseSchema,
        ),
      revoke: (id: string, input: MemberMutationInput) =>
        jsonRequest(
          userManagementPath("revoke", id),
          "POST",
          memberMutationSchema.parse(input),
          memberResponseSchema,
        ),
      invitations: (input: InvitationsQuery = {}) =>
        api(userManagementPath("invitations") + queryString(invitationsQuerySchema.parse(input)), {
          responseSchema: invitationsResponseSchema,
        }),
      invite: (input: CreateUserInvitationInput) =>
        jsonRequest(
          userManagementPath("invitations"),
          "POST",
          createUserInvitationSchema.parse(input),
          invitationDeliveryResponseSchema,
        ),
      resend: (id: string, input: MemberMutationInput) =>
        jsonRequest(
          userManagementPath("resend", id),
          "POST",
          memberMutationSchema.parse(input),
          invitationDeliveryResponseSchema,
        ),
      cancel: (id: string, input: MemberMutationInput) =>
        jsonRequest(
          userManagementPath("cancel", id),
          "POST",
          memberMutationSchema.parse(input),
          invitationResponseSchema,
        ),
      accept: (id: string, input: AcceptUserInvitationInput) =>
        jsonRequest(
          acceptInvitationPath(id),
          "POST",
          acceptUserInvitationSchema.parse(input),
          acceptUserInvitationResponseSchema,
        ),
      activities: (input: UserActivitiesQuery = {}) =>
        api(
          userManagementPath("activities") + queryString(userActivitiesQuerySchema.parse(input)),
          { responseSchema: userActivitiesResponseSchema },
        ),
      activityStats: (input: UserActivityFilters = {}) =>
        api(
          userManagementPath("activityStats") + queryString(userActivityFiltersSchema.parse(input)),
          { responseSchema: userActivityStatsResponseSchema },
        ),
    },
    inventory: {
      listSerials: (input: ItemSerialQuery) =>
        api(
          apiPath(apiRoutes.inventory, "serials") + queryString(itemSerialQuerySchema.parse(input)),
          {
            responseSchema: itemSerialListResponseSchema,
          },
        ),
      postSerialOpening: (input: ItemSerialOpening) =>
        jsonRequest(
          apiPath(apiRoutes.inventory, "serials"),
          "POST",
          itemSerialOpeningSchema.parse(input),
          itemSerialOpeningResponseSchema,
        ),
      listBatches: (input: ItemBatchListQuery) =>
        api(
          apiPath(apiRoutes.inventory, "batches") +
            queryString(itemBatchListQuerySchema.parse(input)),
          {
            responseSchema: itemBatchListResponseSchema,
          },
        ),
      mutateBatch: (input: ItemBatchMutation) =>
        jsonRequest(
          apiPath(apiRoutes.inventory, "batches"),
          "POST",
          itemBatchMutationSchema.parse(input),
          itemBatchMutationResponseSchema,
        ),
      searchItems: (input: InventorySearchQuery = {}) =>
        api(
          apiPath(apiRoutes.inventory, "search") +
            queryString(inventorySearchQuerySchema.parse(input)),
          { responseSchema: inventorySearchResponseSchema },
        ),
      listItems: () =>
        api(apiPath(apiRoutes.inventory, "catalog"), {
          responseSchema: inventoryListResponseSchema,
        }),
      listGodowns: () =>
        api(apiPath(apiRoutes.inventory, "godowns"), { responseSchema: godownsResponseSchema }),
      createGodown: (input: CreateGodownRequest) =>
        jsonRequest(
          apiPath(apiRoutes.inventory, "godowns"),
          "POST",
          createGodownSchema.parse(input),
          godownResponseSchema,
        ),
      patchGodown: (id: string, input: PatchGodownRequest) =>
        jsonRequest(godownPath(id), "PATCH", patchGodownSchema.parse(input), godownResponseSchema),
      balances: (input: StockBalanceQuery) =>
        api(
          apiPath(apiRoutes.inventory, "balances") +
            queryString(stockBalanceQuerySchema.parse(input)),
          { responseSchema: stockBalanceResponseSchema },
        ),
      history: (input: StockHistoryQuery) =>
        api(
          apiPath(apiRoutes.inventory, "history") +
            queryString(stockHistoryQuerySchema.parse(input)),
          { responseSchema: stockHistoryResponseSchema },
        ),
      openingStock: (input: OpeningStockRequest) =>
        jsonRequest(
          apiPath(apiRoutes.inventory, "opening"),
          "POST",
          openingStockSchema.parse(input),
          stockWriteResponseSchema,
        ),
      adjustStock: (input: AdjustStockRequest) =>
        jsonRequest(
          apiPath(apiRoutes.inventory, "adjustment"),
          "POST",
          adjustStockSchema.parse(input),
          stockWriteResponseSchema,
        ),
      transfer: (input: TransferStockRequest) =>
        jsonRequest(
          apiPath(apiRoutes.inventory, "transfer"),
          "POST",
          transferStockSchema.parse(input),
          stockWriteResponseSchema,
        ),
    },
    items: {
      pricing: (id: string) =>
        api(itemPath(id) + "/pricing", { responseSchema: itemPricingResponseSchema }),
      patchPricing: (id: string, input: PatchItemPricingInput) =>
        jsonRequest(
          itemPath(id) + "/pricing",
          "PATCH",
          patchItemPricingSchema.parse(input),
          itemPricingResponseSchema,
        ),
      putPartyPrice: (id: string, partyId: string, input: PutItemPartyPriceInput) =>
        jsonRequest(
          itemPath(id) + "/pricing/parties/" + encodeURIComponent(uuidSchema.parse(partyId)),
          "PUT",
          putItemPartyPriceSchema.parse(input),
          itemPricingResponseSchema,
        ),
      deletePartyPrice: (id: string, partyId: string, input: DeleteItemPartyPriceInput) =>
        jsonRequest(
          itemPath(id) + "/pricing/parties/" + encodeURIComponent(uuidSchema.parse(partyId)),
          "DELETE",
          deleteItemPartyPriceSchema.parse(input),
          itemPricingResponseSchema,
        ),
      categories: () =>
        api(apiPath(apiRoutes.items, "categories"), {
          responseSchema: itemCategoriesResponseSchema,
        }),
      createCategory: (input: CreateItemCategoryInput) =>
        jsonRequest(
          apiPath(apiRoutes.items, "categories"),
          "POST",
          createItemCategorySchema.parse(input),
          itemCategoryResponseSchema,
        ),
      updateCategory: (id: string, input: UpdateItemCategoryInput) =>
        jsonRequest(
          itemCategoryPath(id),
          "PATCH",
          updateItemCategorySchema.parse(input),
          itemCategoryResponseSchema,
        ),
      list: () =>
        api(apiPath(apiRoutes.items, "collection"), { responseSchema: itemsResponseSchema }),
      create: (input: CreateItemRequest) =>
        jsonRequest(
          apiPath(apiRoutes.items, "collection"),
          "POST",
          createItemSchema.parse(input),
          itemResponseSchema,
        ),
      update: (id: string, input: UpdateItemRequest) =>
        jsonRequest(itemPath(id), "PATCH", updateItemSchema.parse(input), itemResponseSchema),
      activity: (id: string) =>
        api(itemPath(id, "activity"), { responseSchema: itemActivityResponseSchema }),
      restore: (id: string, input: RestoreItemRequest) =>
        jsonRequest(
          itemPath(id, "restore"),
          "POST",
          restoreItemSchema.parse(input),
          itemResponseSchema,
        ),
      remove: (id: string, input: DeleteItemRequest) =>
        api<void>(itemPath(id), {
          method: "DELETE",
          body: JSON.stringify(deleteItemSchema.parse(input)),
        }),
    },
    sync: {
      push: (input: UploadBatchInput) =>
        jsonRequest(apiPath(apiRoutes.sync, 'push'), 'POST', uploadBatchSchema.parse(input), uploadBatchResponseSchema),
      command: (mutationId: string) => api(apiPath(apiRoutes.sync, 'command').replace(':mutationId', uuidSchema.parse(mutationId)), { responseSchema: commandLookupSchema }),
      startDownload: (input: import('@pos/contracts').DownloadProgress['request']) =>
        jsonRequest(apiPath(apiRoutes.sync, 'downloads'), 'POST', startDownloadSchema.parse(input), downloadManifestSchema),
      downloadPage: (downloadId: string, offset = 0) => {
        uuidSchema.parse(downloadId);
        const query = downloadPageQuerySchema.parse({ offset });
        return api(apiPath(apiRoutes.sync, 'downloadPage').replace(':downloadId', downloadId) + `?offset=${query.offset}`, { responseSchema: downloadPageSchema });
      },
      pull: (since = 0, limit?: number) => {
        const query = pullQuerySchema.parse({ since, limit });
        return api(apiPath(apiRoutes.sync, "pull") + `?since=${query.since}&limit=${query.limit}`, {
          responseSchema: pullResponseSchema,
        });
      },
    },
  };
}

function queryString(input: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(input))
    if (value !== undefined) query.set(key, String(value));
  return query.size ? `?${query}` : "";
}

export { createSessionController } from "./session.ts";
export { createBusinessReadBatch } from "./business-read-batch.ts";
export { deduplicateRead } from "./deduplicate-read.ts";
export { createSessionPersistence, SessionStorageError } from "./session-persistence.ts";
export { createRotationJournal } from "./rotation-journal.ts";
export {
  BusinessCreationError,
  createBusinessCreationPersistence,
  type BusinessCreationStore,
} from "./business-creation.ts";
export { createPartySave } from "./party-save.ts";
export {
  createPartyWorkspaceClient,
  partyWorkspaceOperations,
  type PartyWorkspaceApi,
  type PartyWorkspaceOperation,
  type PartyWorkspaceRunner,
  type PartyWorkspaceScope,
} from "./party-workspace.ts";
export * from "./inventory-workspace.ts";

export { definitiveWriteRejection } from "./write-recovery.ts";
export { verifyOfflineGrant, permitsOfflineFallback } from './offline-access.ts';
export { downloadWorkspace, type WorkspaceDownloadStore, type WorkspaceDownloadTransport } from './workspace-download.ts';
export { uploadWorkspaceCommands, type WorkspaceUploadStore, type WorkspaceUploadTransport } from './workspace-upload.ts';
export { executeLocalWorkspace, localWorkspacePermission, type LocalWorkspaceArea } from './workspace-local.ts';
export { affectedLocalChanges, localChangeResources, localChangeSummaries, inspectLocalChange, previewLocalResolution } from './workspace-conflicts.ts';
export { createFinancialWorkspaceClient, type FinancialWorkspaceApi } from './financial-workspace.ts';
export * from './online-workspace.ts';
export * from './workspace-links.ts';

export * from './barcode-preferences.ts';

export {prepareReturnSnapshot,prepareInvoiceSnapshot,FinancialValidationError,returnStockAllocations,convertedStockQuantity} from './financial-preparation.ts';

export {resolveFinancialDraft} from './financial-draft.ts';

export {buildFinancialCommand,planLocalFinancialCommand,previewLocalInvoice} from './workspace-local-posting.ts';

export {LocalWorkspaceModel} from './workspace-local-model.ts';

export {localFinancialDocument,localFinancialOutput} from './workspace-local-financials.ts';
export {renderFinancialOutput} from './financial-output.ts';
export {invoiceRevisionFields} from './invoice-revision.ts';

export {remainingReturnLine} from './financial-preparation.ts';
export { loadPurchaseInvoices } from './purchase-invoice-list.ts';
export { quotationChangeProblem, quotationFinancialYear, quotationInvoiceProblem, quotationNumberProblem, type QuotationRuleProblem } from './quotation-rules.ts';
export { cashBankEntryProblem, cashBankFacts, readCashBankStatement, readCashBankSummary, type CashBankRuleProblem, type CashBankSources } from './cash-bank-rules.ts';
export { staffEnrollmentProblem, staffAttendanceDateProblem, resolveStaffOvertime, staffUpdateProblem, type StaffRuleProblem } from './staff-rules.ts';
export { createStaffWorkspaceClient } from './staff-workspace.ts';
export { createQuotationWorkspaceClient } from './quotation-workspace.ts';
export { createCashBankWorkspaceClient } from './cash-bank-workspace.ts';
export { LOCAL_QUOTATION_ACTOR, nextLocalQuotationNumber, type QuotationDevice } from './workspace-local-quotations.ts';
