/** Money typed by a seller, kept in minor units (pence, cents). */
export const minorFrom = (text: string): number | null => {
  const value = Number(text.replace(",", "."));
  return text.trim() && Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
};
export const textFrom = (minor: number | null) => (minor ? (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2) : "");
export const symbolOf = (currency: string) => {
  try { return new Intl.NumberFormat("en-GB", { style: "currency", currency }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency; }
  catch { return currency; }
};
