import { apiClient } from "./api";

export interface Bank { name: string; code: string }
export interface BankAccount { id: string; bankCode: string; bankName: string | null; accountNumber: string; accountName: string; currency: string; isDefault: boolean }
export interface CheckedAccount { bankCode: string; bankName: string; accountNumber: string; accountName: string }

const ACCOUNTS = "/api/vendors/me/bank-accounts";

/** The Nigerian bank account a seller is paid into. */
export const bankAccountService = {
  /** `canAdd` is false in countries where the bank can't confirm an account. */
  async list(): Promise<{ accounts: BankAccount[]; canAdd: boolean }> {
    const res = await apiClient.get<{ accounts?: BankAccount[]; canAdd?: boolean }>(ACCOUNTS);
    return { accounts: res.accounts ?? [], canAdd: res.canAdd === true };
  },
  async banks(): Promise<Bank[]> {
    const res = await apiClient.get<{ banks?: Bank[] }>("/api/vendors/me/banks");
    return res.banks ?? [];
  },
  /** Asks the bank whose account it is. Saves nothing. */
  async check(input: { bankCode: string; accountNumber: string }): Promise<CheckedAccount> {
    return apiClient.post<CheckedAccount>(`${ACCOUNTS}/check`, input);
  },
  async save(account: CheckedAccount): Promise<void> {
    await apiClient.post(ACCOUNTS, { bankCode: account.bankCode, accountNumber: account.accountNumber, accountName: account.accountName });
  },
};

export const lastFour = (accountNumber: string) => `•••• ${accountNumber.slice(-4)}`;
