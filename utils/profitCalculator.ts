/**
 * "How much could this cooking day make?" (Home Cook handbook, section 10a).
 * An estimate, never a promise: costs the cook didn't enter and tax are not included.
 * All money is in minor units (pence, cents).
 */
export type ProfitInput = {
  /** One-off costs for the whole batch: ingredients, packaging, labour, transport, fees, overhead. */
  fixedCosts: number;
  /** Cost that grows with every extra portion, such as a container. Optional. */
  perPortionCost: number;
  portions: number;
  pricePerPortion: number;
};

export type ProfitResult = {
  totalCosts: number;
  revenue: number;
  costPerPortion: number | null;
  surplus: number;
  /** Fewest portions that cover the costs; null when every portion loses money. */
  breakEven: number | null;
  /** True when even selling every portion doesn't cover the costs. */
  shortOfBreakEven: boolean;
};

export function estimateProfit(input: ProfitInput): ProfitResult {
  const fixed = Math.max(0, Math.round(input.fixedCosts));
  const variable = Math.max(0, Math.round(input.perPortionCost));
  const portions = Math.max(0, Math.floor(input.portions));
  const price = Math.max(0, Math.round(input.pricePerPortion));
  const totalCosts = fixed + variable * portions;
  const revenue = price * portions;
  const margin = price - variable;
  const breakEven = margin > 0 ? Math.max(fixed === 0 ? 0 : 1, Math.ceil(fixed / margin)) : null;
  return {
    totalCosts,
    revenue,
    costPerPortion: portions > 0 ? Math.round(totalCosts / portions) : null,
    surplus: revenue - totalCosts,
    breakEven,
    shortOfBreakEven: breakEven === null || breakEven > portions,
  };
}

/** Reads "12.50" or "12,50" as 1250. Empty means 0; anything else is null. */
export function readMoney(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!clean) return 0;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
