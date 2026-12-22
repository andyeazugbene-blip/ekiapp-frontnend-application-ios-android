import { Product, ProductStatus } from "../types/product";
import { apiClient } from "./api";
import { normalizeProduct, normalizeProducts, toBackendProductInput } from "./api/normalizers";

interface ProductListResponse {
  items?: any[];
  products?: any[];
  nextCursor?: string | null;
  total?: number;
}

interface ProductResponse {
  product: any;
}

export const productService = {
  async getAll(params?: { category?: string; vendorId?: string; search?: string; page?: number; limit?: number }) {
    const all: any[] = [];
    let cursor: string | undefined;
    const pageSize = 100; // backend MAX_LIMIT

    do {
      const query = new URLSearchParams();
      if (params?.category) query.set("category", params.category);
      if (params?.vendorId) query.set("vendorId", params.vendorId);
      if (params?.search) query.set("search", params.search);
      query.set("limit", String(pageSize));
      if (cursor) query.set("cursor", cursor);

      const response = await apiClient.get<ProductListResponse>(`/api/products?${query.toString()}`);
      const items = response?.items ?? response?.products ?? [];
      all.push(...items);
      cursor = response?.nextCursor ?? undefined;
    } while (cursor);

    return normalizeProducts(all);
  },

  async getById(id: string) {
    const response = await apiClient.get<ProductResponse>(`/api/products/${id}`);
    return normalizeProduct(response.product);
  },

  async getMyProductById(id: string) {
    const response = await apiClient.get<ProductResponse>(`/api/products/me/${id}`);
    return normalizeProduct(response.product);
  },

  async getVendorProducts(vendorId: string) {
    const response = await apiClient.get<ProductListResponse>(`/api/products?vendorId=${vendorId}`);
    return normalizeProducts(response?.items ?? response?.products ?? []);
  },

  async getMyVendorProducts() {
    const response = await apiClient.get<ProductListResponse>("/api/products/me");
    return normalizeProducts(response?.items ?? response?.products ?? []);
  },

  async getLowStockProducts(vendorId: string) {
    const response = await apiClient.get<ProductListResponse>(`/api/products?vendorId=${vendorId}&status=low_stock`);
    return normalizeProducts(response?.items ?? response?.products ?? []).filter((p) => p.status === "low_stock" || p.stock <= 5);
  },

  async getHotDeals() {
    const response = await apiClient.get<ProductListResponse>("/api/products?featured=true&limit=3");
    return normalizeProducts(response?.items ?? response?.products ?? []);
  },

  async getPopularProducts() {
    const response = await apiClient.get<ProductListResponse>("/api/products?sort=popular&limit=6");
    return normalizeProducts(response?.items ?? response?.products ?? []);
  },

  async createProduct(payload: Omit<Product, "id" | "createdAt" | "updatedAt"> & { asDraft?: boolean }) {
    const response = await apiClient.post<ProductResponse>("/api/products", toBackendProductInput(payload as any));
    return normalizeProduct(response.product);
  },

  async updateProduct(id: string, payload: Partial<Product> & { asDraft?: boolean }) {
    const response = await apiClient.patch<ProductResponse>(`/api/products/${id}`, toBackendProductInput(payload as any));
    return normalizeProduct(response.product);
  },

  async updateStatus(id: string, status: ProductStatus) {
    if (status === "out_of_stock") {
      const res = await apiClient.delete<{ product?: any; success?: boolean; id?: string }>(`/api/products/${id}`);
      return { id: res.id ?? res.product?.id ?? id, status };
    }
    throw new Error("Products disabled by moderation must be re-enabled by an admin.");
  },

  /** Vendor-initiated pause: temporarily hides the listing from buyers (backend sets status PAUSED). NOT a delete — the record and all its data are kept. */
  async pauseProduct(id: string) {
    const response = await apiClient.delete<ProductResponse>(`/api/products/${id}`);
    return normalizeProduct(response.product);
  },

  /** Un-pauses a PAUSED listing — republishes if the vendor is still verified, otherwise returns to "awaiting activation". */
  async resumeProduct(id: string) {
    const response = await apiClient.post<ProductResponse>(`/api/products/${id}/resume`, {});
    return normalizeProduct(response.product);
  },

  async deleteProduct(id: string) {
    const res = await apiClient.delete<{ product?: any; success?: boolean; id?: string }>(`/api/products/${id}`);
    return { success: res.success ?? true, id: res.id ?? res.product?.id ?? id };
  },
};
