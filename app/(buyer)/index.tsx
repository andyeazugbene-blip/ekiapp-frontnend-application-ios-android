import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  useWindowDimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { productService } from "../../services/productService";
import { campaignService, type Campaign } from "../../services/campaignService";
import { marketingService, type PublicDeals } from "../../services/marketingService";
import { formatMoney } from "../../utils/currency";
import { communityBuyService } from "../../services/communityBuyService";
import { DealCard, ProductCard, StoreCard, type HomeDeal } from "../../components/buyer/HomeCards";
import { GREEN, LINE, MINT, SheetHeader } from "../../components/buyer/SheetHeader";
import { useFocusRefresh } from "../../hooks/useFocusRefresh";
import { useFeatureStore } from "../../stores/featureStore";
import { useCartStore } from "../../stores/cartStore";
import { useFavoritesStore } from "../../stores/favoritesStore";
import { useCurrencyStore } from "../../stores/currencyStore";
import { homeCurrency } from "../../utils/homeCurrency";
import { useAuthStore } from "../../stores/authStore";
import { type Product } from "../../types/product";
import { type VendorSummary } from "../../types/vendor";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { vendorService } from "../../services/vendorService";
import { formatDisplayMoney } from "../../utils/currency";

/** Cards show enough of the next one to say there is more; measured live, so folding phones and split screen fit. */
const cardWidths = (width: number) => ({ deal: Math.min(width - 56, 330), store: Math.min(width - 130, 240), product: Math.min((width - 52) / 2, 200) });

function rankProducts(products: Product[], vendors: VendorSummary[]): Product[] {
  const vendorMap = new Map(vendors.map((vendor) => [vendor.id, vendor]));
  const now = Date.now();

  return [...products].sort((left, right) => {
    const leftVendor = vendorMap.get(left.vendorId);
    const rightVendor = vendorMap.get(right.vendorId);

    const leftAgeDays = Math.max(1, (now - Date.parse(left.createdAt || new Date().toISOString())) / 86400000);
    const rightAgeDays = Math.max(1, (now - Date.parse(right.createdAt || new Date().toISOString())) / 86400000);

    const leftScore =
      (leftVendor?.totalOrders ?? 0) * 5 +
      (leftVendor?.rating ?? 0) * 20 +
      Math.min(left.stock, 50) * 0.7 +
      (left.images?.[0] ? 12 : 0) +
      Math.max(0, 30 - leftAgeDays);

    const rightScore =
      (rightVendor?.totalOrders ?? 0) * 5 +
      (rightVendor?.rating ?? 0) * 20 +
      Math.min(right.stock, 50) * 0.7 +
      (right.images?.[0] ? 12 : 0) +
      Math.max(0, 30 - rightAgeDays);

    if (rightScore !== leftScore) return rightScore - leftScore;
    return Date.parse(right.createdAt) - Date.parse(left.createdAt);
  });
}

function rankVendors(vendors: VendorSummary[], products: Product[]): VendorSummary[] {
  const productCountMap = products.reduce<Map<string, number>>((map, product) => {
    map.set(product.vendorId, (map.get(product.vendorId) ?? 0) + 1);
    return map;
  }, new Map());

  return [...vendors].sort((left, right) => {
    const leftScore =
      (left.totalOrders ?? 0) * 5 +
      (left.rating ?? 0) * 20 +
      (productCountMap.get(left.id) ?? left.totalProducts ?? 0) * 4 +
      (left.verificationStatus === "verified" ? 10 : 0);
    const rightScore =
      (right.totalOrders ?? 0) * 5 +
      (right.rating ?? 0) * 20 +
      (productCountMap.get(right.id) ?? right.totalProducts ?? 0) * 4 +
      (right.verificationStatus === "verified" ? 10 : 0);

    if (rightScore !== leftScore) return rightScore - leftScore;
    return Date.parse(right.joinedAt) - Date.parse(left.joinedAt);
  });
}

const NEW_STORE_DAYS = 60;
const isNewStore = (vendor: VendorSummary) => Date.now() - Date.parse(vendor.joinedAt) < NEW_STORE_DAYS * 86_400_000;

/** The shop: deals, foodstuff and stores. "Your kitchens" is a space of its own, opened from a card here. */
export default function BuyerHomeScreen() {
  const homeCook = useFeatureStore((s) => s.homeCook);
  const suggests = useFeatureStore((s) => s.sellerSuggestions);
  const { giftCards, communityBuy, subscriptions, deals: showsDeals } = useFeatureStore();
  const cards = cardWidths(useWindowDimensions().width);
  const router = useRouter();
  const addItem = useCartStore((s) => s.addItem);
  const favorites = useFavoritesStore((s) => s.products);
  const loadFavorites = useFavoritesStore((s) => s.load);
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);
  const selectedCurrency = useCurrencyStore((s) => s.selectedCurrency);
  const ensureCurrency = useCurrencyStore((s) => s.ensureCurrency);
  const user = useAuthStore((s) => s.user);
  const isSignedIn = useAuthStore((s) => s.isAuthenticated) && !!user;
  useEffect(() => void loadFavorites(user?.id), [loadFavorites, user?.id]);
  const deliveryCountry = user && "country" in user ? user.country : undefined;

  const [products, setProducts] = useState<Product[]>([]);
  const [vendors, setVendors] = useState<VendorSummary[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignsError, setCampaignsError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [vendorDeals, setVendorDeals] = useState<PublicDeals>({ bundles: [], flashSales: [] });
  const [communityBuyEnabled, setCommunityBuyEnabled] = useState(false);

  const loadCommunityBuy = useCallback(async () => {
    try {
      const markets = await communityBuyService.listMarketConfigs();
      // The entry point ("Community Buy — Explore") must not depend on this
      // buyer already having a delivery country set — "Set your country" is
      // itself a normal, expected state on this exact screen (see the
      // delivery-country pill below), and B02 (Discover) already has its
      // own market/country filter for browsing once inside. Show the entry
      // whenever the feature is enabled ANYWHERE; the browse screen itself
      // handles per-country filtering.
      setCommunityBuyEnabled(markets.some((m) => m.communityBuyEnabled));
    } catch {
      // Market config is genuinely unavailable (not just "no campaigns") —
      // stay hidden rather than guess. Never expose an active-looking entry
      // when Community Buy isn't actually enabled anywhere.
      setCommunityBuyEnabled(false);
    }
  }, []);

  const loadCampaigns = useCallback(async () => {
    setCampaignsError("");
    try {
      const myCampaigns = user ? await campaignService.getMyCampaigns() : [];
      setCampaigns(myCampaigns);
    } catch (err) {
      setCampaignsError(err instanceof Error ? err.message : "Could not load campaigns.");
      setCampaigns([]);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prods, vendorList, publicDeals] = await Promise.all([
        productService.getAll({ limit: 24 }).catch(() => [] as Product[]),
        vendorService.getAllVendors({ search: "", status: "active" }).catch(() => [] as VendorSummary[]),
        marketingService.getPublicDeals().catch((): PublicDeals => ({ bundles: [], flashSales: [] })),
      ]);
      setProducts((prods ?? []).filter(Boolean));
      setVendors(rankVendors(vendorList ?? [], prods ?? []).slice(0, 6));
      setVendorDeals(publicDeals);
    } finally {
      setLoading(false);
    }
    void loadCampaigns();
    void loadCommunityBuy();
  }, [loadCampaigns, loadCommunityBuy]);

  // Skips redundant refetch when returning to Home within 30s of the last
  // load — see hooks/useFocusRefresh.ts.
  useFocusRefresh(loadData);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const activeProducts = useMemo(
    // "active"/"low_stock" are both the PUBLISHED status (see
    // normalizeProduct) — excluding low_stock here hid real, purchasable
    // listings from the home feed the moment their stock dropped to 5 or
    // below.
    () => products.filter((product) => product && (product.status === "active" || product.status === "low_stock")),
    [products],
  );

  const userCurrency =
    user && typeof user === "object" && "currency" in user && typeof user.currency === "string"
      ? user.currency
      : undefined;

  React.useEffect(() => {
    ensureCurrency(homeCurrency(user) ?? activeProducts[0]?.currency ?? userCurrency).catch(() => undefined);
  }, [activeProducts, ensureCurrency, user, userCurrency]);

  const categoryItems = useMemo(() => {
    const seen = new Set<string>();
    return activeProducts
      .filter((product) => product.images?.[0])
      .filter((product) => {
        const key = (product.category || product.name).trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 6);
  }, [activeProducts]);

  const bestSellers = useMemo(() => rankProducts(activeProducts, vendors).slice(0, 6), [activeProducts, vendors]);

  const hotDealCampaigns = useMemo(
    () => campaignService.getHotDeals(campaigns).slice(0, 6),
    [campaigns],
  );

  // Vendors' own flash sales and bundles, running now. Before 2026-12-08
  // Home fetched these and only kept a count it never showed, and the Deals
  // screen had no way in, so a published bundle was invisible to buyers.
  const vendorDealCards = useMemo<HomeDeal[]>(() => {
    const openDeals = () => router.push("/(buyer)/deals" as any);
    const minor = (amount: number, currency?: string) => formatMoney(amount / 100, currency);
    const off = (deal: { type: string; value: number; currency?: string }) => `${deal.type === "PERCENTAGE" ? `${deal.value}%` : minor(deal.value, deal.currency)} off`;
    const flash = vendorDeals.flashSales.slice(0, 4).map<HomeDeal>((sale) => ({
      id: `flash-${sale.id}`,
      badge: "Flash sale",
      icon: "flash-outline",
      image: sale.image,
      title: sale.productTitle ?? off(sale),
      ...(sale.salePriceMinor !== undefined && sale.regularPriceMinor !== undefined ? { price: minor(sale.salePriceMinor, sale.currency), was: minor(sale.regularPriceMinor, sale.currency) } : {}),
      body: sale.storeName,
      onPress: openDeals,
    }));
    const bundles = vendorDeals.bundles.slice(0, 4).map<HomeDeal>((bundle) => ({
      id: `bundle-${bundle.id}`,
      badge: "Bundle",
      icon: "cube-outline",
      image: bundle.items?.find((item) => item.image)?.image,
      title: bundle.name ?? off(bundle),
      ...(bundle.bundlePriceMinor !== undefined && bundle.regularPriceMinor !== undefined ? { price: minor(bundle.bundlePriceMinor, bundle.currency), was: minor(bundle.regularPriceMinor, bundle.currency) } : {}),
      body: bundle.storeName,
      onPress: openDeals,
    }));
    return [...flash, ...bundles];
  }, [vendorDeals, router]);
  const vendorDealsCount = vendorDeals.bundles.length + vendorDeals.flashSales.length;

  const hotDeals = useMemo<HomeDeal[]>(
    () => [...vendorDealCards, ...
      hotDealCampaigns.map<HomeDeal>((campaign) => ({
        id: `hot-deal-${campaign.id}`,
        badge: "Limited time",
        icon: "pricetag-outline",
        title: campaign.title,
        body: campaign.subtitle?.trim() ?? "",
        onPress: () => {
          router.push({ pathname: "/(buyer)/explore", params: { view: "products" } } as any);
        },
      }))],
    [vendorDealCards, hotDealCampaigns, router],
  );

  const openSearch = (value = "") => {
    const trimmed = value.trim();
    router.push({ pathname: "/(buyer)/explore", params: trimmed ? { search: trimmed } : {} } as any);
  };

  const handleAddToCart = (item: Product) => {
    addItem(item, 1).catch((err) => {
      Alert.alert("Cart not updated", err instanceof Error ? err.message : "Could not add this item to your cart.");
    });
  };

  const handleOpenVendor = (vendorId: string) => {
    router.push({ pathname: "/(buyer)/vendor-detail", params: { id: vendorId } } as any);
  };

  const avatarInitial = (user?.name?.trim() || user?.email || "?").charAt(0).toUpperCase();

  const signIn = () => router.push({ pathname: "/(auth)/login", params: { redirect: "/(buyer)" } } as any);
  const openProducts = () => router.push({ pathname: "/(buyer)/explore", params: { view: "products" } } as any);
  const openStores = (sort: string) => router.push({ pathname: "/(buyer)/explore", params: { view: "vendors", sort } } as any);
  const newest = [...vendors].sort((a, b) => Date.parse(b.joinedAt) - Date.parse(a.joinedAt)).slice(0, 2);
  const aboutStore = (vendor: VendorSummary) => vendor.description || [vendor.city, vendor.country].filter(Boolean).join(", ");

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={GREEN} colors={[GREEN]} />}>
        <SheetHeader
          title="Shop on Eki"
          right={
            <>
              {!isSignedIn ? (
                <TouchableOpacity onPress={signIn} activeOpacity={0.86} style={styles.signInButton} accessibilityRole="button" accessibilityLabel="Sign in">
                  <Text style={styles.signInText}>Sign in</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => router.push("/(buyer)/profile" as any)} activeOpacity={0.86} style={styles.avatarButton} accessibilityRole="button" accessibilityLabel="Your profile">
                  {user?.avatar ? <RemoteImage uri={user.avatar} style={styles.avatarImage} borderRadius={22} fallbackIcon="person" /> : <Text style={styles.avatarInitial}>{avatarInitial}</Text>}
                </TouchableOpacity>
              )}
            </>
          }
        >
          {isSignedIn ? (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={deliveryCountry ? `Delivery to ${deliveryCountry}. Change your addresses` : "Add your delivery address"} activeOpacity={0.8} hitSlop={8} onPress={() => router.push("/(buyer)/saved-addresses" as any)} style={styles.delivery}>
              <Ionicons name="location-outline" size={15} color="#FFFFFF" />
              <Text style={styles.deliveryText} numberOfLines={1}>{deliveryCountry ? `Delivery to ${deliveryCountry}` : "Add your delivery address"}</Text>
            </TouchableOpacity>
          ) : null}
        </SheetHeader>

        <TouchableOpacity onPress={() => openSearch()} activeOpacity={0.9} style={styles.search} accessibilityRole="button" accessibilityLabel="Search for food or a store">
          <Ionicons name="search-outline" size={20} color="#5F6B66" />
          <Text style={styles.searchText} numberOfLines={1}>Search for foodstuff or a store</Text>
        </TouchableOpacity>

        {homeCook ? (
          <TouchableOpacity activeOpacity={0.85} onPress={() => router.push("/(kitchens)/your-kitchens" as any)} accessibilityRole="button" accessibilityLabel="Your kitchens. Home cooked meals, parties and events from the cooks you follow" style={styles.kitchens}>
            <View style={styles.kitchensIcon}><Ionicons name="restaurant-outline" size={24} color={GREEN} /></View>
            <View style={styles.mintAbout}>
              <Text style={styles.kitchensTitle}>Your kitchens</Text>
              <Text style={styles.kitchensText}>Home cooked meals, parties and events from the cooks you follow.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        ) : null}

        {isSignedIn ? (
          <View style={styles.quickRow}>
            {([
              ["receipt-outline", "My orders", "/(buyer)/orders"] as const,
              ...(subscriptions ? [["repeat-outline", "Subscriptions", "/(buyer)/regular-deliveries"] as const] : []),
              ...(giftCards ? [["gift-outline", "Gift cards", "/(buyer)/gift-cards"] as const] : []),
              ["ribbon-outline", "Stamp cards", "/(buyer)/rewards"] as const,
            ]).map(([icon, label, path]) => (
              <TouchableOpacity key={label} accessibilityRole="button" accessibilityLabel={label} activeOpacity={0.85} onPress={() => router.push(path as any)} style={styles.quick}>
                <Ionicons name={icon} size={22} color={GREEN} />
                <Text style={styles.quickText} numberOfLines={2}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {/* Each block below shows only when it has something in it. */}
        {showsDeals && campaignsError && hotDeals.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>We couldn't load deals</Text>
            <TouchableOpacity onPress={() => void loadCampaigns()} activeOpacity={0.86} accessibilityRole="button" style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {showsDeals && hotDeals.length > 0 ? (
          <Block title="Hot Deals" action={vendorDealsCount > 0 ? "See all deals" : undefined} onAction={() => router.push("/(buyer)/deals" as any)}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cards.deal + 12} decelerationRate="fast" contentContainerStyle={styles.across}>
              {hotDeals.map((deal) => <DealCard key={deal.id} deal={deal} width={cards.deal} />)}
            </ScrollView>
          </Block>
        ) : null}

        {categoryItems.length > 0 ? (
          <Block title="Popular foodstuff" action="View all" onAction={openProducts}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.across}>
              {categoryItems.map((product) => (
                <TouchableOpacity key={product.id} accessibilityRole="button" accessibilityLabel={product.category || product.name} onPress={() => router.push({ pathname: "/(buyer)/explore", params: { category: product.category || product.name } } as any)} activeOpacity={0.86} style={styles.categoryItem}>
                  <RemoteImage uri={product.images?.[0]} style={styles.categoryImage} borderRadius={16} />
                  <Text style={styles.categoryLabel} numberOfLines={1}>{(product.category || product.name).split(" ")[0]}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Block>
        ) : null}

        {loading ? <ActivityIndicator color={GREEN} style={styles.loader} /> : null}

        {suggests && vendors.length > 0 ? (
          <Block title="Featured stores" action="View all" onAction={() => openStores("popular")}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cards.store + 12} decelerationRate="fast" contentContainerStyle={styles.across}>
              {vendors.map((vendor) => (
                <StoreCard key={vendor.id} name={vendor.storeName} about={aboutStore(vendor)} image={vendor.coverImage || vendor.avatar} rating={vendor.rating} reviews={vendor.totalReviews} isNew={isNewStore(vendor)} width={cards.store} onPress={() => handleOpenVendor(vendor.id)} />
              ))}
            </ScrollView>
          </Block>
        ) : null}

        {suggests && bestSellers.length > 0 ? (
          <Block title="Best Sellers" action="View all" onAction={openProducts}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.across}>
              {bestSellers.map((product) => {
                const store = vendors.find((vendor) => vendor.id === product.vendorId);
                return (
                  <ProductCard
                    key={product.id}
                    name={product.name}
                    price={formatDisplayMoney(product.price, product.currency, selectedCurrency)}
                    image={product.images?.[0]}
                    rating={store?.rating ?? 0}
                    reviews={store?.totalReviews}
                    saved={favorites.some((item) => item.id === product.id)}
                    width={cards.product}
                    onPress={() => router.push({ pathname: "/(buyer)/product-detail", params: { id: product.id } } as any)}
                    onSave={() => (isSignedIn ? void toggleFavorite(product, user?.id) : signIn())}
                    onAdd={() => handleAddToCart(product)}
                  />
                );
              })}
            </ScrollView>
          </Block>
        ) : null}

        {!loading && activeProducts.length === 0 && vendors.length === 0 && hotDeals.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="storefront-outline" size={34} color="#5F6B66" />
            <Text style={styles.emptyTitle}>No foodstuff available yet</Text>
            <Text style={styles.emptyText}>Fresh products will appear here as soon as sellers publish them.</Text>
          </View>
        ) : null}

        {communityBuy && communityBuyEnabled ? (
          <TouchableOpacity activeOpacity={0.85} onPress={() => router.push("/(buyer)/community-buy" as any)} accessibilityRole="button" accessibilityLabel="Explore Community Buy" style={styles.mintCard}>
            <View style={styles.mintAbout}>
              <Text style={styles.mintTitle}>Buy together. Save more.</Text>
              <Text style={styles.mintText}>Join a group order before it closes.</Text>
            </View>
            <View style={styles.mintButton}><Text style={styles.mintButtonText}>Explore</Text></View>
          </TouchableOpacity>
        ) : null}

        {suggests && newest.length > 0 ? (
          <Block title="Support new vendors" action="View all" onAction={() => openStores("newest")}>
            <View style={styles.rows}>
              <Text style={styles.mintText}>Discover new stores and help them get their first order.</Text>
              {newest.map((vendor) => (
                <TouchableOpacity key={vendor.id} onPress={() => handleOpenVendor(vendor.id)} activeOpacity={0.86} accessibilityRole="button" accessibilityLabel={vendor.storeName} style={styles.storeRow}>
                  <RemoteImage uri={vendor.coverImage || vendor.avatar} fallbackName={vendor.storeName} style={styles.storeRowImage} borderRadius={14} />
                  <View style={styles.mintAbout}>
                    <Text style={styles.mintTitle} numberOfLines={1}>{vendor.storeName}</Text>
                    <Text style={styles.mintText} numberOfLines={1}>{aboutStore(vendor) || "New on Eki"}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </Block>
        ) : null}

        <TouchableOpacity activeOpacity={0.85} onPress={() => router.push("/launcher" as any)} accessibilityRole="button" accessibilityLabel="Sell, supply or organise" style={styles.sell}>
          <Ionicons name="storefront-outline" size={20} color={GREEN} />
          <Text style={styles.sellText}>Sell, supply or organise</Text>
          <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Block({ title, action, onAction, children }: { title: string; action?: string; onAction: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Text style={styles.blockTitle} accessibilityRole="header">{title}</Text>
        {action ? (
          <TouchableOpacity onPress={onAction} activeOpacity={0.8} hitSlop={12} accessibilityRole="button" accessibilityLabel={action === "View all" ? `View all: ${title}` : action}>
            <Text style={styles.viewAll}>{action}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: GREEN },
  page: { flex: 1, backgroundColor: "#FFFFFF" },
  scrollContent: { paddingBottom: 120 },
  delivery: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 5, minHeight: 28, paddingHorizontal: 20 },
  deliveryText: { flexShrink: 1, color: "#FFFFFF", fontFamily: "Outfit-Regular", fontSize: 14 },
  signInButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18, borderRadius: 22, backgroundColor: "#FFFFFF" },
  signInText: { color: GREEN, fontFamily: "Manrope-Bold", fontSize: 14 },
  avatarButton: { width: 44, height: 44, borderRadius: 22, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.2)" },
  avatarImage: { width: 44, height: 44 },
  avatarInitial: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 15 },
  search: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 20, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: "#FFFFFF" },
  searchText: { flex: 1, color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 15 },
  kitchens: { flexDirection: "row", alignItems: "center", gap: 14, marginHorizontal: 20, marginTop: 20, padding: 16, borderRadius: 18, backgroundColor: GREEN },
  kitchensIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  kitchensTitle: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 18, lineHeight: 24 },
  kitchensText: { color: "#E7F4EE", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 19 },
  quickRow: { flexDirection: "row", gap: 8, paddingHorizontal: 20, marginTop: 20 },
  quick: { flex: 1, minHeight: 78, paddingHorizontal: 2, paddingVertical: 12, gap: 6, borderRadius: 16, alignItems: "center", backgroundColor: MINT },
  quickText: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 11, lineHeight: 15, textAlign: "center" },
  block: { marginTop: 28 },
  blockHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 20, marginBottom: 12 },
  blockTitle: { flexShrink: 1, color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 18, lineHeight: 24 },
  viewAll: { color: GREEN, fontFamily: "Manrope-Bold", fontSize: 14 },
  across: { paddingHorizontal: 20, gap: 12 },
  categoryItem: { width: 76, alignItems: "center", gap: 6 },
  categoryImage: { width: 76, height: 76, backgroundColor: MINT },
  categoryLabel: { color: "#1F2A26", fontFamily: "Outfit-Medium", fontSize: 13, lineHeight: 17, textAlign: "center" },
  loader: { marginVertical: 28 },
  mintCard: { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 20, marginTop: 28, padding: 16, borderRadius: 18, backgroundColor: MINT },
  mintAbout: { flex: 1, gap: 2 },
  mintTitle: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15, lineHeight: 21 },
  mintText: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 19 },
  mintButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 16, borderRadius: 20, backgroundColor: GREEN },
  mintButtonText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 14 },
  rows: { gap: 14, paddingHorizontal: 20 },
  storeRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  storeRowImage: { width: 72, height: 72, backgroundColor: MINT },
  sell: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 20, marginTop: 28, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: LINE },
  sellText: { flex: 1, color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 15 },
  emptyState: { marginHorizontal: 20, marginTop: 28, padding: 24, gap: 8, borderRadius: 18, alignItems: "center", backgroundColor: MINT },
  emptyTitle: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16, textAlign: "center" },
  emptyText: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20, textAlign: "center" },
  retry: { minHeight: 44, justifyContent: "center", paddingHorizontal: 22, borderRadius: 22, backgroundColor: GREEN },
  retryText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 14 },
});
