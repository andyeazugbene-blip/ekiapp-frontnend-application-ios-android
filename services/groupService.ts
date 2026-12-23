/** Orders handed over together: a place away from the kitchen, or people who ordered as a group. */
import { apiClient } from "./api";
import type { Fulfilment } from "./kitchenToolsService";

export type GroupKind = "POINT" | "GROUP";
export type GroupStatus = "OPEN" | "CLOSED" | "CANCELLED";

export interface Place {
  name: string;
  area: string | null;
  address: string;
  note: string | null;
  hostName: string;
  hostContact: string | null;
  from: string;
  to: string;
  feeInCents: number;
}
export interface CollectionPoint extends Place {
  id: string;
  cookingDayId: string;
  cookingDayName: string | null;
  date: string;
  orderByDate: string;
  orderByTime: string;
  maxOrders: number | null;
  minOrders: number | null;
  /** Null until ordering closes at a point with a minimum. */
  goAhead: boolean | null;
  status: GroupStatus;
  dayIsDraft: boolean;
  orders: number;
  paidOrders: number;
  shareUrl: string;
}
export interface DayPoints {
  currency: string;
  day: { id: string; date: string; name: string | null; orderByDate: string; orderByTime: string; status: string };
  points: CollectionPoint[];
  /** Places used before, so nobody types an address twice. */
  places: Place[];
}
export interface CollectionPointInput {
  cookingDayId: string;
  name: string;
  area: string;
  address: string;
  note: string;
  hostName: string;
  hostContact: string;
  from: string;
  to: string;
  orderByDate: string;
  orderByTime: string;
  maxOrders: number | null;
  minOrders: number | null;
  feeInCents: number;
  permission: boolean;
}

export interface GroupSummary { kind: GroupKind; id: string; title: string; date: string; from: string; to: string; where: string | null; status: GroupStatus; orders: number; handedOver: number }
export type GroupStep = "TO_PACK" | "PACKED" | "READY" | "MISSED" | "HANDED_OVER" | "REFUNDED";
export interface GroupOrderLine { id: string; orderNumber: string; buyer: string; group: string | null; items: string[]; notes: string[]; step: GroupStep; arrived: boolean; askedNewDate: boolean; movedTo: string | null }
export interface GroupDelivery {
  kind: GroupKind;
  id: string;
  title: string;
  date: string;
  today: string;
  from: string;
  to: string;
  fulfilment: Fulfilment;
  address: string | null;
  note: string | null;
  host: { name: string; contact: string | null } | null;
  takingOrders: boolean;
  closed: GroupStatus;
  minOrders: number | null;
  maxOrders: number | null;
  goAhead: boolean | null;
  shareUrl: string | null;
  orders: GroupOrderLine[];
  packing: { title: string; quantity: number }[];
  totals: { orders: number; toPack: number; packed: number; ready: number; missed: number; handedOver: number; refunded: number };
}

const BASE = "/api/home-cook/me";
const at = (id: string) => encodeURIComponent(id);

export const groupService = {
  dayPoints: (cookingDayId: string) => apiClient.get<DayPoints>(`${BASE}/cooking-days/${at(cookingDayId)}/points`),
  savePoint: (id: string | null, input: CollectionPointInput) =>
    id ? apiClient.put<CollectionPoint>(`${BASE}/points/${at(id)}`, input) : apiClient.post<CollectionPoint>(`${BASE}/points`, input),
  setPointStatus: (id: string, status: "OPEN" | "CLOSED") => apiClient.post<CollectionPoint>(`${BASE}/points/${at(id)}/status`, { status }),
  deletePoint: (id: string) => apiClient.delete<void>(`${BASE}/points/${at(id)}`),
  list: () => apiClient.get<{ today: string; upcoming: GroupSummary[]; past: GroupSummary[] }>(`${BASE}/groups`),
  get: (kind: GroupKind, id: string) => apiClient.get<GroupDelivery>(`${BASE}/groups/${kind}/${at(id)}`),
  setPacked: (kind: GroupKind, id: string, orderIds: string[], packed: boolean) => apiClient.post<GroupDelivery>(`${BASE}/groups/${kind}/${at(id)}/packed`, { orderIds, packed }),
  confirm: (kind: GroupKind, id: string) => apiClient.post<GroupDelivery>(`${BASE}/groups/${kind}/${at(id)}/confirm`, {}),
  /** Stops new orders and answers with the orders the cook still has to refund or move. */
  stop: (kind: GroupKind, id: string) => apiClient.post<{ orderIds: string[] }>(`${BASE}/groups/${kind}/${at(id)}/stop`, {}),
};
