import { apiClient } from "../api";

/** One payment company for one African country, as the server has it. */
export interface LocalProviderRow {
  id: string;
  country: string;
  countryCode: string;
  currency: string;
  provider: string;
  enabled: boolean;
  /** Whether Eki can pay sellers through it. Checkout stays closed without this. */
  payoutSupported: boolean;
  /** Whether its keys are on the server. */
  ready: boolean;
}

export const localPaymentsAPI = {
  async providers(): Promise<LocalProviderRow[]> {
    const res = await apiClient.get<{ providers: LocalProviderRow[] }>("/admin/escrow/health", { bypassCache: true });
    return res.providers ?? [];
  },
  async setEnabled(id: string, enabled: boolean, reason: string, twoFactorCode?: string): Promise<void> {
    await apiClient.patch(`/admin/escrow/providers/${id}`, { enabled, reason }, { twoFactorCode });
  },
  /** For a refund the company gave no clear answer about: an admin looked, and says whether it went. */
  async answerRefund(refundId: string, sent: boolean, reason: string, twoFactorCode?: string): Promise<void> {
    await apiClient.post(`/admin/refunds/${refundId}/answer`, { sent, reason }, { twoFactorCode });
  },
};
