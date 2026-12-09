import type {
  StoreSettingsResponse,
  SaveStoreSettings,
  OnlineOrdersQuery,
  OnlineOrdersPage,
  ShopperOrdersQuery,
  OnlineOrderViewModel,
  OnlineOrderListViewModel,
  BankAccount,
  ShopperProfile,
  ShopperRegisterInput,
  OnlineOrderSubmitInput,
  LiveShopperSession,
  PublicStore,
  StoreCart,
  StoreQuote,
  StoreOtpChallenge,
  ShopperSession,
  ShopperProfileResponse,
  PlaceStoreOrder,
  OnlineOrderHistory,
  DeleteOnlineOrderPreview,
} from "@pos/contracts";

type StorefrontOrdersPage = Omit<OnlineOrdersPage, "orders"> & {
  orders: (Pick<OnlineOrderViewModel, "id" | "number" | "createdAt" | "status" | "payment"> & {
    itemCount: number;
    totalPaise: number;
  })[];
};

/** Injectable UI callbacks; no network or API implementation is assumed. */
export type OnlineOrdersIntegration = {
  mode?: "live";
  scope?: string;
  /** Public storefront prefix ending in "/". Null when the app has no configured store web address. */
  storeBase?: string | null;
  /** Shareable merchant link for a quotation; null when none can be shared from this app. */
  quotationLink?: (id: string) => string | null;
  bankAccounts?: () => Promise<BankAccount[]>;
  cancel?: (id: string, version: number, reason: string, mutationId: string) => Promise<void>;
  settings: () => Promise<StoreSettingsResponse>;
  saveSettings: (input: SaveStoreSettings) => Promise<StoreSettingsResponse>;
  orders: (
    input?: OnlineOrdersQuery,
  ) => Promise<{ orders: OnlineOrderListViewModel[]; total: number | null; hasMore?: boolean }>;
  order: (id: string) => Promise<{ order: OnlineOrderViewModel }>;
  history: (id: string) => Promise<OnlineOrderHistory>;
  deleteOrder: (input: DeleteOnlineOrderPreview) => Promise<void>;
};
export type StorefrontIntegration = {
  mode?: "live";
  basePath?: string;
  signIn?: (input: ShopperRegisterInput, register: boolean) => Promise<LiveShopperSession>;
  submitLive?: (
    token: string,
    request: OnlineOrderSubmitInput,
  ) => Promise<{ order: OnlineOrderViewModel }>;
  knownSession?: () => LiveShopperSession | null;
  observe?: (listener: () => void) => () => void;
  catalogue: (query?: { q?: string; categoryId?: string; offset?: number }) => Promise<PublicStore>;
  requestOtp: (phone: string) => Promise<StoreOtpChallenge>;
  verifyOtp: (challengeId: string, code: string) => Promise<ShopperSession>;
  quote: (
    cart: StoreCart,
    context?: { token: string; profile: ShopperProfile; paymentMethod: "cod" | "upi" },
  ) => Promise<StoreQuote>;
  profile: (token: string) => Promise<ShopperProfileResponse>;
  saveProfile: (
    token: string,
    mutationId: string,
    profile: ShopperProfile,
  ) => Promise<ShopperProfileResponse>;
  place: (token: string, request: PlaceStoreOrder) => Promise<{ order: OnlineOrderViewModel }>;
  orders: (token: string, query?: ShopperOrdersQuery) => Promise<StorefrontOrdersPage>;
  order: (token: string, id: string) => Promise<{ order: OnlineOrderViewModel }>;
  logout: (token: string) => Promise<void>;
};
