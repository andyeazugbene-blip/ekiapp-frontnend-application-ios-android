import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { useAuthStore } from "../../stores/authStore";
import { useCartStore, deliveryEligibilityMessage } from "../../stores/cartStore";
import { useCurrencyStore } from "../../stores/currencyStore";
import { walletService, type Wallet } from "../../services/walletService";
import { campaignService, type Campaign } from "../../services/campaignService";
import { promoService } from "../../services/promoService";
import { loyaltyService, storeDiscountOff, type StoreDiscount } from "../../services/webOrderService";
import { ApiRequestError } from "../../services/api/client";
import { localPaymentService, type LocalPaymentOption } from "../../services/localPaymentService";
import { presentPayment, isPaymentSheetAvailable } from "../../services/stripePayment";
import { addressService, type SavedAddress } from "../../services/addressService";
import { convertMoney, formatDisplayMoney } from "../../utils/currency";
import { GiftForm, readGiftDraft, type GiftDraft } from "../../components/home-cook/GiftForm";
import { CountrySelectField } from "../../components/shared/CountrySelectField";
import { buyerCountries, buyerCountryCode, countryDisplayName } from "../../utils/countries";
import { useLaunchSettings } from "../../services/launchSettingsService";
import { HeaderPill, PageHeader } from "../../components/shared/PageHeader";

function formatAddress(a: SavedAddress): string {
  return [a.line1, a.line2, a.city, a.postalCode, a.country].filter(Boolean).join(", ");
}

type PaymentMethod = "stripe" | "wallet" | "local";

const LOCAL_WORDS = {
  NGN: { title: "Pay in naira", hint: "Card, bank transfer or USSD" },
  GHS: { title: "Pay in cedis", hint: "Card or mobile money" },
} as const;
const LOCAL_COUNTRY = { NG: ["nigeria", "ng"], GH: ["ghana", "gh"] };

// What the server says about the code in the box, checked the same way it is
// checked at payment (each store in the basket, that store's own items).
type PromoQuote =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "valid"; code: string; discount: number }
  | { status: "invalid"; message: string };

function inferCountryFromCurrency(currency?: string): string {
  switch ((currency ?? "").toUpperCase()) {
    case "EUR":
      return "Europe";
    case "USD":
      return "United States";
    case "CAD":
      return "Canada";
    case "NGN":
      return "Nigeria";
    case "GBP":
    default:
      return "United Kingdom";
  }
}

export default function CheckoutScreen() {
  const router = useRouter();
  const items = useCartStore((s) => s.items);
  const cartCurrency = useCartStore((s) => s.checkoutCurrency);
  const subtotal = useCartStore((s) => s.subtotal());
  const deliveryTotal = useCartStore((s) => s.deliveryTotal());
  const grandTotal = useCartStore((s) => s.grandTotal());
  const deliveryEstimates = useCartStore((s) => s.deliveryEstimates);
  const ineligibleVendors = useCartStore((s) => s.ineligibleVendors());
  const createCheckout = useCartStore((s) => s.createCheckout);
  const syncWithServer = useCartStore((s) => s.syncWithServer);
  const calculateDelivery = useCartStore((s) => s.calculateDelivery);
  const clearCart = useCartStore((s) => s.clearCart);
  const storeDeliveryCountry = useCartStore((s) => s.deliveryCountry);
  const setDeliveryCountry = useCartStore((s) => s.setDeliveryCountry);
  const pendingPromoCode = useCartStore((s) => s.pendingPromoCode);
  const setPendingPromoCode = useCartStore((s) => s.setPendingPromoCode);
  const ensureCurrency = useCurrencyStore((s) => s.ensureCurrency);
  const user = useAuthStore((s) => s.user);

  const [address, setAddress] = useState("");
  const [country, setCountry] = useState("");
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [loadingAddresses, setLoadingAddresses] = useState(true);
  const [showAddressPicker, setShowAddressPicker] = useState(false);
  const [showAddAddressForm, setShowAddAddressForm] = useState(false);
  const [newAddress, setNewAddress] = useState({ recipientName: "", line1: "", city: "", postalCode: "", country: "", phone: "" });
  const [savingAddress, setSavingAddress] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("stripe");
  const [walletAmount, setWalletAmount] = useState("");
  const [localOption, setLocalOption] = useState<LocalPaymentOption | null>(null);
  const [localCheck, setLocalCheck] = useState(0);
  const choseMethod = useRef(false);
  const { localCountries } = useLaunchSettings();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showSuccess, setShowSuccess] = useState(false);
  const [createdOrderIds, setCreatedOrderIds] = useState<string[]>([]);
  const [appliedCampaign, setAppliedCampaign] = useState<{ title: string; discount: number } | null>(null);
  const [welcomeOffers, setWelcomeOffers] = useState<StoreDiscount[]>([]);
  const [giftsOn, setGiftsOn] = useState(false);
  const [giftDraft, setGiftDraft] = useState<GiftDraft | null>(null);
  const [offersCheck, setOffersCheck] = useState(0);
  const [eligibleDeal, setEligibleDeal] = useState<Campaign | null>(null);
  const [promoQuote, setPromoQuote] = useState<PromoQuote>({ status: "idle" });
  // Pre-filled from a shared store link's ?promo= param (see store/[slug].tsx)
  // instead of that banner being purely cosmetic — still just fills the
  // field, never auto-submits; the real validatePromo check still runs
  // when the buyer actually pays. Consumed once below so it doesn't leak
  // into an unrelated later checkout.
  const [promoCode, setPromoCode] = useState(() => pendingPromoCode);

  useEffect(() => {
    if (pendingPromoCode) setPendingPromoCode("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const walletBalance = wallet?.balance ?? 0;
  const checkoutCurrency = cartCurrency || items[0]?.product.currency || wallet?.currency || "GBP";
  const walletCurrency = wallet?.currency ?? checkoutCurrency;
  const walletMatchesCheckoutCurrency = walletCurrency.toUpperCase() === checkoutCurrency.toUpperCase();
  const parsedWalletAmount = Number(walletAmount) || 0;
  const parsedWalletAmountInCheckoutCurrency = walletMatchesCheckoutCurrency ? parsedWalletAmount : 0;
  const canPayFullyWithWallet = walletMatchesCheckoutCurrency && walletBalance >= grandTotal;
  const hasNoSavedAddress = !loadingAddresses && addresses.length === 0;
  // A delivery/currency-zone error (e.g. this address's country has no
  // matching delivery zone) clears deliveryEstimates and sets `error` — but
  // previously left the Pay button fully enabled, so the buyer could tap
  // into a payment attempt from a screen that was already showing a
  // blocking error. Once there's at least one item, a resolved (non-zero)
  // delivery estimate AND a selected address are required before payment.
  // A cart with multiple vendors may have SOME vendors eligible and one
  // specific vendor not — that still blocks payment (a single combined
  // charge can't silently drop that vendor's items), but the banner below
  // identifies exactly which vendor/items are the problem instead of a
  // blanket failure.
  const deliveryUnresolved = items.length > 0 && (deliveryEstimates.length === 0 || ineligibleVendors.length > 0);
  const canSubmitOrder = !submitting && items.length > 0 && !deliveryUnresolved && Boolean(selectedAddressId);

  // A code and a Hot Deal never stack: once a code is typed the server applies
  // the code (to that store's items) and skips the campaign, so the summary
  // must do the same or the buyer sees one total and is charged another.
  const codeEntered = promoCode.trim().length > 0;
  const storeIds = [...new Set(items.map((item) => item.product.vendorId))].sort().join(",");
  useEffect(() => {
    if (!storeIds) { setWelcomeOffers([]); return; }
    let cancelled = false;
    loyaltyService.discounts(storeIds.split(",")).then((answer) => { if (!cancelled) { setWelcomeOffers(answer.items); setGiftsOn(answer.giftsOn === true); } }).catch(() => {});
    return () => { cancelled = true; };
  }, [storeIds, offersCheck]);
  // Handbook AD07, M06 and M15: a welcome offer, loyalty reward or first-order offer applies by itself, per
  // store, and like a code it never stacks with a code or a Hot Deal. The server works it out again.
  const storeDiscounts = codeEntered ? [] : welcomeOffers.flatMap((offer) => {
    const storeItems = items.filter((item) => item.product.vendorId === offer.vendorId);
    const nativeCurrency = storeItems[0]?.product.currency;
    // A trade price is already the seller's lower price.
    if (storeItems.some((item) => item.trade?.atTrade)) return [];
    if (!nativeCurrency || nativeCurrency.toUpperCase() !== offer.terms.currency.toUpperCase()) return [];
    const off = storeDiscountOff(offer, storeItems.map((item) => ({ productId: item.product.id, minor: Math.round(item.product.price * 100) * item.quantity })));
    return off > 0 ? [{ vendorId: offer.vendorId, label: offer.label, amount: convertMoney(off / 100, nativeCurrency, checkoutCurrency) }] : [];
  });
  const welcomeDiscount = storeDiscounts.reduce((sum, entry) => sum + entry.amount, 0);
  const campaignDiscount = !codeEntered && welcomeDiscount === 0 && eligibleDeal && eligibleDeal.discountValue != null
    ? eligibleDeal.discountType === "PERCENTAGE"
      ? grandTotal * eligibleDeal.discountValue / 100
      : Math.min(eligibleDeal.discountValue / 100, grandTotal)
    : 0;
  const codeDiscount = promoQuote.status === "valid" ? Math.min(promoQuote.discount, grandTotal) : 0;
  const estimatedDiscount = codeEntered ? codeDiscount : welcomeDiscount > 0 ? Math.min(welcomeDiscount, grandTotal) : campaignDiscount;
  const estimatedTotal = Math.max(0, grandTotal - estimatedDiscount);
  const local = paymentMethod === "local" ? localOption : null;
  const summary = local
    ? { currency: local.currency as string, items: local.subtotal / 100, delivery: local.delivery / 100, total: local.total / 100 }
    : { currency: checkoutCurrency, items: subtotal, delivery: deliveryTotal, total: estimatedDiscount > 0 ? estimatedTotal : grandTotal };
  const chooseMethod = (method: PaymentMethod) => { choseMethod.current = true; setPaymentMethod(method); if (error) setError(""); };

  useEffect(() => {
    const code = promoCode.trim().toUpperCase();
    if (!code || items.length === 0) {
      setPromoQuote({ status: "idle" });
      return;
    }
    setPromoQuote({ status: "checking" });
    let cancelled = false;
    const timer = setTimeout(async () => {
      const byVendor = new Map<string, typeof items>();
      for (const item of items) {
        const list = byVendor.get(item.product.vendorId) ?? [];
        list.push(item);
        byVendor.set(item.product.vendorId, list);
      }
      let message = "This code isn't valid for the stores in your basket.";
      for (const [vendorId, vendorItems] of byVendor) {
        if (vendorItems.some((item) => item.trade?.atTrade)) {
          message = "Codes don't work with trade prices.";
          continue;
        }
        const lines = vendorItems.map((item) => ({
          productId: item.product.id,
          amount: Math.round(item.product.price * 100) * item.quantity,
          quantity: item.quantity,
        }));
        const orderAmount = lines.reduce((sum, line) => sum + line.amount, 0);
        try {
          const result = await promoService.validatePromo(code, orderAmount, vendorId, undefined, lines);
          const nativeCurrency = vendorItems[0]?.product.currency ?? checkoutCurrency;
          const discount = convertMoney(result.discountAmount / 100, nativeCurrency, checkoutCurrency);
          if (!cancelled) setPromoQuote({ status: "valid", code, discount });
          return;
        } catch (err) {
          // "Not this store's code" is expected while trying each store; any
          // other reason (minimum spend, expired, used) is the one to show.
          if (err instanceof ApiRequestError && !/^Invalid promo code/.test(err.message)) message = err.message;
        }
      }
      if (!cancelled) setPromoQuote({ status: "invalid", message });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [promoCode, items, checkoutCurrency]);

  useEffect(() => {
    // Checkout can be reached without passing back through the cart screen
    // (backgrounded app resumed here, a deep link, a slow re-render) — always
    // re-sync with the server on mount so the price/stock shown here, and
    // used to compute the total the buyer is about to pay, is live rather
    // than whatever was cached from whenever the cart was last touched.
    syncWithServer().catch(() => {});
    walletService
      .getWallet()
      .then((nextWallet) => setWallet(nextWallet))
      .catch(() => {});
    campaignService
      .getMyCampaigns()
      .then((campaigns) => {
        const best = campaigns.find(
          (c) => c.type === "HOT_DEAL" && c.eligible && c.discountType && c.discountValue != null && c.discountValue > 0,
        );
        setEligibleDeal(best ?? null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    ensureCurrency(checkoutCurrency).catch(() => undefined);
  }, [checkoutCurrency, ensureCurrency]);

  useEffect(() => {
    let cancelled = false;
    addressService
      .getAddresses()
      .then((list) => {
        if (cancelled) return;
        setAddresses(list);
        const preferred = list.find((a) => a.isDefault) ?? list[0];
        if (preferred) {
          setSelectedAddressId(preferred.id);
          setAddress(formatAddress(preferred));
          setCountry(preferred.country);
          setDeliveryCountry(preferred.country);
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingAddresses(false); });
    return () => { cancelled = true; };
    // Runs once on mount — the buyer's address book doesn't change from
    // anything else on this screen re-rendering.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Only fall back to a currency-inferred country when the buyer genuinely
    // has no saved address yet — once an address exists, IT is the source
    // of truth for delivery country, not a currency guess.
    if (addresses.length > 0 || loadingAddresses) return;
    const profileCountry =
      user && "country" in user && typeof user.country === "string"
        ? user.country.trim()
        : "";
    const nextCountry = profileCountry || storeDeliveryCountry || inferCountryFromCurrency(checkoutCurrency);
    setCountry((current) => current || nextCountry);
    setDeliveryCountry(nextCountry);
  }, [addresses.length, checkoutCurrency, loadingAddresses, setDeliveryCountry, storeDeliveryCountry, user]);

  // A store in Nigeria or Ghana, delivering there, can be paid in its own currency when Admin has that switched on.
  useEffect(() => {
    if (!items.length || !country.trim()) { setLocalOption(null); return; }
    let cancelled = false;
    localPaymentService.option(country.trim())
      .then((option) => {
        if (cancelled) return;
        setLocalOption(option);
        // People who live there start on it. Anyone paying from abroad most likely has a card from abroad.
        const home = user && "country" in user && typeof user.country === "string" ? user.country.trim().toLowerCase() : "";
        if (!choseMethod.current && option && (!home || LOCAL_COUNTRY[option.countryCode].includes(home))) setPaymentMethod("local");
        if (!option) setPaymentMethod((method) => (method === "local" ? "stripe" : method));
      })
      .catch(() => { if (!cancelled) { setLocalOption(null); setPaymentMethod((method) => (method === "local" ? "stripe" : method)); } });
    return () => { cancelled = true; };
  }, [country, items, localCheck, user]);

  useEffect(() => {
    if (!items.length || !country.trim()) return;
    calculateDelivery(country.trim()).catch((err) => {
      setError(err instanceof Error ? err.message : "Could not calculate delivery for this country.");
    });
  }, [calculateDelivery, country, items.length]);

  const selectAddress = (a: SavedAddress) => {
    setSelectedAddressId(a.id);
    setAddress(formatAddress(a));
    setCountry(a.country);
    setDeliveryCountry(a.country);
    setShowAddressPicker(false);
    setShowAddAddressForm(false);
    if (error) setError("");
  };

  const handleSaveNewAddress = async () => {
    if (!newAddress.recipientName.trim() || !newAddress.line1.trim() || !newAddress.city.trim() || !newAddress.country.trim()) {
      setError("Enter a recipient name, address line, city, and country to save this address.");
      return;
    }
    setSavingAddress(true);
    try {
      const saved = await addressService.createAddress({
        recipientName: newAddress.recipientName.trim(),
        line1: newAddress.line1.trim(),
        city: newAddress.city.trim(),
        postalCode: newAddress.postalCode.trim(),
        country: newAddress.country.trim(),
        phone: newAddress.phone.trim() || undefined,
        isDefault: addresses.length === 0,
      });
      setAddresses((prev) => [...prev, saved]);
      selectAddress(saved);
      setNewAddress({ recipientName: "", line1: "", city: "", postalCode: "", country: "", phone: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this address.");
    } finally {
      setSavingAddress(false);
    }
  };

  const handlePlaceOrder = async () => {
    // Re-entrancy guard: `disabled={submitting}` on the button stops a
    // SECOND real tap once React has re-rendered, but two rapid taps in the
    // same event-loop tick (before that re-render lands) can both invoke
    // this handler — this is the actual gate that stops a real double
    // checkout attempt, not just the visual disabled state.
    if (submitting) return;
    if (!selectedAddressId || !address.trim()) {
      setError("Add a delivery address to continue.");
      return;
    }
    if (deliveryUnresolved) {
      setError(
        ineligibleVendors.length > 0
          ? deliveryEligibilityMessage(ineligibleVendors)
          : "We can't deliver to this address yet. Choose another address or check the vendor's delivery area.",
      );
      return;
    }
    if (local) {
      setError("");
      setSubmitting(true);
      try {
        const { reference } = await localPaymentService.start({ deliveryAddress: address.trim(), deliveryCountry: country.trim(), expectedTotal: local.total });
        router.push({ pathname: "/local-payment", params: { ref: reference, open: "1" } } as any);
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === "TOTAL_CHANGED") { setLocalCheck((count) => count + 1); void syncWithServer().catch(() => {}); }
        const ours = err instanceof ApiRequestError && err.status < 500;
        setError(ours || !(err instanceof ApiRequestError) && err instanceof Error ? err.message : "We couldn't open the payment page. You haven't been charged. Please try again.");
      } finally { setSubmitting(false); }
      return;
    }
    const { gift, problem } = readGiftDraft(giftsOn ? giftDraft : null);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");

    if (items.length === 0) {
      setError("Your cart is empty.");
      return;
    }
    if (paymentMethod === "wallet" && !walletMatchesCheckoutCurrency) {
      setError("Wallet currency doesn't match this checkout. Use Card instead.");
      return;
    }
    if (paymentMethod === "wallet" && walletBalance < grandTotal) {
      setError("Insufficient wallet balance. Use Card instead.");
      return;
    }
    if (paymentMethod === "stripe" && !isPaymentSheetAvailable()) {
      setError("Card payment is not available on this device. Please use wallet payment or try again.");
      return;
    }

    setSubmitting(true);
    try {
      const walletCents = paymentMethod === "wallet" ? Math.round(walletBalance * 100) : undefined;
      const trimmedPromo = promoCode.trim() || undefined;
      const intent = await createCheckout(address.trim(), walletCents, country.trim(), trimmedPromo, storeDiscounts.map((entry) => entry.vendorId), gift);
      setCreatedOrderIds(intent.orderIds);
      setAppliedCampaign(
        intent.campaignTitle && intent.campaignDiscount
          ? { title: intent.campaignTitle, discount: intent.campaignDiscount }
          : null,
      );
      if (intent.clientSecret === "wallet_paid") {
        await clearCart(); setShowSuccess(true); return;
      }
      if (paymentMethod === "wallet") {
        setError("Wallet payment failed. Please try again or use Card."); return;
      }
      if (!intent.clientSecret || intent.clientSecret === "") {
        setError("Payment could not be processed. Please try again."); return;
      }
      const result = await presentPayment({ clientSecret: intent.clientSecret, merchantDisplayName: "Eki" });
      if (result.status === "succeeded") { await clearCart(); setShowSuccess(true); return; }
      if (result.status === "cancelled") { setError("Cancelled."); return; }
      setError(result.message);
    } catch (err) {
      // The total on screen had a discount that has since ended: show the new total before they pay.
      if (err instanceof ApiRequestError && err.code === "SELLER_DISCOUNT_GONE") setOffersCheck((count) => count + 1);
      if (err instanceof ApiRequestError && err.code === "TRADE_PRICE_CHANGED") void syncWithServer().catch(() => {});
      setError(err instanceof Error ? err.message : "Failed.");
    }
    finally { setSubmitting(false); }
  };

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <PageHeader title="Complete your order" back="/(buyer)/cart" right={<HeaderPill text={summary.currency.toUpperCase()} />} />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.protectionBanner}>
          <Ionicons name="shield-checkmark-outline" size={16} color="#076B51" />
          <Text style={styles.protectionText}>We pay the vendor after delivery is confirmed</Text>
        </View>

        <Text style={styles.fieldLabel}>Delivery address</Text>
        {loadingAddresses ? (
          <View style={styles.addressCard}>
            <ActivityIndicator color="#076B51" size="small" />
          </View>
        ) : hasNoSavedAddress && !showAddAddressForm ? (
          <View style={styles.addressEmptyCard}>
            <Ionicons name="location-outline" size={22} color="#5F6B66" />
            <Text style={styles.addressEmptyText}>Add a delivery address to continue.</Text>
            <TouchableOpacity onPress={() => setShowAddAddressForm(true)} activeOpacity={0.85} style={styles.addAddressBtn}>
              <Text style={styles.addAddressBtnText}>Add address</Text>
            </TouchableOpacity>
          </View>
        ) : showAddAddressForm ? (
          <View style={styles.addressFormCard}>
            <TextInput style={styles.input} placeholder="Recipient name" placeholderTextColor="#6F7C76" value={newAddress.recipientName} onChangeText={(v) => setNewAddress((p) => ({ ...p, recipientName: v }))} />
            <TextInput style={[styles.input, { marginTop: 8 }]} placeholder="Address line" placeholderTextColor="#6F7C76" value={newAddress.line1} onChangeText={(v) => setNewAddress((p) => ({ ...p, line1: v }))} />
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="City" placeholderTextColor="#6F7C76" value={newAddress.city} onChangeText={(v) => setNewAddress((p) => ({ ...p, city: v }))} />
              <TextInput style={[styles.input, { flex: 1 }]} placeholder="Postal code" placeholderTextColor="#6F7C76" value={newAddress.postalCode} onChangeText={(v) => setNewAddress((p) => ({ ...p, postalCode: v }))} />
            </View>
            <View style={{ marginTop: 8 }}>
              <CountrySelectField
                options={buyerCountries(localCountries)}
                value={buyerCountryCode(newAddress.country)}
                onSelect={(code) => setNewAddress((p) => ({ ...p, country: countryDisplayName(code) }))}
                placeholder="Select country"
                sheetTitle="Select country"
              />
            </View>
            <TextInput style={[styles.input, { marginTop: 8 }]} placeholder="Phone (optional)" placeholderTextColor="#6F7C76" keyboardType="phone-pad" value={newAddress.phone} onChangeText={(v) => setNewAddress((p) => ({ ...p, phone: v }))} />
            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <TouchableOpacity onPress={handleSaveNewAddress} disabled={savingAddress} activeOpacity={0.85} style={[styles.addAddressBtn, { flex: 1 }, savingAddress && { opacity: 0.6 }]}>
                {savingAddress ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.addAddressBtnText}>Save address</Text>}
              </TouchableOpacity>
              {addresses.length > 0 ? (
                <TouchableOpacity onPress={() => setShowAddAddressForm(false)} activeOpacity={0.85} style={styles.addressCancelBtn}>
                  <Text style={styles.addressCancelBtnText}>Cancel</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={styles.addressCard}>
            <View style={{ flex: 1 }}>
              {addresses.find((a) => a.id === selectedAddressId) ? (
                <>
                  <Text style={styles.addressName}>{addresses.find((a) => a.id === selectedAddressId)!.recipientName}</Text>
                  <Text style={styles.addressText}>{address}</Text>
                </>
              ) : (
                <Text style={styles.addressText}>{address}</Text>
              )}
            </View>
            <TouchableOpacity onPress={() => setShowAddressPicker(true)} activeOpacity={0.85} style={styles.changeAddressBtn}>
              <Text style={styles.changeAddressBtnText}>Change</Text>
            </TouchableOpacity>
          </View>
        )}

        {showAddressPicker ? (
          <View style={styles.addressPickerCard}>
            {addresses.map((a) => (
              <TouchableOpacity key={a.id} onPress={() => selectAddress(a)} activeOpacity={0.85} style={styles.addressPickerRow}>
                <Ionicons name={a.id === selectedAddressId ? "radio-button-on" : "radio-button-off"} size={18} color="#076B51" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.addressName}>{a.recipientName}</Text>
                  <Text style={styles.addressText}>{formatAddress(a)}</Text>
                </View>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              onPress={() => { setShowAddressPicker(false); setShowAddAddressForm(true); }}
              activeOpacity={0.85}
              style={styles.addressPickerRow}
            >
              <Ionicons name="add-circle-outline" size={18} color="#076B51" />
              <Text style={[styles.addressName, { color: "#076B51" }]}>Add new address</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowAddressPicker(false)} activeOpacity={0.85} style={styles.addressCancelBtn}>
              <Text style={styles.addressCancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {deliveryUnresolved && selectedAddressId ? (
          <View style={[styles.infoBanner, { backgroundColor: "#FDECEC" }]}>
            <Ionicons name="alert-circle-outline" size={18} color="#B42318" style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoBannerText, { color: "#B42318" }]}>
                {ineligibleVendors.length > 0
                  ? deliveryEligibilityMessage(ineligibleVendors)
                  : "We can't deliver to this address yet. Choose another address or check the vendor's delivery area."}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {ineligibleVendors.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => router.push("/(buyer)/cart" as any)}
                    activeOpacity={0.85}
                    style={[styles.chooseAnotherBtn, { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#B42318" }]}
                  >
                    <Text style={[styles.chooseAnotherBtnText, { color: "#B42318" }]}>View affected items</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={() => setShowAddressPicker(true)} activeOpacity={0.85} style={styles.chooseAnotherBtn}>
                  <Text style={styles.chooseAnotherBtnText}>Choose another address</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}

        {giftsOn && !local && items.length > 0 ? (
          <GiftForm draft={giftDraft} payerName={(user?.name ?? "").trim().split(/\s+/)[0] ?? ""} onChange={setGiftDraft} />
        ) : null}

        {local ? null : <>
        <Text style={styles.fieldLabel}>Promo code</Text>
        <View style={styles.inputWrap}>
          <TextInput
            style={styles.input}
            placeholder="Enter promo or deal code (optional)"
            placeholderTextColor="#6F7C76"
            value={promoCode}
            autoCapitalize="characters"
            onChangeText={(value) => {
              setPromoCode(value);
              if (error) setError("");
            }}
          />
        </View>
        {promoQuote.status === "checking" ? (
          <Text style={styles.promoHint}>Checking code…</Text>
        ) : promoQuote.status === "invalid" ? (
          <Text style={[styles.promoHint, styles.promoHintError]}>{promoQuote.message}</Text>
        ) : promoQuote.status === "valid" ? (
          <Text style={[styles.promoHint, styles.promoHintOk]}>
            {promoQuote.code} applied{eligibleDeal ? ` (replaces ${eligibleDeal.title})` : ""}
          </Text>
        ) : null}
        </>}

        <Text style={styles.fieldLabel}>Pay with</Text>
        <View style={styles.paymentOptions}>
          {localOption ? (
            <TouchableOpacity
              onPress={() => chooseMethod("local")}
              accessibilityRole="radio"
              accessibilityState={{ checked: paymentMethod === "local" }}
              accessibilityLabel={LOCAL_WORDS[localOption.currency].title}
              style={[styles.paymentOption, paymentMethod === "local" && styles.paymentOptionActive]}
            >
              <Ionicons name="phone-portrait-outline" size={18} color={paymentMethod === "local" ? "#076B51" : "#5F6B66"} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.paymentOptionText, paymentMethod === "local" && styles.paymentOptionTextActive]}>{LOCAL_WORDS[localOption.currency].title}</Text>
                <Text style={styles.paymentOptionHint}>{LOCAL_WORDS[localOption.currency].hint}</Text>
              </View>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => chooseMethod("stripe")}
            accessibilityRole="radio"
            accessibilityState={{ checked: paymentMethod === "stripe" }}
            accessibilityLabel="Pay with card"
            style={[styles.paymentOption, paymentMethod === "stripe" && styles.paymentOptionActive]}
          >
            <Ionicons name="card-outline" size={18} color={paymentMethod === "stripe" ? "#076B51" : "#5F6B66"} />
            <Text style={[styles.paymentOptionText, paymentMethod === "stripe" && styles.paymentOptionTextActive]}>Card</Text>
            <Text style={styles.paymentOptionHint}>Pay full amount with card</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => chooseMethod("wallet")}
            accessibilityRole="radio"
            accessibilityState={{ checked: paymentMethod === "wallet", disabled: !canPayFullyWithWallet }}
            accessibilityLabel={canPayFullyWithWallet ? "Pay with wallet" : "Pay with wallet — insufficient balance"}
            style={[styles.paymentOption, paymentMethod === "wallet" && styles.paymentOptionActive, !canPayFullyWithWallet && styles.paymentOptionDisabled]}
            disabled={!canPayFullyWithWallet}
          >
            <Ionicons name="wallet-outline" size={18} color={paymentMethod === "wallet" ? "#076B51" : "#5F6B66"} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.paymentOptionText, paymentMethod === "wallet" && styles.paymentOptionTextActive]}>Wallet</Text>
              <Text style={styles.paymentOptionHint}>
                {canPayFullyWithWallet ? `Balance: ${formatDisplayMoney(walletBalance, walletCurrency, checkoutCurrency)}` : "Insufficient balance"}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {local ? (
          <View style={styles.infoBanner}>
            <Ionicons name="information-circle-outline" size={18} color="#8A5A00" style={{ marginTop: 1 }} />
            <Text style={styles.infoBannerText}>You'll pay on a secure page, then come back here. Codes, discounts and gifts don't work with this way of paying yet.</Text>
          </View>
        ) : null}

        {!local && !walletMatchesCheckoutCurrency && wallet ? (
          <View style={styles.infoBanner}>
            <Ionicons name="information-circle-outline" size={18} color="#8A5A00" style={{ marginTop: 1 }} />
            <Text style={styles.infoBannerText}>
              Your wallet is {walletCurrency}. This checkout is {checkoutCurrency}, so wallet funds are display-only here.
            </Text>
          </View>
        ) : null}

        {paymentMethod === "stripe" && !isPaymentSheetAvailable() ? (
          <View style={styles.infoBanner}>
            <Ionicons name="information-circle-outline" size={18} color="#8A5A00" style={{ marginTop: 1 }} />
            <Text style={styles.infoBannerText}>
              Card payment is not available on this device. Please use wallet payment instead.
            </Text>
          </View>
        ) : null}

        {paymentMethod === "wallet" ? (
          <View style={styles.infoBanner}>
            <Ionicons name="wallet-outline" size={18} color="#076B51" style={{ marginTop: 1 }} />
            <Text style={[styles.infoBannerText, { color: "#076B51" }]}>
              Full amount deducted from your wallet.
            </Text>
          </View>
        ) : null}

        <View style={styles.summarySection}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Items total</Text>
            <Text style={styles.summaryValue}>{formatDisplayMoney(summary.items, summary.currency, summary.currency)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Shipping</Text>
            <Text style={styles.summaryValue}>{formatDisplayMoney(summary.delivery, summary.currency, summary.currency)}</Text>
          </View>
          {!local && estimatedDiscount > 0 && (promoQuote.status === "valid" || welcomeDiscount > 0 || eligibleDeal) ? (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: "#B42318" }]}>
                {promoQuote.status === "valid" ? `Code ${promoQuote.code}` : welcomeDiscount > 0 ? [...new Set(storeDiscounts.map((entry) => entry.label))].join(" and ") : eligibleDeal?.title}
              </Text>
              <Text style={[styles.summaryValue, { color: "#B42318" }]}>
                −{formatDisplayMoney(estimatedDiscount, checkoutCurrency, checkoutCurrency)}
              </Text>
            </View>
          ) : null}
          {paymentMethod === "wallet" ? (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: "#076B51" }]}>Paid with wallet</Text>
              <Text style={[styles.summaryValue, { color: "#076B51" }]}>
                {formatDisplayMoney(estimatedDiscount > 0 ? estimatedTotal : grandTotal, checkoutCurrency, checkoutCurrency)}
              </Text>
            </View>
          ) : null}
          <View style={[styles.summaryRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Final total</Text>
            <Text style={styles.totalValue}>{formatDisplayMoney(summary.total, summary.currency, summary.currency)}</Text>
          </View>
        </View>

        {/* The delivery-unresolved case already has its own dedicated
            banner (with a "Choose another address" action) right after the
            address section above — showing it again here as a second,
            duplicate banner is exactly the "repeated warning" this screen
            used to have. This generic line only ever shows OTHER errors
            (payment failures, validation messages) that aren't already
            covered by a dedicated banner elsewhere on the screen. */}
        {error && !deliveryUnresolved ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity
          onPress={handlePlaceOrder}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={submitting ? "Processing payment" : canSubmitOrder ? "Pay securely" : !selectedAddressId ? "Add a delivery address to continue" : "Resolve delivery issue to continue"}
          accessibilityState={{ busy: submitting, disabled: !canSubmitOrder }}
          style={[styles.placeOrderBtn, !canSubmitOrder && { opacity: 0.6 }]}
          disabled={!canSubmitOrder}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.placeOrderText}>
              {!selectedAddressId ? "Add a delivery address to continue" : deliveryUnresolved ? "Resolve delivery issue to continue" : "Pay Securely"}
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={showSuccess} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIcon}>
              <Ionicons name="checkmark-circle" size={40} color="#076B51" />
            </View>
            <Text style={styles.modalTitle}>Payment Successful</Text>
            <Text style={styles.modalBody}>
              {createdOrderIds.length > 1
                ? `Your order has been split across ${createdOrderIds.length} sellers — each has been notified and will fulfil their part separately.`
                : "Your order has been placed and the vendor has been notified."}
              {giftsOn && giftDraft ? ` Open it to send ${giftDraft.recipientName.trim()} their gift page.` : ""}
            </Text>
            {appliedCampaign ? (
              <Text style={styles.modalDiscount}>
                {appliedCampaign.title} applied: −{formatDisplayMoney(appliedCampaign.discount / 100, checkoutCurrency, checkoutCurrency)}
              </Text>
            ) : null}
            <TouchableOpacity onPress={() => { setShowSuccess(false); router.replace("/(buyer)/orders" as any); }} activeOpacity={0.85} style={styles.trackBtn}>
              <Text style={styles.trackBtnText}>View Orders</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setShowSuccess(false);
                router.replace({ pathname: "/(buyer)/explore", params: { view: "products" } } as any);
              }}
              activeOpacity={0.85}
              style={styles.closeModalBtn}
            >
              <Text style={styles.closeModalText}>Continue Shopping</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  protectionBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F1F4F2", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 24 },
  protectionText: { flex: 1, fontSize: 12, fontFamily: "Outfit-Regular", color: "#1F2A26" },
  fieldLabel: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#5F6B66", marginBottom: 8 },
  inputWrap: { backgroundColor: "#F1F4F2", borderRadius: 12, marginBottom: 20 },
  input: { minHeight: 50, paddingHorizontal: 16, fontSize: 14, fontFamily: "Outfit-Regular", color: "#1F2A26", backgroundColor: "#F1F4F2", borderRadius: 12 },
  addressCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#F1F4F2", borderRadius: 12, padding: 16, marginBottom: 20, gap: 12 },
  addressEmptyCard: { alignItems: "center", backgroundColor: "#F1F4F2", borderRadius: 12, padding: 20, marginBottom: 20, gap: 10 },
  addressEmptyText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center" },
  addressFormCard: { backgroundColor: "#F1F4F2", borderRadius: 12, padding: 14, marginBottom: 20, borderWidth: 1, borderColor: "#E2E9E5" },
  addAddressBtn: { height: 44, borderRadius: 10, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  addAddressBtnText: { fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  addressCancelBtn: { height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, borderWidth: 1, borderColor: "#E2E9E5" },
  addressCancelBtnText: { fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#5F6B66" },
  changeAddressBtn: { height: 36, borderRadius: 10, borderWidth: 1, borderColor: "#076B51", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  changeAddressBtnText: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#076B51" },
  addressName: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  addressText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 2 },
  addressPickerCard: { backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: "#E2E9E5", padding: 12, marginBottom: 20, gap: 4 },
  addressPickerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  chooseAnotherBtn: { marginTop: 8, alignSelf: "flex-start", height: 36, borderRadius: 10, backgroundColor: "#B42318", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  chooseAnotherBtnText: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  paymentOptions: { gap: 8, marginBottom: 20 },
  paymentOption: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F1F4F2", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, borderWidth: 1.5, borderColor: "transparent" },
  paymentOptionActive: { borderColor: "#076B51", backgroundColor: "rgba(7,107,81,0.05)" },
  paymentOptionDisabled: { opacity: 0.5 },
  paymentOptionText: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#1F2A26" },
  paymentOptionTextActive: { color: "#076B51" },
  paymentOptionHint: { fontSize: 11, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 2 },
  infoBanner: { backgroundColor: "#FFF6E0", borderRadius: 12, padding: 12, marginBottom: 16, flexDirection: "row", gap: 8 },
  infoBannerText: { flex: 1, fontSize: 12, fontFamily: "Outfit-Regular", color: "#8A5A00", lineHeight: 18 },
  summarySection: { marginBottom: 16 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8 },
  summaryLabel: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66" },
  summaryValue: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#1F2A26" },
  totalRow: { borderTopWidth: 1, borderTopColor: "#E2E9E5", marginTop: 8, paddingTop: 12 },
  totalLabel: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  totalValue: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#076B51" },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#B42318", textAlign: "center", marginBottom: 12 },
  placeOrderBtn: { height: 52, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  placeOrderText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center", paddingHorizontal: 24 },
  modalCard: { width: "100%", backgroundColor: "#FFFFFF", borderRadius: 24, padding: 28, alignItems: "center" },
  modalIcon: { marginBottom: 16 },
  modalTitle: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center" },
  modalBody: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", marginTop: 8, lineHeight: 21 },
  promoHint: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: -8, marginBottom: 12, marginHorizontal: 4 },
  promoHintError: { color: "#B42318" },
  promoHintOk: { color: "#076B51" },
  modalDiscount: { fontSize: 13, fontFamily: "Outfit-Medium", color: "#076B51", textAlign: "center", marginTop: 8 },
  trackBtn: { width: "100%", height: 52, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center", marginTop: 20 },
  trackBtnText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  closeModalBtn: { width: "100%", height: 44, alignItems: "center", justifyContent: "center", marginTop: 10 },
  closeModalText: { fontSize: 13, fontFamily: "Outfit-Medium", color: "#5F6B66" },
});

