import { createOnlineOrdersPreview, ONLINE_STORE_PREVIEW_STORAGE_KEY } from "@pos/ui/online-orders-preview";

const changed = 'pos-store-preview-change';

// Platform owns browser persistence. Shared UI owns the local preview behavior.
const preview = createOnlineOrdersPreview({
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => {
    localStorage.setItem(key, value);
    window.dispatchEvent(new CustomEvent(changed, { detail: key }));
  },
  observe: listener => {
    const notify = (event: Event) => {
      if (event instanceof StorageEvent ? event.key === ONLINE_STORE_PREVIEW_STORAGE_KEY || event.key === null
        : event instanceof CustomEvent && event.detail === ONLINE_STORE_PREVIEW_STORAGE_KEY) listener();
    };
    window.addEventListener('storage', notify);
    window.addEventListener(changed, notify);
    return () => { window.removeEventListener('storage', notify); window.removeEventListener(changed, notify); };
  },
});
export const createMerchantOrdersPreview = preview.merchant;
export const createStorefrontPreview = preview.storefront;
