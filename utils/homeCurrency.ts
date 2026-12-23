import { isEuropeanCountry } from "../services/deliveryService";
import { countryCodeForName } from "./countries";
import type { SupportedCurrency } from "./currency";

const BY_COUNTRY: Record<string, SupportedCurrency> = { GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NG: "NGN", GH: "GHS", KE: "KES", ZA: "ZAR", NIGERIA: "NGN", GHANA: "GHS", KENYA: "KES", "SOUTH AFRICA": "ZAR" };

/**
 * The money a buyer thinks in, from the country on their account. The shop used to
 * copy the currency of whichever item came first, so one new Canadian item showed a
 * buyer in London every price in Canadian dollars. Null when the country is unknown.
 */
export function homeCurrency(user: unknown): SupportedCurrency | null {
  const country = user && typeof user === "object" && "country" in user && typeof user.country === "string" ? user.country : null;
  if (!country) return null;
  return BY_COUNTRY[countryCodeForName(country) ?? country.toUpperCase()] ?? (isEuropeanCountry(country) ? "EUR" : null);
}
