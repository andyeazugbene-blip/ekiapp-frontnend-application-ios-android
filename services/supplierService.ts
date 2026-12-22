/** Suppliers a cook already knows, trade prices, and what a supplier sees. Only what the server sends is ever shown. */
import { apiClient } from "./api";

export type TradeStatus = "SAVED" | "INVITED" | "REQUESTED" | "ACTIVE" | "DECLINED" | "ENDED";
interface Standing { status: TradeStatus; message: string | null; canAsk: boolean; askAgainOn: string | null }

export interface SupplierInvitation { supplierId: string; name: string; city: string | null; avatar: string | null; invited: boolean; own: boolean; hasKitchen: boolean; saved: boolean }
export interface MySupplier extends Standing { supplierId: string; name: string; city: string | null; avatar: string | null; open: boolean }
export interface SupplierItem { productId: string; title: string; image: string | null; currency: string; shopMinor: number; tradeMinor: number | null; minQuantity: number | null; stock: number; lastQuantity: number | null }
export interface SupplierOrder { id: string; number: string; on: string; status: string; totalMinor: number; currency: string; receipt: boolean }
export interface SupplierDetail extends MySupplier { slug: string; items: SupplierItem[]; orders: SupplierOrder[] }
export interface BasketResult { added: string[]; problems: string[] }
export interface BusinessReceipt {
  orderId: string; number: string; on: string; status: string; currency: string;
  seller: { name: string; place: string | null }; buyer: string;
  lines: { title: string; quantity: number; unitMinor: number; totalMinor: number; atTrade: boolean }[];
  subtotalMinor: number; deliveryMinor: number; discountMinor: number; ekiDiscountMinor: number; totalMinor: number; refundedMinor: number;
}

export interface CookCustomer { id: string; kitchen: string; city: string | null; status: TradeStatus; since: string; orders: number }
export interface SupplierHome { link: string; code: string; prices: number; requests: CookCustomer[]; cooks: CookCustomer[]; joined: CookCustomer[] }
export interface TradePriceRow { productId: string; title: string; image: string | null; currency: string; shopMinor: number; tradeMinor: number | null; minQuantity: number }

const BASE = "/api/supply";
const at = encodeURIComponent;
export const supplierService = {
  invitation: (code: string) => apiClient.get<SupplierInvitation>(`${BASE}/invites/${at(code)}`),
  mine: () => apiClient.get<{ items: MySupplier[] }>(`${BASE}/suppliers`),
  save: (link: string) => apiClient.post<SupplierDetail>(`${BASE}/suppliers`, { link }),
  one: (id: string) => apiClient.get<SupplierDetail>(`${BASE}/suppliers/${at(id)}`),
  ask: (id: string) => apiClient.post<SupplierDetail>(`${BASE}/suppliers/${at(id)}/ask`, {}),
  remove: (id: string) => apiClient.delete<void>(`${BASE}/suppliers/${at(id)}`),
  addToBasket: (id: string, items: { productId: string; quantity: number }[]) => apiClient.post<BasketResult>(`${BASE}/suppliers/${at(id)}/basket`, { items }),
  receipt: (orderId: string) => apiClient.get<BusinessReceipt>(`${BASE}/receipts/${at(orderId)}`),

  home: () => apiClient.get<SupplierHome>(`${BASE}/selling`),
  newLink: () => apiClient.post<{ link: string; code: string }>(`${BASE}/selling/link`, {}),
  prices: () => apiClient.get<{ items: TradePriceRow[] }>(`${BASE}/selling/prices`),
  savePrices: (items: { productId: string; tradeMinor: number | null; minQuantity: number }[]) => apiClient.put<{ items: TradePriceRow[] }>(`${BASE}/selling/prices`, { items }),
  decide: (id: string, action: "APPROVE" | "DECLINE" | "END") => apiClient.post<SupplierHome>(`${BASE}/selling/cooks/${at(id)}`, { action }),
};
