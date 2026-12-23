import { apiClient } from "../api";
import { AdminPayoutRequest } from "@/types";

function centsToUnit(value: unknown): number {
  return typeof value === "number" ? value / 100 : 0;
}

function normalizePayoutRequest(raw: any): AdminPayoutRequest {
  const payoutMethod = raw.payoutMethod ?? {};
  const methodDetails = payoutMethod.details ?? {};
  return {
    id: raw.id,
    vendorId: raw.vendorId ?? "",
    vendorName: raw.vendor?.storeName ?? null,
    stripeTransferId: raw.stripeTransferId ?? null,
    holdReason: raw.holdReason ?? null,
    payoutMethodId: raw.payoutMethodId ?? "",
    amount: centsToUnit(raw.amount),
    netAmount: typeof raw.netAmount === "number" ? centsToUnit(raw.netAmount) : null,
    currency: (raw.currency ?? "GBP").toUpperCase(),
    status: raw.status ?? "PENDING",
    notes: raw.notes ?? null,
    rejectionReason: raw.rejectionReason ?? null,
    approvedById: raw.approvedById ?? null,
    approvedAt: raw.approvedAt ?? null,
    paidById: raw.paidById ?? null,
    paidAt: raw.paidAt ?? null,
    createdAt: raw.createdAt ?? "",
    payoutMethod: {
      type: payoutMethod.type ?? "BANK_TRANSFER",
      label: payoutMethod.label ?? null,
      details: {
        bankName: methodDetails.bankName ?? null,
        provider: methodDetails.provider ?? null,
        email: methodDetails.email ?? null,
        accountHolder: methodDetails.accountHolder ?? null,
        country: methodDetails.country ?? null,
      },
    },
  };
}

export const payoutRequestsAPI = {
  async getPayoutRequests(status?: AdminPayoutRequest["status"]): Promise<AdminPayoutRequest[]> {
    const query = new URLSearchParams();
    if (status) {
      query.set("status", status);
    }
    const suffix = query.toString() ? `?${query.toString()}` : "";
    const res = await apiClient.get<any>(`/admin/payout-requests${suffix}`);
    return (res.payoutRequests ?? res.items ?? []).map(normalizePayoutRequest);
  },

  /** Where to send a manual payout, line by line, as the seller typed it. */
  async getPayTo(payoutRequestId: string): Promise<string[]> {
    const res = await apiClient.get<any>(`/admin/payout-requests/${payoutRequestId}`);
    const details = (res.payoutRequest ?? res).payoutMethod?.details ?? {};
    const lines: [string, unknown][] = [
      ["Name", details.accountHolder], ["Bank", details.bankName], ["Account", details.accountNumber],
      ["Sort code / routing", details.routingNumber], ["Email", details.email], ["Country", details.country],
    ];
    return lines.filter(([, value]) => typeof value === "string" && value.trim()).map(([label, value]) => `${label}: ${value}`);
  },

  async approvePayoutRequest(payoutRequestId: string, reason: string, twoFactorCode?: string): Promise<AdminPayoutRequest> {
    const res = await apiClient.patch<any>(`/admin/payout-requests/${payoutRequestId}/approve`, { reason }, { twoFactorCode });
    return normalizePayoutRequest(res.payoutRequest ?? res);
  },

  async rejectPayoutRequest(payoutRequestId: string, reason: string, twoFactorCode?: string): Promise<AdminPayoutRequest> {
    const res = await apiClient.patch<any>(`/admin/payout-requests/${payoutRequestId}/reject`, { reason }, { twoFactorCode });
    return normalizePayoutRequest(res.payoutRequest ?? res);
  },

  async markPayoutRequestPaid(
    payoutRequestId: string,
    reason: string,
    twoFactorCode?: string,
    transferProof?: string,
  ): Promise<AdminPayoutRequest> {
    const body: Record<string, unknown> = { reason };
    if (transferProof) body.transferProof = transferProof;
    const res = await apiClient.patch<any>(
      `/admin/payout-requests/${payoutRequestId}/mark-paid`,
      body,
      { twoFactorCode },
    );
    return normalizePayoutRequest(res.payoutRequest ?? res);
  },
};
