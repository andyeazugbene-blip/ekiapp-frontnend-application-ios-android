import { apiClient } from "@/lib/api";

export interface DemoCatalogueProduct {
  key: string;
  title: string;
  description: string;
  priceMinor: number;
  costMinor?: number;
  weightGrams: number;
  category: string;
  stock: number;
  images: string[];
  popularity?: number;
}

export interface DemoCatalogue {
  storeName?: string;
  storeDescription?: string;
  city?: string;
  logo?: string;
  coverImage?: string;
  products: DemoCatalogueProduct[];
}

export interface DemoSummary {
  orders: number;
  buyers: number;
  products: number;
  abandonedCarts: number;
  activeSubscriptions: number;
  communityBuys: number;
  revenueLast30Days: number;
  revenueLast90Days: number;
  currency: string;
}

export interface DemoStep { label: string; ok: boolean; detail?: string }

export interface DemoEnvironmentRow {
  id: string;
  name: string;
  ownerUserId: string;
  ownerEmail: string | null;
  storeName: string | null;
  historyDays: number;
  includeStatusGallery: boolean;
  productCount: number;
  lastAction: string | null;
  lastActionAt: string | null;
  lastResult: { steps?: DemoStep[]; summary?: DemoSummary } | null;
  createdAt: string;
}

export interface DemoActionResult { steps: DemoStep[]; summary: DemoSummary }

export type DemoReminderType = "CART_RECOVERY" | "REORDER_REMINDER";

/** One reminder the real automation engine handled for a demo customer. */
export interface DemoReminderRun {
  id: string;
  type: DemoReminderType;
  status: string;
  recipientName: string | null;
  /** Why it wasn't sent, e.g. no_marketing_consent. */
  reason: string | null;
  channels: unknown;
}

export interface DemoReminderResult {
  scheduled: Partial<Record<DemoReminderType, number>>;
  runs: DemoReminderRun[];
}

export const demoEnvironmentsAPI = {
  async list(): Promise<DemoEnvironmentRow[]> {
    return (await apiClient.get<{ items: DemoEnvironmentRow[] }>("/admin/demo-environments")).items;
  },
  async get(id: string): Promise<{ id: string; catalogue: DemoCatalogue; summary: DemoSummary }> {
    return apiClient.get(`/admin/demo-environments/${id}`);
  },
  async create(body: { reason: string; ownerUserId?: string; email?: string; password?: string; storeName?: string; environmentName?: string }) {
    return apiClient.post<{ id: string }>("/admin/demo-environments", body);
  },
  async update(id: string, body: { name?: string; includeStatusGallery?: boolean; historyDays?: number }) {
    return apiClient.patch(`/admin/demo-environments/${id}`, body);
  },
  async run(id: string, action: "populate" | "restore" | "reset", reason: string): Promise<DemoActionResult> {
    return apiClient.post(`/admin/demo-environments/${id}/${action}`, { reason });
  },
  /** Runs the abandoned-cart and reorder reminders for this demo's customers
   * now, without the usual wait. Consent, duplicates and delivery work as
   * they do for real customers; only demo customers can be reached. */
  async sendReminders(id: string, reason: string, types?: DemoReminderType[]): Promise<DemoReminderResult> {
    return apiClient.post(`/admin/demo-environments/${id}/reminders`, { reason, ...(types ? { types } : {}) });
  },
  async setPassword(id: string, password: string, reason: string) {
    return apiClient.post<{ ok: true }>(`/admin/demo-environments/${id}/password`, { password, reason });
  },
  async saveCatalogue(id: string, catalogue: DemoCatalogue, reason: string): Promise<DemoActionResult> {
    return apiClient.put(`/admin/demo-environments/${id}/catalogue`, { catalogue, reason });
  },
  /** Uploads a product photo through the normal uploads API and returns its public link. */
  async uploadPhoto(file: File): Promise<string> {
    const req = await apiClient.post<{ assetId: string; uploadUrl: string; publicUrl?: string; key: string }>("/uploads/request-url", {
      filename: file.name,
      contentType: file.type,
      category: "product",
    });
    const put = await fetch(req.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
    if (!put.ok) throw new Error("Upload failed. Please try again.");
    const done = await apiClient.post<{ publicUrl?: string; key: string }>("/uploads/complete", { assetId: req.assetId, key: req.key, sizeBytes: file.size });
    const url = done.publicUrl ?? req.publicUrl;
    if (!url || !/^https:\/\//i.test(url)) throw new Error("Upload finished but no https link came back.");
    return url;
  },
};
