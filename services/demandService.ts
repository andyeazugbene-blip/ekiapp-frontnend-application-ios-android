import { apiClient } from "./api/client";

/** Stage 8: buyers waiting for a meal, and polls on what to cook next. Counts only, never contacts. */
export interface PollOption { id: string; productId: string; title: string; votes: number }
export interface SellerPoll {
  id: string;
  question: string;
  open: boolean;
  closesAt: string;
  totalVotes: number;
  waitingForResult: number;
  options: PollOption[];
  chosenOptionId: string | null;
  cookingDayId: string | null;
  announcedAt: string | null;
  url: string;
}
export interface Demand {
  waitlist: { productId: string; title: string; waiting: number }[];
  polls: SellerPoll[];
}

const BASE = "/api/home-cook";
const at = (id: string) => encodeURIComponent(id);

export const demandService = {
  demand: () => apiClient.get<Demand>(`${BASE}/me/demand`),
  createPoll: (input: { productIds: string[]; closesAt: string; question?: string }) => apiClient.post<{ id: string; url: string }>(`${BASE}/me/polls`, input),
  closePoll: (id: string) => apiClient.post<{ closed: true }>(`${BASE}/me/polls/${at(id)}/close`, {}),
  announcePoll: (id: string, optionId: string, cookingDayId: string) => apiClient.post<{ announced: true; told: number }>(`${BASE}/me/polls/${at(id)}/announce`, { optionId, cookingDayId }),
  mealAlert: (mealId: string) => apiClient.get<{ waiting: boolean }>(`${BASE}/meals/${at(mealId)}/alert`),
  joinMealAlert: (mealId: string) => apiClient.post<{ waiting: boolean }>(`${BASE}/meals/${at(mealId)}/alert`, {}),
};
