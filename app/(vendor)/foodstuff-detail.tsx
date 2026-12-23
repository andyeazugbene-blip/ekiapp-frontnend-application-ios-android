import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { formatCurrency } from "../../utils/formatters";
import { useInventoryStore } from "../../stores/inventoryStore";
import { Product, ProductStatus } from "../../types/product";
import { useAllowancePrompt } from "../../components/home-cook/AllowancePrompt";
import { productService } from "../../services/productService";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { goBackOrReplace } from "../../utils/navigation";

const STATUS_LABEL: Record<ProductStatus, string> = {
  active: "Active",
  low_stock: "Low stock",
  out_of_stock: "Out of stock",
  draft: "Draft",
  pending_activation: "Awaiting activation",
  paused: "Paused",
  rejected: "Unpublished",
};

const HEADER_COLLAPSE_DISTANCE = 120;

function FoodstuffDetailScreenInner({ id }: { id?: string }) {
  const router = useRouter();
  const { selectedProduct: storedProduct, setSelectedProduct } = useInventoryStore();
  // Only trust the stored product if it's the one this screen was opened for.
  const selectedProduct = storedProduct && (!id || storedProduct.id === id) ? storedProduct : null;
  const scrollY = useRef(new Animated.Value(0)).current;

  const [product, setProduct] = useState<Product | null>(selectedProduct);
  const [loading, setLoading] = useState(!selectedProduct);
  const [savingStock, setSavingStock] = useState(false);
  const [savingFlag, setSavingFlag] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const allowance = useAllowancePrompt();

  useEffect(() => {
    if (selectedProduct || !id) return;
    let cancelled = false;
    (async () => {
      try {
        const nextProduct = await productService.getMyProductById(id);
        if (cancelled) return;
        setProduct(nextProduct);
        setSelectedProduct(nextProduct);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load product.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, selectedProduct, setSelectedProduct]);

  // After an edit, show the saved version, including a new photo.
  useEffect(() => {
    if (selectedProduct && selectedProduct.id === product?.id && selectedProduct !== product) setProduct(selectedProduct);
  }, [selectedProduct, product]);

  // "Published" toggle is only meaningful between PUBLISHED and PAUSED —
  // those are the two states a vendor can switch between themselves. A
  // DRAFT/PENDING_ACTIVATION/REJECTED listing isn't force-published from
  // here (the switch is disabled for those — see isPublishedToggleEnabled
  // below); nothing here can silently skip completeness or verification.
  const togglePublished = async (value: boolean) => {
    if (!product) return;
    setSavingFlag(true);
    setError("");
    try {
      const updated = value ? await productService.resumeProduct(product.id) : await productService.pauseProduct(product.id);
      const merged = { ...product, ...updated };
      setProduct(merged);
      setSelectedProduct(merged);
    } catch (err) {
      if (value && allowance.caught(err)) {
        allowance.again.current = () => void togglePublished(true);
        // It is already saved and paused, so there is nothing more to do.
        allowance.keepDraft.current = () => undefined;
        return;
      }
      setError(err instanceof Error ? err.message : "Could not update.");
    } finally {
      setSavingFlag(false);
    }
  };

  // "Available for sale" / out_of_stock is purely a stock-count derivation
  // (see normalizeProduct) — there's no separate backend flag for it, so
  // this toggle must drive stock directly. It previously sent a `status`
  // field that toBackendProductInput() silently drops, making the switch
  // a no-op against the real backend. Turning it off sets stock to 0
  // (genuinely out of stock); turning it back on from 0 needs a real
  // quantity, which only the vendor knows — defaults to 1 and the stock
  // stepper below lets them correct it immediately.
  const toggleAvailable = async (value: boolean) => {
    if (!product) return;
    const nextStock = value ? (product.stock > 0 ? product.stock : 1) : 0;
    setSavingFlag(true);
    setError("");
    try {
      const updated = await productService.updateProduct(product.id, { stock: nextStock });
      const merged = { ...product, ...updated, stock: nextStock };
      setProduct(merged);
      setSelectedProduct(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update.");
    } finally {
      setSavingFlag(false);
    }
  };

  const updateStock = async (next: number) => {
    if (!product || next < 0) return;
    setSavingStock(true);
    try {
      const updated = await productService.updateProduct(product.id, { stock: next });
      const merged = { ...product, ...updated, stock: next };
      setProduct(merged);
      setSelectedProduct(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update stock.");
    } finally {
      setSavingStock(false);
    }
  };

  const handleDelete = () => {
    if (!product) return;
    // deleteProduct() calls the backend's pause endpoint, not an actual
    // delete — the listing is unpublished, not removed. Copy says what
    // actually happens; see productService.deleteProduct()'s own comment.
    Alert.alert("Unpublish this product?", `"${product.name}" will be removed from your store listings. It is not permanently deleted — contact support to fully remove a listing's data.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unpublish",
        style: "destructive",
        onPress: async () => {
          setDeleting(true);
          try {
            await productService.deleteProduct(product.id);
            setSelectedProduct(null);
            router.replace("/(vendor)/foodstuff" as any);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete product.");
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  };

  const animatedHeaderStyle = useMemo(
    () => ({
      paddingBottom: scrollY.interpolate({
        inputRange: [0, HEADER_COLLAPSE_DISTANCE],
        outputRange: [30, 16],
        extrapolate: "clamp",
      }),
      borderBottomLeftRadius: scrollY.interpolate({
        inputRange: [0, HEADER_COLLAPSE_DISTANCE],
        outputRange: [35, 22],
        extrapolate: "clamp",
      }),
      borderBottomRightRadius: scrollY.interpolate({
        inputRange: [0, HEADER_COLLAPSE_DISTANCE],
        outputRange: [35, 22],
        extrapolate: "clamp",
      }),
    }),
    [scrollY],
  );

  const subtitleOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [0, 60, HEADER_COLLAPSE_DISTANCE],
        outputRange: [1, 0.55, 0],
        extrapolate: "clamp",
      }),
    [scrollY],
  );

  const headerMetaOpacity = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [0, 40, HEADER_COLLAPSE_DISTANCE],
        outputRange: [1, 0.75, 0.2],
        extrapolate: "clamp",
      }),
    [scrollY],
  );

  const editTranslateY = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [0, HEADER_COLLAPSE_DISTANCE],
        outputRange: [0, -8],
        extrapolate: "clamp",
      }),
    [scrollY],
  );

  if (loading || !product) {
    return (
      <View style={styles.page}>
        <SafeAreaView edges={["top"]} style={styles.headerSafeArea}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => goBackOrReplace(router, "/(vendor)/foodstuff" as any)} style={styles.backButton}>
              <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Foodstuff detail</Text>
            <Text style={styles.headerSubtitle}>{loading ? "Loading..." : "No product selected."}</Text>
          </View>
        </SafeAreaView>
        <View style={styles.placeholder}>{loading ? <ActivityIndicator color="#076B51" /> : null}</View>
      </View>
    );
  }

  const isPublished = product.status === "active" || product.status === "low_stock" || product.status === "out_of_stock";
  const isAvailable = product.status !== "out_of_stock";
  const isPublishedToggleEnabled = isPublished || product.status === "paused";

  return (
    <View style={styles.page}>
      <SafeAreaView edges={["top"]} style={styles.headerSafeArea}>
        <Animated.View style={[styles.header, animatedHeaderStyle]}>
          <TouchableOpacity onPress={() => goBackOrReplace(router, "/(vendor)/foodstuff" as any)} style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={2}>
            {product.name}
          </Text>
          <Animated.Text style={[styles.headerSubtitle, { opacity: subtitleOpacity }]} numberOfLines={1}>
            {product.category}
          </Animated.Text>
          <Animated.View style={[styles.headerMeta, { opacity: headerMetaOpacity }]}>
            <Text style={styles.headerPrice}>{formatCurrency(product.price)}</Text>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>{STATUS_LABEL[product.status]}</Text>
            </View>
          </Animated.View>
          <Animated.View style={{ transform: [{ translateY: editTranslateY }], opacity: headerMetaOpacity }}>
            <TouchableOpacity
              onPress={() => router.push((product.isKit ? `/(kitchen)/kitchen-kit?id=${encodeURIComponent(product.id)}` : { pathname: "/(vendor)/foodstuff-edit", params: { id: product.id } }) as any)}
              style={styles.editButton}
            >
              <Text style={styles.editButtonText}>Edit</Text>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      </SafeAreaView>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })}
        scrollEventThrottle={16}
      >
        <View style={styles.photoCard}>
          <RemoteImage uri={product.images?.[0]} size="full" style={styles.photo} />
        </View>

        {product.productCode ? (
          <View style={styles.productCodeRow}>
            <Ionicons name="barcode-outline" size={16} color="#076B51" />
            <Text style={styles.productCodeText}>{product.productCode}</Text>
          </View>
        ) : null}

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Stock</Text>
            <Text style={styles.statValue}>{product.stock}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Price</Text>
            <Text style={styles.statValue}>{formatCurrency(product.price)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Listing settings</Text>
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Published</Text>
            <Switch
              value={isPublished}
              onValueChange={togglePublished}
              trackColor={{ false: "#D7E4DC", true: "#076B51" }}
              thumbColor="#FFFFFF"
              disabled={savingFlag || !isPublishedToggleEnabled}
            />
          </View>
          {product.status === "pending_activation" ? (
            <Text style={styles.toggleHint}>Awaiting activation — Not yet visible to buyers.</Text>
          ) : null}
          {product.status === "rejected" ? (
            <Text style={styles.toggleHintWarn}>Unpublished by Eki — contact support to resolve before this can go live again.</Text>
          ) : null}
          <View style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>Available for sale</Text>
            <Switch
              value={isAvailable}
              onValueChange={toggleAvailable}
              trackColor={{ false: "#D7E4DC", true: "#076B51" }}
              thumbColor="#FFFFFF"
              disabled={savingFlag}
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Inventory</Text>
          <View style={styles.stockRow}>
            <View style={styles.stockInfo}>
              <Text style={styles.toggleLabel}>Stock quantity</Text>
              <Text style={styles.bodyText}>Adjust stock as orders come in.</Text>
            </View>
            <View style={styles.stepperRow}>
              <TouchableOpacity
                onPress={() => updateStock(product.stock - 1)}
                style={styles.stepperButton}
                disabled={savingStock || product.stock <= 0}
              >
                <Ionicons name="remove" size={16} color="#282828" />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{product.stock}</Text>
              <TouchableOpacity
                onPress={() => updateStock(product.stock + 1)}
                style={[styles.stepperButton, styles.stepperButtonActive]}
                disabled={savingStock}
              >
                <Ionicons name="add" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Product info</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Category</Text>
            <Text style={styles.infoValue}>{product.category}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Weight</Text>
            <Text style={styles.infoValue}>{product.weight ? `${product.weight}${product.unit ?? "g"}` : "Not set"}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Description</Text>
            <Text style={styles.bodyText}>{product.description || "No description added."}</Text>
          </View>
        </View>

        {allowance.prompt}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity onPress={handleDelete} style={[styles.deleteButton, deleting && styles.disabled]} disabled={deleting}>
          <Text style={styles.deleteButtonText}>{deleting ? "Unpublishing..." : "Unpublish this product"}</Text>
        </TouchableOpacity>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F4F4F4" },
  headerSafeArea: { backgroundColor: "#076B51" },
  header: {
    backgroundColor: "#076B51",
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  headerTitle: { fontSize: 30, fontFamily: "Manrope-Bold", lineHeight: 34, color: "#FFFFFF" },
  headerSubtitle: { fontSize: 16, fontFamily: "Outfit-Light", color: "#FFFFFF", marginTop: 6 },
  headerMeta: { flexDirection: "row", alignItems: "center", marginTop: 12, gap: 10 },
  headerPrice: { fontSize: 16, fontFamily: "Outfit-Light", color: "#FFFFFF" },
  statusBadge: { backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  statusBadgeText: { fontSize: 12, fontFamily: "Outfit-Medium", color: "#FFFFFF" },
  editButton: {
    alignSelf: "flex-start",
    marginTop: 12,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  editButtonText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  scrollContent: { padding: 20, paddingBottom: 40 },
  placeholder: { paddingVertical: 40, alignItems: "center" },
  photoCard: { backgroundColor: "#FFFFFF", borderRadius: 30, padding: 14, marginBottom: 20, marginTop: 2 },
  photo: { width: "100%", height: 220, borderRadius: 20 },
  productCodeRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#E8F4ED", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12, alignSelf: "flex-start" },
  productCodeText: { fontSize: 13, fontFamily: "Manrope-Bold", color: "#076B51", letterSpacing: 0.5 },
  statsRow: { flexDirection: "row", gap: 12, marginBottom: 20 },
  statCard: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 30, padding: 20 },
  statLabel: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#858585" },
  statValue: { fontSize: 24, fontFamily: "Manrope-Bold", color: "#282828", marginTop: 8 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 30, padding: 20, marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#282828", marginBottom: 16 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  toggleLabel: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#282828" },
  toggleHint: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#B07C00", marginTop: -4, marginBottom: 12, lineHeight: 17 },
  toggleHintWarn: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#C0392B", marginTop: -4, marginBottom: 12, lineHeight: 17 },
  bodyText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#858585", marginTop: 4, lineHeight: 20 },
  stockRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  stockInfo: { flex: 1 },
  stepperRow: { flexDirection: "row", alignItems: "center" },
  stepperButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#F4F4F4", alignItems: "center", justifyContent: "center" },
  stepperButtonActive: { backgroundColor: "#076B51" },
  stepperValue: { width: 44, textAlign: "center", fontSize: 22, fontFamily: "Manrope-Bold", color: "#282828" },
  infoRow: { marginBottom: 12 },
  infoLabel: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#858585" },
  infoValue: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#282828", marginTop: 4 },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#FB6363", marginBottom: 12, textAlign: "center" },
  deleteButton: { height: 56, borderRadius: 14, borderWidth: 1, borderColor: "#FB6363", backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
  deleteButtonText: { fontSize: 16, fontFamily: "Manrope-SemiBold", color: "#FB6363" },
  disabled: { opacity: 0.6 },
});

/**
 * Vendor screens sit in a tab navigator, which keeps them mounted between
 * visits. Keying on the product id gives each listing a fresh screen, so
 * opening a second listing can't show, or save over, the first one.
 */
export default function FoodstuffDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <FoodstuffDetailScreenInner key={id ?? "none"} id={id} />;
}
