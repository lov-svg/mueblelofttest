// Lightweight session-storage based "pending order" so we can pass a single product to checkout
// without a cart. The product page calls beginCheckout() and navigates to /checkout.

export type PendingOrderItem = {
  productId: string;
  productSlug: string;
  productName: string;
  productImage: string;
  variantId: string;
  variantLabel: string;
  variantColorHex?: string | null;
  unitPrice: number;
  quantity: number;
};

const KEY = "ml_pending_order";

export const beginCheckout = (item: PendingOrderItem) => {
  sessionStorage.setItem(KEY, JSON.stringify(item));
};

export const getPendingOrder = (): PendingOrderItem | null => {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingOrderItem;
  } catch {
    return null;
  }
};

export const clearPendingOrder = () => {
  sessionStorage.removeItem(KEY);
};
