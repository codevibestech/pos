import type {
  StoreSettingsResponse,
  SaveStoreSettings,
  OnlineOrdersQuery,
  OnlineOrdersPage,
  OnlineOrder,
  PublicStore,
  StoreCart,
  StoreQuote,
  StoreOtpChallenge,
  ShopperSession,
  ShopperProfileResponse,
  ShopperProfile,
  PlaceStoreOrder,
  OnlineOrderHistory,
  DeleteOnlineOrderPreview,
} from "@pos/contracts";

/** Injectable UI callbacks; no network or API implementation is assumed. */
export type OnlineOrdersIntegration = {
  settings: () => Promise<StoreSettingsResponse>;
  saveSettings: (input: SaveStoreSettings) => Promise<StoreSettingsResponse>;
  orders: (input?: OnlineOrdersQuery) => Promise<OnlineOrdersPage>;
  order: (id: string) => Promise<{ order: OnlineOrder }>;
  history: (id: string) => Promise<OnlineOrderHistory>;
  deleteOrder: (input: DeleteOnlineOrderPreview) => Promise<void>;
};
export type StorefrontIntegration = {
  observe?: (listener: () => void) => () => void;
  catalogue: () => Promise<PublicStore>;
  requestOtp: (phone: string) => Promise<StoreOtpChallenge>;
  verifyOtp: (challengeId: string, code: string) => Promise<ShopperSession>;
  quote: (cart: StoreCart) => Promise<StoreQuote>;
  profile: (token: string) => Promise<ShopperProfileResponse>;
  saveProfile: (
    token: string,
    mutationId: string,
    profile: ShopperProfile,
  ) => Promise<ShopperProfileResponse>;
  place: (token: string, request: PlaceStoreOrder) => Promise<{ order: OnlineOrder }>;
  orders: (token: string, query?: OnlineOrdersQuery) => Promise<OnlineOrdersPage>;
  order: (token: string, id: string) => Promise<{ order: OnlineOrder }>;
  logout: (token: string) => Promise<void>;
};
