import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, BackHandler, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { goBackOrReplace } from "../../utils/navigation";
import { HOLD_OUTCOME_STATUSES, OrganiserHoldOutcome } from "../../components/buyer/OrganiserHoldOutcome";
import { formatDisplayMoney } from "../../utils/currency";
import { getDraftProgress, type DraftStepKey } from "../../utils/campaignDraftProgress";
import { useCurrencyStore } from "../../stores/currencyStore";
import { presentSetupIntent } from "../../services/stripePayment";
import { countryCodeForName, countryDisplayName } from "../../utils/countries";
import { getPublicCommunityBuyUrl } from "../../utils/shareLinks";
import { isDemoPaymentMethod, paymentMethodLabel, regularDeliveriesService, type BuyerPaymentMethod } from "../../services/regularDeliveriesService";
import { ApiRequestError } from "../../services/api/client";
import {
  ErrorState,
  FloatingCard,
  LoadingBlock,
  PremiumHeader,
  PrimaryButton,
  RangeProgressBar,
  StatusPill,
  premiumStyles,
  InterScope,
} from "../../components/shared/PremiumBlocks";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { CountrySelectField } from "../../components/shared/CountrySelectField";
import { getLaunchSettings } from "../../services/launchSettingsService";
import {
  communityBuyService,
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUS_TONE,
  type Campaign,
  type CampaignFulfilment,
  type CampaignParticipant,
  type CampaignUpdate,
  type MarketConfig,
  type OrganiserPayout,
  type RefundProgress,
  type SupplierInvitation,
  type SupplierProposal,
  type VerifiedSupplier,
  SUPPLIER_PROPOSAL_STATUS_LABELS,
  SUPPLIER_PROPOSAL_STATUS_TONE,
} from "../../services/communityBuyService";

type OrganiserDashboardTab = "overview" | "buyers" | "supplier" | "updates" | "payments";
const DASHBOARD_TABS: { key: OrganiserDashboardTab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "buyers", label: "Buyers" },
  { key: "supplier", label: "Supplier" },
  { key: "updates", label: "Updates" },
  { key: "payments", label: "Payments" },
];

// Mirrors the backend's postCampaignUpdate() gate (community-campaigns.service.ts) —
// an update only makes sense once a campaign has actually gone live.
const UPDATE_POSTABLE_STATUSES = ["LIVE", "PAUSED", "CLOSING", "RESCUE_WINDOW", "SUCCEEDED", "FAILED", "REFUNDING", "FULFILLING", "COMPLETED", "FINANCIALLY_CLOSED"];

const ORGANISER_PAYOUT_STATUS_LABEL: Record<string, string> = {
  NOT_RELEASED: "Not yet released",
  PROCESSING: "Processing",
  PAID: "Paid",
  ON_HOLD: "On hold",
  FAILED: "Failed",
};

const FULFILMENT_STEP_LABEL: Record<CampaignFulfilment["status"], string> = {
  AWAITING_INVENTORY_CONFIRMATION: "Waiting for the supplier to confirm inventory",
  INVENTORY_CONFIRMED: "Supplier is preparing a fulfilment plan",
  PACKING: "Supplier is packing your order",
  READY_FOR_DISPATCH_OR_COLLECTION: "Ready for dispatch/collection",
  DISPATCHED: "Dispatched by the supplier",
  COLLECTED: "Ready for collection from the supplier",
  COMPLETED: "Completed",
};

// Community Buy Workstream 2 — mirrors the exact `missing` codes
// submit() (backend, community-campaigns.service.ts) can return.
const MISSING_FIELD_LABELS: Record<string, string> = {
  organiser_profile: "Organiser details",
  organiser_restricted: "Organiser account is restricted",
  country: "Market",
  currency: "Currency",
  deadline: "Deadline",
  minimumShares: "Minimum shares",
  goalShares: "Campaign goal",
  maximumShares: "Maximum capacity",
  pricePerShareMinor: "Price per share",
  unit: "Unit",
  quantityPerOrder: "Quantity per order",
  supplierId: "Supplier",
  supplier_eligibility: "Supplier is not currently eligible",
  market_not_enabled: "Community Buy is not enabled in this market",
  deliveryFeeAmountMinor: "Delivery fee",
};

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function CommunityBuyOrganiserCampaignScreenInner() {
  const router = useRouter();
  const { id: paramId } = useLocalSearchParams<{ id?: string }>();
  // Set right after creating a draft, instead of router.replace()-ing this
  // screen onto its own route with an id param — found 19 Oct 2026, via a
  // production Sentry stack trace, that expo-router's lazy route loader
  // (getQualifiedRouteComponent -> fromImport, useScreens.js) can crash
  // with an uncaught "Cannot read property 'ErrorBoundary' of undefined"
  // when a route replace()s itself (confirmed on app/(auth)/welcome.tsx's
  // identical pattern). This local override feeds the same `id` the rest
  // of the screen already keys off of, so switching from create to edit
  // mode re-triggers load() exactly as the old navigation did — without
  // ever re-entering this route through the router.
  const [createdId, setCreatedId] = useState<string | null>(null);
  const id = createdId ?? paramId;
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [campaign, setCampaign] = useState<Campaign | null>(null);

  const [country, setCountry] = useState("");
  const [currency, setCurrency] = useState("GBP");
  // Workstream 3 — SupplierAccount-driven picker; supplierAccountId is the
  // id an organiser actually picks/reassigns with now (legacy supplierId is
  // still read/displayed from an existing campaign, never chosen fresh).
  const [suppliers, setSuppliers] = useState<VerifiedSupplier[]>([]);
  const [supplierAccountId, setSupplierAccountId] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<SupplierInvitation[]>([]);
  // Phase 5 (organiser<->supplier negotiation)
  const [supplierProposals, setSupplierProposals] = useState<SupplierProposal[]>([]);
  const [proposalDecisionBusy, setProposalDecisionBusy] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState("");
  // Client-corrected flow: fulfilment is an explicit organiser choice, made
  // once at creation. null before the organiser has picked either option.
  const [fulfilmentOwner, setFulfilmentOwner] = useState<"SELF" | "SUPPLIER" | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [minimumShares, setMinimumShares] = useState("");
  const [goalShares, setGoalShares] = useState("");
  const [maximumShares, setMaximumShares] = useState("");
  // Phase 2 (organiser controls) — optional per-buyer slot limits.
  const [perBuyerMinShares, setPerBuyerMinShares] = useState("");
  const [perBuyerMaxShares, setPerBuyerMaxShares] = useState("");
  const [pricePerShare, setPricePerShare] = useState("");
  const [deadline, setDeadline] = useState("");
  // Phase 2 (organiser controls) — optional scheduled opening.
  const [scheduledOpenAt, setScheduledOpenAt] = useState("");
  // Phase 3 (address + privacy foundation) — organiser receiving configuration.
  const [collectionAddressLine1, setCollectionAddressLine1] = useState("");
  const [collectionAddressLine2, setCollectionAddressLine2] = useState("");
  const [collectionCity, setCollectionCity] = useState("");
  const [collectionPostcode, setCollectionPostcode] = useState("");
  const [deliveryCoverageAreasText, setDeliveryCoverageAreasText] = useState("");
  // Phase 6 (delivery + collection/tracking) — real, organiser-set delivery charge.
  const [deliveryFeeAmount, setDeliveryFeeAmount] = useState("");
  // Community Buy Workstream 2 — Product step (spec §7 step 1). One image
  // URL per line — no media-upload pipeline exists yet, so this stores
  // real URLs the organiser provides rather than fabricating an uploader.
  const [imagesText, setImagesText] = useState("");
  const [unit, setUnit] = useState("");
  const [quantityPerOrder, setQuantityPerOrder] = useState("");
  const [qualityNotes, setQualityNotes] = useState("");
  // Delivery step (spec §7 step 5) — organiser intent only.
  const [deliveryPreference, setDeliveryPreference] = useState<"COLLECTION" | "DELIVERY">("COLLECTION");
  // Figma S35 "Delivery Arrangement" — only meaningful when this campaign
  // has a supplier at all; a SELF-fulfilled campaign is always ORGANISER.
  const [deliveryResponsibility, setDeliveryResponsibility] = useState<"ORGANISER" | "SUPPLIER" | "SHARED">("ORGANISER");
  // A fresh organiser (no profile yet) must be able to pick a market for
  // their very first draft — createCampaign() only needs title+country.
  const [marketOptions, setMarketOptions] = useState<MarketConfig[]>([]);
  const [hideMarketChoice, setHideMarketChoice] = useState(false);
  const [submitMissing, setSubmitMissing] = useState<string[] | null>(null);

  const [saving, setSaving] = useState(false);
  // Draft resume/continue support — see the "Draft resume" block below handleSave.
  const pendingBaseline = useRef(false);
  const savingRef = useRef(false);
  const baselineRef = useRef<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const sectionRefs = useRef<Partial<Record<DraftStepKey, View | null>>>({});
  const resumeScrolledFor = useRef<string | null>(null);
  const [deletingDraft, setDeletingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  // Phase 2 (organiser controls) — pause/resume + general change request.
  const [pauseResumeBusy, setPauseResumeBusy] = useState(false);
  const [showChangeRequestForm, setShowChangeRequestForm] = useState(false);
  const [changeRequestText, setChangeRequestText] = useState("");
  const [changeRequestBusy, setChangeRequestBusy] = useState(false);
  // Phase 4 (cancellation under review) — organiser-initiated cancellation.
  const [showCancellationForm, setShowCancellationForm] = useState(false);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationBusy, setCancellationBusy] = useState(false);
  const [decisionBusy, setDecisionBusy] = useState<"top-up" | "extension" | "end" | null>(null);
  const [topUpQuantity, setTopUpQuantity] = useState("1");
  const [paymentMethods, setPaymentMethods] = useState<BuyerPaymentMethod[]>([]);
  const [paymentMethodId, setPaymentMethodId] = useState<string | null>(null);
  const [demoAccount, setDemoAccount] = useState(false);
  const [addingCard, setAddingCard] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [showExtensionForm, setShowExtensionForm] = useState(false);
  const [extensionDeadline, setExtensionDeadline] = useState("");
  const [extensionReason, setExtensionReason] = useState("");
  const [supplierReconfirmed, setSupplierReconfirmed] = useState(false);
  const [priceUnchangedConfirmed, setPriceUnchangedConfirmed] = useState(false);
  const [participants, setParticipants] = useState<CampaignParticipant[]>([]);
  const [participantSearch, setParticipantSearch] = useState("");
  const [refundProgress, setRefundProgress] = useState<RefundProgress | null>(null);
  const [fulfilment, setFulfilment] = useState<CampaignFulfilment | null>(null);
  const [confirmingCompletion, setConfirmingCompletion] = useState(false);
  // Phase 6 (delivery + collection/tracking) — self-fulfilled campaigns have
  // no CampaignFulfilment row/state machine, but a COLLECTION campaign's
  // buyers still get real collection codes only the organiser can verify.
  const [organiserCollectionCode, setOrganiserCollectionCode] = useState("");
  const [verifyingOrganiserCode, setVerifyingOrganiserCode] = useState(false);
  const [updates, setUpdates] = useState<CampaignUpdate[]>([]);
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [updateTitleInput, setUpdateTitleInput] = useState("");
  const [updateMessageInput, setUpdateMessageInput] = useState("");
  const [postingUpdate, setPostingUpdate] = useState(false);
  const [marketConfig, setMarketConfig] = useState<MarketConfig | null>(null);
  const [activeTab, setActiveTab] = useState<OrganiserDashboardTab>("overview");
  const [organiserPayout, setOrganiserPayout] = useState<OrganiserPayout | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const { selectedCurrency } = useCurrencyStore();

  // Shared by the initial load and the country-picker's onPress — resolves
  // currency/fee config/verified-supplier list for whichever market the
  // organiser picks for a brand-new draft.
  const applyCountrySelection = useCallback(async (selected: string, markets: MarketConfig[]) => {
    setCountry(selected);
    const market = markets.find((m) => (countryCodeForName(m.countryCode) ?? m.countryCode) === (countryCodeForName(selected) ?? selected));
    setCurrency(market?.currency ?? "GBP");
    setMarketConfig(market ?? null);
    setSuppliers(await communityBuyService.listVerifiedSuppliers(selected).catch(() => []));
  }, []);

  // `silent` is a background refresh on returning to this screen (e.g. after
  // switching tabs): it refreshes the campaign and its secondary data but
  // NEVER re-populates the form fields or swaps the form for a spinner/error
  // screen — otherwise coming back would silently wipe whatever the
  // organiser had typed but not yet saved. The first load (and any explicit
  // retry) is non-silent and populates the form from what's persisted.
  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
      // A fresh open of a draft — allow the "jump to where you left off"
      // scroll to fire again for it.
      resumeScrolledFor.current = null;
    }
    try {
      if (id) {
        const existing = await communityBuyService.getCampaign(id);
        setCampaign(existing);
        if (!silent) {
        // Community Buy Workstream 2: these are nullable on a real,
        // still-in-progress draft — "" is the honest "not chosen yet"
        // state for a text field, not a fabricated value.
        setCountry(existing.country ?? "");
        setCurrency(existing.currency ?? "");
        setSupplierAccountId(existing.supplierAccountId ?? null);
        setFulfilmentOwner(existing.fulfilmentOwner);
        if (existing.country) {
          communityBuyService.getMarketConfig(existing.country).then(setMarketConfig).catch(() => undefined);
        }
        setTitle(existing.title);
        setDescription(existing.description ?? "");
        setMinimumShares(String(existing.minimumShares ?? ""));
        setGoalShares(String(existing.goalShares ?? ""));
        setMaximumShares(String(existing.maximumShares ?? ""));
        setPerBuyerMinShares(existing.perBuyerMinShares != null ? String(existing.perBuyerMinShares) : "");
        setPerBuyerMaxShares(existing.perBuyerMaxShares != null ? String(existing.perBuyerMaxShares) : "");
        setPricePerShare(existing.pricePerShareMinor ? String(existing.pricePerShareMinor / 100) : "");
        setDeadline(existing.deadline ? existing.deadline.slice(0, 10) : "");
        setScheduledOpenAt(existing.scheduledOpenAt ? existing.scheduledOpenAt.slice(0, 10) : "");
        setCollectionAddressLine1(existing.collectionAddressLine1 ?? "");
        setCollectionAddressLine2(existing.collectionAddressLine2 ?? "");
        setCollectionCity(existing.collectionCity ?? "");
        setCollectionPostcode(existing.collectionPostcode ?? "");
        setDeliveryCoverageAreasText((existing.deliveryCoverageAreas ?? []).join(", "));
        setDeliveryFeeAmount(existing.deliveryFeeAmountMinor != null ? String(existing.deliveryFeeAmountMinor / 100) : "");
        setImagesText((existing.images ?? []).join("\n"));
        setUnit(existing.unit ?? "");
        setQuantityPerOrder(existing.quantityPerOrder != null ? String(existing.quantityPerOrder) : "");
        setQualityNotes(existing.qualityNotes ?? "");
        setDeliveryPreference(existing.deliveryPreference ?? "COLLECTION");
        setDeliveryResponsibility(existing.deliveryResponsibility ?? "ORGANISER");
        pendingBaseline.current = true;
        // A reopened draft must be able to continue at the Fulfilment step
        // too — the picker below is shown for drafts, so it needs the
        // market's approved-supplier list, same as when creating.
        if (["DRAFT", "CHANGES_REQUIRED"].includes(existing.status) && existing.country) {
          setSuppliers(await communityBuyService.listVerifiedSuppliers(existing.country).catch(() => []));
        }
        }
        setParticipants(await communityBuyService.listCampaignParticipants(id).catch(() => []));
        if (existing.status === "RESCUE_WINDOW") {
          const { items: methods, demoAccount: isDemo } = await regularDeliveriesService.getPaymentSetup().catch(() => ({ items: [] as BuyerPaymentMethod[], demoAccount: false }));
          setDemoAccount(isDemo);
          setPaymentMethods(methods);
          setPaymentMethodId((prev) => prev ?? methods.find((m) => m.isDefault)?.id ?? methods[0]?.id ?? null);
        }
        if (["FAILED", "CANCELLED", "REFUNDING"].includes(existing.status)) {
          setRefundProgress(await communityBuyService.getRefundProgress(id).catch(() => null));
        }
        if (["FULFILLING", "SUCCEEDED", "COMPLETED"].includes(existing.status)) {
          setFulfilment(await communityBuyService.getOrganiserFulfilment(id).catch(() => null));
        }
        if (UPDATE_POSTABLE_STATUSES.includes(existing.status)) {
          setUpdates(await communityBuyService.getCampaignUpdates(id).catch(() => []));
        }
        // Diaspora escrow reconciliation — organiser's own payout record.
        // 404s until the campaign has actually succeeded and a payout row
        // exists; that's a real "nothing yet" state, not an error.
        setOrganiserPayout(await communityBuyService.getMyOrganiserPayout(id).catch(() => null));
        // Necessary companion to supplier decline — without a way to pick a
        // different supplier, a decline would be a dead end for the organiser.
        if (existing.supplierDeclinedAt && existing.country) {
          setSuppliers(await communityBuyService.listVerifiedSuppliers(existing.country).catch(() => []));
        }
        // Workstream 3 — invite-by-email (mandate item 7), alongside picking
        // from the approved-supplier list.
        if (existing.fulfilmentOwner === "SUPPLIER") {
          setInvitations(await communityBuyService.listSupplierInvitations(id).catch(() => []));
          setSupplierProposals(await communityBuyService.listCampaignSupplierProposals(id).catch(() => []));
        }
      } else {
        // Community Buy Workstream 2: organising is available to every
        // authenticated user (canOrganise) — no verified-organiser block
        // here anymore. getMyOrganiserProfile() returning null (no
        // application yet) or isVerified:false are both fine; create()
        // auto-creates the profile on first draft, and verification is
        // only required later, at submit().
        const profile = await communityBuyService.getMyOrganiserProfile();
        const markets = await communityBuyService.listMarketConfigs().catch(() => [] as MarketConfig[]);
        const availableMarkets = markets.filter((m) => m.communityBuyEnabled);
        setMarketOptions(availableMarkets);
        const launch = await getLaunchSettings();
        setHideMarketChoice(launch.ukLaunchMode);
        const defaultCountry = launch.ukLaunchMode ? launch.launchMarket : profile?.country ?? "";
        // Only default the market on the first load — a silent refresh must
        // never overwrite a market the organiser has since picked.
        if (defaultCountry && !silent) {
          await applyCountrySelection(defaultCountry, availableMarkets);
        }
        if (!silent) pendingBaseline.current = true;
      }
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "Could not load this campaign.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  // Returning to this screen only skips re-populating the form when the
  // organiser has unsaved edits sitting in it (e.g. they switched tabs and
  // came back) — that's the one case where a reload would destroy real work.
  // Every other focus is a fresh open (a different draft, a draft reopened
  // after leaving it, or the replace() right after creating one), and
  // populates the form from what's persisted on the server.
  const loadedKey = useRef<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      const key = id ?? "__new__";
      const preserveUnsavedEdits = loadedKey.current === key && isDirtyNowRef.current();
      loadedKey.current = key;
      void load(preserveUnsavedEdits);
    }, [load, id]),
  );

  // Community Buy Workstream 2: create()/update() only require title (+
  // country at create) now — every other field is optional and saved
  // incrementally, exactly matching what's actually filled in. The
  // backend is the authoritative validator (it still checks pairs like
  // "goal >= minimum" when both are provided); this function no longer
  // duplicates that as a client-side blocking gate, since a genuinely
  // partial draft must be saveable without the whole form being valid
  // yet — submit() is where completeness is actually required.
  // ─── Draft resume ────────────────────────────────────────────────────
  // Everything the organiser can type into the draft form, as one comparable
  // string — the baseline is captured once the form has been populated from
  // the server (or last saved), so "dirty" means "differs from what's
  // persisted", never "user touched a field".
  const formSnapshot = JSON.stringify([
    country, title, description, minimumShares, goalShares, maximumShares, perBuyerMinShares, perBuyerMaxShares,
    pricePerShare, deadline, scheduledOpenAt, collectionAddressLine1, collectionAddressLine2, collectionCity,
    collectionPostcode, deliveryCoverageAreasText, deliveryFeeAmount, imagesText, unit, quantityPerOrder,
    qualityNotes, deliveryPreference, deliveryResponsibility, fulfilmentOwner, supplierAccountId,
  ]);
  useEffect(() => {
    if (pendingBaseline.current && !loading) {
      baselineRef.current = formSnapshot;
      pendingBaseline.current = false;
    }
  }, [loading, formSnapshot]);
  // Only an editable draft (or a brand-new one) can hold unsaved work worth
  // protecting; live/locked campaigns are handled by their own controls.
  const draftEditable = campaign ? ["DRAFT", "CHANGES_REQUIRED"].includes(campaign.status) : true;
  // Evaluated at the moment it's needed, NOT during render: the baseline lives
  // in a ref that the effect above updates *after* the render that loaded the
  // draft, so a value derived in render would stay stale ("dirty") until some
  // unrelated re-render happened — which showed up as a spurious "Save your
  // draft?" prompt right after creating one.
  const isDirtyNow = () => draftEditable && baselineRef.current !== null && baselineRef.current !== formSnapshot;
  const isDirtyNowRef = useRef(isDirtyNow);
  isDirtyNowRef.current = isDirtyNow;

  const leaveScreen = () => goBackOrReplace(router, "/(buyer)/community-buy-organiser" as any);

  const handleBack = () => {
    if (!isDirtyNow() || savingRef.current) return leaveScreen();
    Alert.alert("Save your draft?", "You have changes that haven't been saved yet.", [
      { text: "Keep editing", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          // The typed-but-unsaved values are being thrown away on purpose —
          // make the next open of this screen re-populate from the server.
          loadedKey.current = null;
          leaveScreen();
        },
      },
      { text: "Save draft", onPress: () => void handleSave({ leaveAfter: true }) },
    ]);
  };

  // Android's hardware back button bypasses the header button, so route it
  // through the same unsaved-changes prompt while there's unsaved work.
  // (iOS has no equivalent gesture on this Tabs-hosted screen — the header
  // back button is its only way out.)
  const handleBackRef = useRef(handleBack);
  handleBackRef.current = handleBack;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!isDirtyNowRef.current() || savingRef.current) return false;
        handleBackRef.current();
        return true;
      });
      return () => subscription.remove();
    }, []),
  );

  // "Continue where you left off": jump to the first section that still
  // needs something. Measured against the ScrollView's own content so it is
  // correct however deeply the section is nested; runs once per opened draft.
  const scrollToStep = useCallback((key: DraftStepKey) => {
    const node = sectionRefs.current[key];
    // Native: the Fabric host ref from getNativeScrollRef() (same pattern as
    // login.tsx). Web: react-native-web also exposes getNativeScrollRef, but
    // it doesn't return the DOM scroller measureLayout needs — use
    // getScrollableNode() there.
    const scroller = scrollRef.current as any;
    const scrollNode = Platform.OS === "web" ? scroller?.getScrollableNode?.() : scroller?.getNativeScrollRef?.();
    if (!node || !scrollNode) return;
    node.measureLayout(
      scrollNode as any,
      (_x: number, y: number) => scrollRef.current?.scrollTo({ y: Math.max(y - 16, 0), animated: true }),
      () => {},
    );
  }, []);
  const draftProgress = campaign && ["DRAFT", "CHANGES_REQUIRED"].includes(campaign.status) ? getDraftProgress(campaign) : null;
  const resumeStepKey = draftProgress?.next?.key ?? null;
  // Fires once per opened draft. The timer is deliberately NOT cancelled when
  // this effect re-runs (a background refresh swaps `campaign` for a new
  // object): the guard above already blocks a second schedule, so cancelling
  // would just mean the jump never happens. Cleared only on unmount.
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resumeTimer.current) clearTimeout(resumeTimer.current); }, []);
  useEffect(() => {
    if (loading || !campaign || !resumeStepKey || resumeScrolledFor.current === campaign.id) return;
    resumeScrolledFor.current = campaign.id;
    // "Product details" is already at the top of the form — nothing to jump to.
    if (resumeStepKey === "product") return;
    resumeTimer.current = setTimeout(() => scrollToStep(resumeStepKey), 500);
  }, [loading, campaign, resumeStepKey, scrollToStep]);

  const handleDeleteDraft = () => {
    if (!campaign || deletingDraft || savingRef.current) return;
    Alert.alert(
      "Delete this draft?",
      `"${campaign.title || "Untitled draft"}" will be permanently deleted. This can't be undone.`,
      [
        { text: "Keep draft", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeletingDraft(true);
            try {
              await communityBuyService.deleteDraft(campaign.id);
              // Back to the Drafts list — it refreshes on focus, so the
              // deleted draft is gone from it by the time it's visible.
              goBackOrReplace(router, "/(buyer)/community-buy?tab=drafts" as any);
            } catch (err) {
              Alert.alert("Couldn't delete draft", err instanceof Error ? err.message : "Please try again.");
              setDeletingDraft(false);
            }
          },
        },
      ],
    );
  };

  // Returns true when the save actually went through. `leaveAfter` (used by
  // the unsaved-changes prompt) saves and then returns to the previous screen
  // instead of staying/redirecting.
  const handleSave = async (opts?: { leaveAfter?: boolean }): Promise<boolean> => {
    // Re-entrancy lock: a second tap while the first request is still in
    // flight must never fire a second create — that would be a duplicate
    // campaign. A ref (not the `saving` state) so it holds even between two
    // taps landing before React re-renders.
    if (savingRef.current) return false;
    if (!title.trim()) {
      Alert.alert("Title required", "Give this campaign a name.");
      return false;
    }
    if (!isEdit && !country) {
      Alert.alert("Market required", "Choose which market this campaign is in.");
      return false;
    }

    const isLiveLike = campaign ? ["LIVE", "PAUSED", "RESCUE_WINDOW"].includes(campaign.status) : false;

    // While live, only title/description are editable — financial terms
    // are locked once contributions begin, so those fields aren't sent at
    // all in that case.
    if (isLiveLike) {
      savingRef.current = true;
      setSaving(true);
      try {
        setCampaign(await communityBuyService.updateCampaign(campaign!.id, {
          title: title.trim(),
          description: description.trim() || undefined,
        }));
        Alert.alert("Saved", "Campaign updated.");
        return true;
      } catch (err) {
        Alert.alert("Couldn't save", err instanceof Error ? err.message : "Please try again.");
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    }

    if (deadline.trim() && Number.isNaN(new Date(deadline).getTime())) {
      Alert.alert("Invalid date", "Enter a valid date (YYYY-MM-DD).");
      return false;
    }
    if (scheduledOpenAt.trim() && Number.isNaN(new Date(scheduledOpenAt).getTime())) {
      Alert.alert("Invalid date", "Enter a valid scheduled opening date (YYYY-MM-DD).");
      return false;
    }

    const images = imagesText.split("\n").map((s) => s.trim()).filter(Boolean);
    const sharedFields = {
      // On an existing draft, a text field the organiser deliberately emptied
      // must be sent as "" — `undefined` is dropped from the PATCH body, so
      // the old saved value would silently come back on the next open. (The
      // collection address fields are excluded on purpose: the backend
      // rejects blanking those, by design.)
      description: description.trim() || (isEdit ? "" : undefined),
      minimumShares: minimumShares.trim() ? Math.round(Number(minimumShares)) : undefined,
      goalShares: goalShares.trim() ? Math.round(Number(goalShares)) : undefined,
      maximumShares: maximumShares.trim() ? Math.round(Number(maximumShares)) : undefined,
      perBuyerMinShares: perBuyerMinShares.trim() ? Math.round(Number(perBuyerMinShares)) : undefined,
      perBuyerMaxShares: perBuyerMaxShares.trim() ? Math.round(Number(perBuyerMaxShares)) : undefined,
      pricePerShareMinor: pricePerShare.trim() ? Math.round(Number(pricePerShare) * 100) : undefined,
      deadline: deadline.trim() ? new Date(deadline).toISOString() : undefined,
      scheduledOpenAt: scheduledOpenAt.trim() ? new Date(scheduledOpenAt).toISOString() : undefined,
      images,
      unit: unit.trim() || (isEdit ? "" : undefined),
      quantityPerOrder: quantityPerOrder.trim() ? Math.round(Number(quantityPerOrder)) : undefined,
      qualityNotes: qualityNotes.trim() || (isEdit ? "" : undefined),
      deliveryPreference,
      deliveryResponsibility: deliveryPreference === "DELIVERY" ? deliveryResponsibility : undefined,
      collectionAddressLine1: collectionAddressLine1.trim() || undefined,
      collectionAddressLine2: collectionAddressLine2.trim() || undefined,
      collectionCity: collectionCity.trim() || undefined,
      collectionPostcode: collectionPostcode.trim() || undefined,
      deliveryCoverageAreas: deliveryCoverageAreasText.trim()
        ? deliveryCoverageAreasText.split(",").map((a) => a.trim()).filter(Boolean)
        : isEdit ? [] : undefined,
      deliveryFeeAmountMinor: deliveryPreference === "DELIVERY" && deliveryFeeAmount.trim() ? Math.round(Number(deliveryFeeAmount) * 100) : undefined,
      ...(fulfilmentOwner ? { fulfilmentOwner, ...(fulfilmentOwner === "SUPPLIER" ? { supplierAccountId: supplierAccountId ?? undefined } : {}) } : {}),
    };

    savingRef.current = true;
    setSaving(true);
    try {
      if (isEdit && campaign) {
        const updated = await communityBuyService.updateCampaign(campaign.id, { title: title.trim(), ...sharedFields });
        setCampaign(updated);
        baselineRef.current = formSnapshot;
        if (opts?.leaveAfter) leaveScreen();
        else Alert.alert("Saved", "Campaign updated.");
      } else {
        const created = await communityBuyService.createCampaign({ title: title.trim(), country, currency: currency || undefined, ...sharedFields });
        baselineRef.current = formSnapshot;
        if (opts?.leaveAfter) leaveScreen();
        else setCreatedId(created.id);
      }
      return true;
    } catch (err) {
      Alert.alert("Couldn't save", err instanceof Error ? err.message : "Please try again.");
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleReassignSupplier = async (newSupplierAccountId: string) => {
    if (!campaign || reassigning) return;
    setReassigning(true);
    try {
      const updated = await communityBuyService.reassignSupplier(campaign.id, { supplierAccountId: newSupplierAccountId });
      setCampaign(updated);
      setSupplierAccountId(updated.supplierAccountId ?? null);
    } catch (err) {
      Alert.alert("Couldn't reassign supplier", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setReassigning(false);
    }
  };

  /** Workstream 3 — the third supply route (mandate item 7): invite someone by email who may have no Eki account yet. */
  const handleSendInvitation = async () => {
    if (!campaign) return;
    const email = inviteEmail.trim();
    if (!email || !email.includes("@")) {
      setInviteError("Enter a valid email address.");
      return;
    }
    setInviting(true);
    setInviteError("");
    try {
      const invitation = await communityBuyService.createSupplierInvitation(campaign.id, email);
      setInvitations((prev) => [invitation, ...prev]);
      setInviteEmail("");
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Could not send this invitation.");
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvitation = async (invitationId: string) => {
    try {
      const updated = await communityBuyService.revokeSupplierInvitation(invitationId);
      setInvitations((prev) => prev.map((i) => (i.id === invitationId ? updated : i)));
    } catch (err) {
      Alert.alert("Couldn't revoke this invitation", err instanceof Error ? err.message : "Please try again.");
    }
  };

  const handleAcceptProposal = async (proposalId: string) => {
    if (!campaign || proposalDecisionBusy) return;
    Alert.alert("Accept these changes?", "This updates the campaign's wholesale amount, maximum shares and/or ready-by date immediately.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Accept",
        onPress: async () => {
          setProposalDecisionBusy(proposalId);
          try {
            const updated = await communityBuyService.acceptSupplierProposal(proposalId);
            setSupplierProposals((prev) => prev.map((p) => (p.id === proposalId ? updated : p)));
            const refreshed = await communityBuyService.getCampaign(campaign.id).catch(() => null);
            if (refreshed) setCampaign(refreshed);
          } catch (err) {
            Alert.alert("Couldn't accept", err instanceof Error ? err.message : "Please try again.");
          } finally {
            setProposalDecisionBusy(null);
          }
        },
      },
    ]);
  };

  const handleRejectProposal = async (proposalId: string) => {
    if (!campaign || proposalDecisionBusy) return;
    setProposalDecisionBusy(proposalId);
    try {
      const updated = await communityBuyService.rejectSupplierProposal(proposalId);
      setSupplierProposals((prev) => prev.map((p) => (p.id === proposalId ? updated : p)));
    } catch (err) {
      Alert.alert("Couldn't decline", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setProposalDecisionBusy(null);
    }
  };

  const handleShare = async () => {
    if (!campaign) return;
    try {
      await Share.share({
        message: `Help "${campaign.title}" reach its goal on Eki Community Buy — ${campaign.confirmedShares} of ${campaign.maximumShares} slots filled so far. Open the Eki app to take part.\n${getPublicCommunityBuyUrl(campaign.id)}`,
      });
    } catch {
      // User cancelled the native share sheet — nothing to do.
    }
  };

  const handleCopyLink = async () => {
    if (!campaign) return;
    try {
      await Clipboard.setStringAsync(getPublicCommunityBuyUrl(campaign.id));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      Alert.alert("Couldn't copy link", "Please try again.");
    }
  };

  const handleConfirmFulfilmentCompletion = async () => {
    if (!campaign) return;
    setConfirmingCompletion(true);
    try {
      setFulfilment(await communityBuyService.organiserConfirmFulfilmentCompletion(campaign.id));
      Alert.alert("Confirmed", "Thanks for confirming — this campaign is now complete.");
    } catch (err) {
      Alert.alert("Couldn't confirm this", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setConfirmingCompletion(false);
    }
  };

  const handleVerifyOrganiserCollectionCode = async () => {
    if (!campaign) return;
    const code = organiserCollectionCode.trim();
    if (!code || verifyingOrganiserCode) return;
    setVerifyingOrganiserCode(true);
    try {
      await communityBuyService.verifyOrganiserCollectionCode(campaign.id, code);
      setOrganiserCollectionCode("");
      Alert.alert("Verified", "Collection confirmed for that buyer.");
    } catch (err) {
      Alert.alert("Couldn't verify that code", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setVerifyingOrganiserCode(false);
    }
  };

  const handleSubmit = async () => {
    if (!campaign) return;
    setSubmitting(true);
    setSubmitMissing(null);
    try {
      setCampaign(await communityBuyService.submitCampaign(campaign.id));
      Alert.alert("Submitted", "Your campaign was sent for admin review.");
    } catch (err) {
      // Community Buy Workstream 2: submit() returns a structured list of
      // exactly what's unmet — show that instead of a generic error so the
      // organiser knows precisely what to fill in, not just that it failed.
      const details = err instanceof ApiRequestError ? (err.details as { missing?: string[] } | undefined) : undefined;
      if (err instanceof ApiRequestError && err.code === "SUBMIT_REQUIREMENTS_NOT_MET" && details?.missing?.length) {
        setSubmitMissing(details.missing);
        Alert.alert("Not ready to submit yet", `Still needed: ${details.missing.map((m) => MISSING_FIELD_LABELS[m] ?? m).join(", ")}`);
      } else {
        Alert.alert("Couldn't submit", err instanceof Error ? err.message : "Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublish = async () => {
    if (!campaign) return;
    setPublishing(true);
    try {
      const updated = await communityBuyService.publishCampaign(campaign.id);
      setCampaign(updated);
      // Phase 2 (organiser controls) — a future scheduledOpenAt keeps the
      // campaign APPROVED until the sweep opens it, rather than going LIVE
      // immediately.
      Alert.alert("Published", updated.status === "LIVE" ? "Your campaign is now live." : "Your campaign will open automatically at its scheduled time.");
    } catch (err) {
      Alert.alert("Couldn't publish", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setPublishing(false);
    }
  };

  // Phase 2 (organiser controls) — reuses admin pause()/resume()'s exact
  // status transitions, scoped to the organiser's own campaign.
  const handlePauseResume = async () => {
    if (!campaign) return;
    setPauseResumeBusy(true);
    try {
      const updated = campaign.status === "LIVE"
        ? await communityBuyService.pauseCampaignAsOrganiser(campaign.id)
        : await communityBuyService.resumeCampaignAsOrganiser(campaign.id);
      setCampaign(updated);
    } catch (err) {
      Alert.alert("Couldn't update campaign", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setPauseResumeBusy(false);
    }
  };

  // Phase 2 (organiser controls) — general change request, filed through
  // the existing support-case model/admin-review flow. Separate from the
  // rescue-window extension request above.
  const handleRequestChange = async () => {
    if (!campaign) return;
    if (!changeRequestText.trim()) return Alert.alert("Description required", "Describe the change you're requesting.");
    setChangeRequestBusy(true);
    try {
      await communityBuyService.requestCampaignChange(campaign.id, changeRequestText.trim());
      setChangeRequestText("");
      setShowChangeRequestForm(false);
      Alert.alert("Request sent", "Eki will review your request and follow up.");
    } catch (err) {
      Alert.alert("Couldn't send request", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setChangeRequestBusy(false);
    }
  };

  // Phase 4 (cancellation under review) — the backend decides whether this
  // resolves immediately (nothing captured yet) or routes to admin review
  // (real money already captured); this screen just reflects whichever
  // happened via the campaign it gets back.
  const handleRequestCancellation = async () => {
    if (!campaign) return;
    if (!cancellationReason.trim()) return Alert.alert("Reason required", "Explain why this campaign should be cancelled.");
    setCancellationBusy(true);
    try {
      const result = await communityBuyService.requestCampaignCancellation(campaign.id, cancellationReason.trim());
      setCampaign(result.campaign);
      setCancellationReason("");
      setShowCancellationForm(false);
      Alert.alert(
        result.requiresReview ? "Cancellation under review" : "Campaign cancelled",
        result.requiresReview
          ? "Eki is reviewing this request because funds have already been captured. You'll be notified once a decision is made."
          : "Your campaign has been cancelled. No participant had been charged.",
      );
    } catch (err) {
      Alert.alert("Couldn't request cancellation", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setCancellationBusy(false);
    }
  };

  // Rescue-window actions — doc §8. There is no "fulfil anyway below
  // minimum" action; only these four ways out of RESCUE_WINDOW.

  const handleAddCard = async () => {
    setAddingCard(true);
    try {
      if (demoAccount) {
        // Demo accounts can't save a real card, so they pledge with demo payment.
        const { id: demoId } = await regularDeliveriesService.addDemoPaymentMethod();
        setPaymentMethods(await regularDeliveriesService.listPaymentMethods({ includeDemo: true }));
        setPaymentMethodId(demoId);
        return;
      }
      const { clientSecret } = await regularDeliveriesService.createSetupIntent();
      const result = await presentSetupIntent({ clientSecret });
      if (result.status === "succeeded") {
        const setupIntentId = clientSecret.split("_secret_")[0];
        await regularDeliveriesService.confirmSetupIntent(setupIntentId);
        const methods = await regularDeliveriesService.listPaymentMethods();
        setPaymentMethods(methods);
        setPaymentMethodId(methods.find((m) => m.isDefault)?.id ?? methods[0]?.id ?? null);
      } else if (result.status !== "cancelled") {
        Alert.alert("Could not save card", result.message ?? "Please try again.");
      }
    } catch (err) {
      Alert.alert("Could not save card", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setAddingCard(false);
    }
  };

  /**
   * PLEDGE_THEN_CHARGE (client mandate 2026-09): the organiser's top-up
   * pledges the shortfall — no charge happens now. It is only captured if
   * the rescued campaign goes on to reach its minimum/goal.
   */
  const handleTopUp = async () => {
    if (!campaign || decisionBusy) return;
    const qty = Math.round(Number(topUpQuantity));
    if (!Number.isFinite(qty) || qty <= 0) return Alert.alert("Quantity required", "Enter how many shares you want to pledge.");
    if (!paymentMethodId) return Alert.alert("Payment method required", "Add a card to pledge this top-up.");
    setDecisionBusy("top-up");
    try {
      await communityBuyService.createOrganiserTopUp(campaign.id, qty, paymentMethodId);
      setCampaign(await communityBuyService.getCampaign(campaign.id));
      Alert.alert("Pledge recorded", "Your top-up is pledged. Your card will only be charged if this campaign goes on to succeed.");
    } catch (err) {
      Alert.alert("Couldn't record the top-up", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setDecisionBusy(null);
    }
  };

  const handleSubmitExtension = async () => {
    if (!campaign) return;
    const deadlineDate = new Date(extensionDeadline);
    if (Number.isNaN(deadlineDate.getTime()) || deadlineDate <= new Date()) return Alert.alert("Deadline required", "Enter a valid future date (YYYY-MM-DD).");
    if (!extensionReason.trim()) return Alert.alert("Reason required", "Explain why this campaign should remain open.");
    setDecisionBusy("extension");
    try {
      await communityBuyService.requestExtension(campaign.id, {
        requestedDeadline: deadlineDate.toISOString(),
        reason: extensionReason.trim(),
        supplierReconfirmed,
        priceUnchangedConfirmed: campaign.supplierOfferId ? true : priceUnchangedConfirmed,
        participantTermsUnchanged: true,
      });
      setShowExtensionForm(false);
      Alert.alert("Extension request under review", "Eki is reviewing your request. The existing deadline remains active until a decision is made.");
    } catch (err) {
      Alert.alert("Couldn't submit your request", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setDecisionBusy(null);
    }
  };

  const handleEndRescue = () => {
    if (!campaign) return;
    Alert.alert(
      "End this campaign?",
      "The campaign is below its minimum. This will stop new contributions, prevent a supplier order and create individual refund records for anyone who paid. This can't be undone.",
      [
        { text: "Keep completion period open", style: "cancel" },
        {
          text: "End campaign",
          style: "destructive",
          onPress: async () => {
            setDecisionBusy("end");
            try {
              setCampaign(await communityBuyService.endCampaignRescue(campaign.id));
            } catch (err) {
              Alert.alert("Couldn't end this campaign", err instanceof Error ? err.message : "Please try again.");
            } finally {
              setDecisionBusy(null);
            }
          },
        },
      ],
    );
  };

  const handlePostUpdate = async () => {
    if (!campaign) return;
    if (!updateTitleInput.trim() || !updateMessageInput.trim()) {
      return Alert.alert("Title and message required", "Give participants both a title and a message.");
    }
    setPostingUpdate(true);
    try {
      const posted = await communityBuyService.postCampaignUpdate(campaign.id, updateTitleInput.trim(), updateMessageInput.trim());
      setUpdates((prev) => [posted, ...prev]);
      setUpdateTitleInput("");
      setUpdateMessageInput("");
      setShowUpdateForm(false);
      Alert.alert("Update posted", "Participants have been notified.");
    } catch (err) {
      Alert.alert("Couldn't post this update", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setPostingUpdate(false);
    }
  };

  const isDraftLike = campaign ? ["DRAFT", "CHANGES_REQUIRED"].includes(campaign.status) : true;
  const extensionForm = showExtensionForm ? (
                  <View style={styles.extensionForm}>
                    <DatePickerField
                      label="Requested new deadline"
                      value={extensionDeadline}
                      onChange={setExtensionDeadline}
                      minimumDate={new Date(Date.now() + 24 * 60 * 60 * 1000)}
                    />
                    <Text style={styles.label}>Reason for request</Text>
                    <TextInput
                      style={[styles.input, styles.inputMultiline]}
                      placeholder="Explain why this campaign should remain open"
                      placeholderTextColor="#8AA194"
                      value={extensionReason}
                      onChangeText={setExtensionReason}
                      multiline
                      accessibilityLabel="Reason for extension"
                    />
                    {campaign?.supplierOfferId ? (
                      <Text style={styles.outcomeHint}>We'll ask the supplier to confirm they can keep this offer open.</Text>
                    ) : (
                      <>
<TouchableOpacity
                      onPress={() => setSupplierReconfirmed((v) => !v)}
                      activeOpacity={0.85}
                      style={styles.checkboxRow}
                      accessibilityRole="checkbox"
                      accessibilityLabel="The supplier confirms the product, price and inventory remain available"
                      accessibilityState={{ checked: supplierReconfirmed }}
                    >
                      <Ionicons name={supplierReconfirmed ? "checkbox" : "square-outline"} size={20} color="#076B51" />
                      <Text style={styles.checkboxText}>The supplier confirms the product, price and inventory remain available.</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setPriceUnchangedConfirmed((v) => !v)}
                      activeOpacity={0.85}
                      style={styles.checkboxRow}
                      accessibilityRole="checkbox"
                      accessibilityLabel="The participant price is unchanged"
                      accessibilityState={{ checked: priceUnchangedConfirmed }}
                    >
                      <Ionicons name={priceUnchangedConfirmed ? "checkbox" : "square-outline"} size={20} color="#076B51" />
                      <Text style={styles.checkboxText}>The participant price is unchanged.</Text>
                    </TouchableOpacity>
                      </>
                    )}
                    <Text style={styles.outcomeHint}>An extension requires Eki approval. Participants will be notified if it is approved. Only one extension request is permitted.</Text>
                    <TouchableOpacity
                      onPress={handleSubmitExtension}
                      disabled={decisionBusy !== null}
                      activeOpacity={0.88}
                      style={styles.primaryBtnInline}
                      accessibilityRole="button"
                      accessibilityLabel="Submit extension request"
                      accessibilityState={{ busy: decisionBusy === "extension", disabled: decisionBusy !== null }}
                    >
                      {decisionBusy === "extension" ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Submit extension request</Text>}
                    </TouchableOpacity>
                  </View>
                ) : null;

  const isLiveLike = campaign ? ["LIVE", "PAUSED", "RESCUE_WINDOW"].includes(campaign.status) : false;
  // Financial terms (min/goal/max/price/deadline) can only change in draft.
  // Title/description stay editable while live too — "Edit Live Campaign"
  // is about correcting copy, never about changing terms participants
  // already paid under.
  const financialFieldsLocked = !isDraftLike;
  const contentEditable = isDraftLike || isLiveLike;
  const isLocked = !contentEditable;
  // Diaspora escrow reconciliation (Figma dashboard restructure) — the
  // tabbed dashboard only makes sense once a campaign has actually been
  // submitted; a brand-new draft or one sent back for changes keeps the
  // original single-scroll editing form exactly as before.
  const showTabs = Boolean(isEdit && campaign && !isDraftLike);

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader
        title={isEdit ? "Campaign" : "New campaign"}
        onBack={handleBack}
        right={
          isEdit && campaign?.status === "LIVE" ? (
            <View style={{ flexDirection: "row", gap: 6 }}>
              <TouchableOpacity
                onPress={() => void handleCopyLink()}
                activeOpacity={0.85}
                style={styles.headerIconBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={copiedLink ? "Link copied" : "Copy campaign link"}
              >
                <Ionicons name={copiedLink ? "checkmark" : "link-outline"} size={18} color="#FFFFFF" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void handleShare()}
                activeOpacity={0.85}
                style={styles.headerIconBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Share this campaign"
              >
                <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ) : undefined
        }
      />
      {showTabs ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar} contentContainerStyle={styles.tabBarRow}>
          {DASHBOARD_TABS.map((tab) => (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              activeOpacity={0.85}
              style={[styles.tabItem, activeTab === tab.key && styles.tabItemActive]}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: activeTab === tab.key }}
            >
              <Text style={[styles.tabLabel, activeTab === tab.key && styles.tabLabelActive]}>{tab.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <View style={premiumStyles.block}><ErrorState message={error} onRetry={() => void load()} /></View>
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={[premiumStyles.scrollContent, { paddingTop: 18 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[premiumStyles.block, { gap: 14 }]}>
            {(!showTabs || activeTab === "overview") ? (
            <>
            {draftProgress ? (
              <FloatingCard style={{ gap: 10 }}>
                <View style={styles.resumeHeader}>
                  <Ionicons name="bookmark-outline" size={18} color="#076B51" />
                  <Text style={styles.resumeTitle}>Continue your draft</Text>
                </View>
                <Text style={styles.fieldHint}>
                  Everything you've entered is saved to this draft.{" "}
                  {draftProgress.next ? `Next up: ${draftProgress.next.label}.` : "All sections are filled in — review and submit whenever you're ready."}
                </Text>
                <View style={styles.resumeSteps}>
                  {draftProgress.steps.map((step) => (
                    <TouchableOpacity
                      key={step.key}
                      onPress={() => scrollToStep(step.key)}
                      activeOpacity={0.85}
                      style={[styles.resumeStep, step.done && styles.resumeStepDone]}
                      accessibilityRole="button"
                      accessibilityLabel={`${step.label}, ${step.done ? "complete" : "still needed"}. Jump to this section`}
                    >
                      <Ionicons name={step.done ? "checkmark-circle" : "ellipse-outline"} size={14} color={step.done ? "#076B51" : "#8AA194"} />
                      <Text style={[styles.resumeStepText, step.done && styles.resumeStepTextDone]}>{step.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </FloatingCard>
            ) : null}
            {campaign?.status === "CHANGES_REQUIRED" && campaign.reviewNotes ? (
              <FloatingCard style={styles.noticeCard}>
                <Ionicons name="alert-circle-outline" size={18} color="#B48A00" />
                <Text style={styles.noticeText}>{campaign.reviewNotes}</Text>
              </FloatingCard>
            ) : null}
            {campaign?.disputedAt ? (
              <Text style={styles.fieldHint}>Under review: Eki is reviewing a dispute on this Community Buy. Supplier payment is on hold until it&apos;s resolved.</Text>
            ) : null}
            {campaign ? <StatusPill label={CAMPAIGN_STATUS_LABELS[campaign.status]} tone={CAMPAIGN_STATUS_TONE[campaign.status]} /> : null}

            {campaign?.status === "RESCUE_WINDOW" ? (
              <FloatingCard style={{ gap: 10 }}>
                {/* RESCUE_WINDOW only follows submit()/publish(), which guarantee these are set. */}
                <Text style={styles.outcomeTitle}>Campaign completion period</Text>
                <Text style={styles.outcomeHint}>The campaign ended below its minimum. {Math.max(0, campaign.minimumShares! - campaign.confirmedShares)} more shares are needed.</Text>
                <RangeProgressBar value={campaign.confirmedShares} min={campaign.minimumShares!} goal={campaign.goalShares!} max={campaign.maximumShares!} />
                <View style={styles.outcomeRow}><Text style={styles.outcomeLabel}>Status</Text><Text style={styles.outcomeValue}>No supplier order has been created</Text></View>
                <View style={styles.outcomeRow}><Text style={styles.outcomeLabel}>Decision time remaining</Text><Text style={styles.outcomeValue}>{formatDateTime(campaign.rescueEndsAt)}</Text></View>
                <Text style={styles.outcomeHint}>You have until then to complete one of these actions. Do not collect payment from participants outside Eki.</Text>

                <Text style={styles.rescueSectionLabel}>Pledge the remaining share(s)</Text>
                <Text style={styles.outcomeHint}>No charge now — your card is only charged if this campaign goes on to succeed.</Text>
                <View style={{ gap: 8 }}>
                  {paymentMethods.map((m) => (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => setPaymentMethodId(m.id)}
                      activeOpacity={0.85}
                      accessibilityRole="radio"
                      accessibilityLabel={paymentMethodLabel(m)}
                      accessibilityState={{ selected: paymentMethodId === m.id }}
                    >
                      <FloatingCard style={[styles.optionRow, paymentMethodId === m.id && styles.optionRowActive]}>
                        <Ionicons name={paymentMethodId === m.id ? "radio-button-on" : "radio-button-off"} size={18} color={paymentMethodId === m.id ? "#076B51" : "#C7D2CB"} />
                        <Text style={styles.optionText}>{paymentMethodLabel(m)}</Text>
                      </FloatingCard>
                    </TouchableOpacity>
                  ))}
                  {demoAccount && paymentMethods.some(isDemoPaymentMethod) ? null : (
                    <TouchableOpacity
                      onPress={() => void handleAddCard()}
                      disabled={addingCard}
                      activeOpacity={0.85}
                      style={styles.addRow}
                      accessibilityRole="button"
                      accessibilityLabel={demoAccount ? "Use demo payment" : "Add a card"}
                      accessibilityState={{ busy: addingCard, disabled: addingCard }}
                    >
                      {addingCard ? <ActivityIndicator size="small" color="#076B51" /> : <Ionicons name="card-outline" size={18} color="#076B51" />}
                      <Text style={styles.addRowText}>{demoAccount ? (addingCard ? "Setting up..." : "Use demo payment") : addingCard ? "Saving card..." : "Add a card"}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={styles.quantityRow}>
                  <TextInput
                    style={styles.quantityInput}
                    keyboardType="number-pad"
                    value={topUpQuantity}
                    onChangeText={setTopUpQuantity}
                    placeholder="1"
                    placeholderTextColor="#8AA194"
                    accessibilityLabel="Number of shares to pledge"
                  />
                  <TouchableOpacity
                    onPress={handleTopUp}
                    disabled={decisionBusy !== null}
                    activeOpacity={0.88}
                    style={styles.fulfilBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Pledge ${formatDisplayMoney((Math.round(Number(topUpQuantity)) || 0) * campaign.pricePerShareMinor! / 100, campaign.currency!, selectedCurrency)}`}
                    accessibilityState={{ busy: decisionBusy === "top-up", disabled: decisionBusy !== null }}
                  >
                    {decisionBusy === "top-up" ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.fulfilBtnText}>Pledge {formatDisplayMoney((Math.round(Number(topUpQuantity)) || 0) * campaign.pricePerShareMinor! / 100, campaign.currency!, selectedCurrency)}</Text>}
                  </TouchableOpacity>
                </View>

                <View style={styles.decisionRow}>
                  <TouchableOpacity
                    onPress={() => setShowExtensionForm((v) => !v)}
                    disabled={decisionBusy !== null || campaign.extensionCount >= 1}
                    activeOpacity={0.88}
                    style={[styles.secondaryBtn, { flex: 1, marginTop: 0 }]}
                    accessibilityRole="button"
                    accessibilityLabel={campaign.extensionCount >= 1 ? "Extension already used" : "Request a deadline extension"}
                    accessibilityState={{ disabled: decisionBusy !== null || campaign.extensionCount >= 1, expanded: showExtensionForm }}
                  >
                    <Text style={styles.secondaryBtnText}>{campaign.extensionCount >= 1 ? "Extension already used" : "Request a deadline extension"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleEndRescue}
                    disabled={decisionBusy !== null}
                    activeOpacity={0.88}
                    style={styles.cancelBtn}
                    accessibilityRole="button"
                    accessibilityLabel="End campaign"
                    accessibilityState={{ busy: decisionBusy === "end", disabled: decisionBusy !== null }}
                  >
                    {decisionBusy === "end" ? <ActivityIndicator size="small" color="#D6552F" /> : <Text style={styles.cancelBtnText}>End Campaign</Text>}
                  </TouchableOpacity>
                </View>

                {extensionForm}
              </FloatingCard>
            ) : campaign?.status === "FULFILLING" || campaign?.status === "SUCCEEDED" || campaign?.status === "COMPLETED" ? (
              <FloatingCard style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                  <Ionicons name="checkmark-circle-outline" size={18} color="#076B51" />
                  <Text style={styles.outcomeHint}>
                    {campaign.fundingOutcome === "MAXIMUM_REACHED" ? "Maximum quantity reached. The campaign has closed early and will proceed." : campaign.fundingOutcome === "GOAL_REACHED" ? "Campaign goal reached. The campaign has reached its intended target." : "The minimum requirement was reached — this campaign will proceed."} Confirmed quantity: {campaign.confirmedShares}.
                  </Text>
                </View>
                {fulfilment ? (
                  <>
                    <View style={styles.outcomeRow}><Text style={styles.outcomeLabel}>Fulfilment status</Text><Text style={styles.outcomeValue}>{FULFILMENT_STEP_LABEL[fulfilment.status]}</Text></View>
                    {(fulfilment.status === "DISPATCHED" || fulfilment.status === "COLLECTED") ? (
                      <TouchableOpacity
                        onPress={() => void handleConfirmFulfilmentCompletion()}
                        disabled={confirmingCompletion}
                        activeOpacity={0.88}
                        style={[styles.secondaryBtn, { marginTop: 4 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Confirm receipt, mark as completed"
                        accessibilityState={{ busy: confirmingCompletion, disabled: confirmingCompletion }}
                      >
                        {confirmingCompletion ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Confirm receipt — mark as completed</Text>}
                      </TouchableOpacity>
                    ) : null}
                  </>
                ) : null}
                {campaign.fulfilmentOwner === "SELF" && campaign.deliveryPreference === "COLLECTION" ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <Text style={styles.outcomeHint}>Ask the buyer for their 6-digit collection code and enter it here to confirm handover.</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="123456"
                      placeholderTextColor="#8AA194"
                      value={organiserCollectionCode}
                      onChangeText={setOrganiserCollectionCode}
                      keyboardType="number-pad"
                      maxLength={6}
                      accessibilityLabel="Buyer's collection code"
                    />
                    <TouchableOpacity
                      onPress={() => void handleVerifyOrganiserCollectionCode()}
                      disabled={verifyingOrganiserCode || !organiserCollectionCode.trim()}
                      activeOpacity={0.88}
                      style={styles.secondaryBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Verify collection code"
                      accessibilityState={{ busy: verifyingOrganiserCode, disabled: verifyingOrganiserCode || !organiserCollectionCode.trim() }}
                    >
                      {verifyingOrganiserCode ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Verify</Text>}
                    </TouchableOpacity>
                  </View>
                ) : null}
              </FloatingCard>
            ) : campaign?.status === "FAILED" ? (
              <FloatingCard style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                <Ionicons name="time-outline" size={18} color="#B48A00" />
                <Text style={styles.outcomeHint}>This campaign did not reach its minimum requirement. No supplier order will be created — no participant was ever charged, so there is nothing to refund. Any saved pledges have been cancelled.</Text>
              </FloatingCard>
            ) : campaign?.status === "CANCELLED" ? (
              <FloatingCard style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                <Ionicons name="return-down-back-outline" size={18} color="#6A7B72" />
                <Text style={styles.outcomeHint}>{campaign.paymentMode === "AUTHORISE_THEN_CAPTURE" ? "This campaign was ended. Every hold has been released and nobody was charged." : "This campaign was ended. Contributions are being refunded."}</Text>
              </FloatingCard>
            ) : campaign && HOLD_OUTCOME_STATUSES.includes(campaign.status) ? (
              <OrganiserHoldOutcome campaign={campaign} onChanged={setCampaign} />
            ) : campaign?.status === "LIVE" ? (
              <>
                {/* CBO-13 fix: a healthy LIVE campaign previously had no
                    progress visualization at all — RangeProgressBar only
                    ever appeared once a campaign was already in
                    RESCUE_WINDOW crisis, exactly backwards from useful. */}
                <FloatingCard style={{ gap: 10 }}>
                  <Text style={styles.outcomeTitle}>Live progress</Text>
                  <RangeProgressBar value={campaign.confirmedShares} min={campaign.minimumShares!} goal={campaign.goalShares!} max={campaign.maximumShares!} />
                  <View style={styles.outcomeRow}><Text style={styles.outcomeLabel}>Confirmed shares</Text><Text style={styles.outcomeValue}>{campaign.confirmedShares} of {campaign.goalShares} goal</Text></View>
                </FloatingCard>
                <TouchableOpacity
                  onPress={() => router.push({ pathname: "/(buyer)/community-buy-campaign", params: { id: campaign.id } } as any)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Pledge shares yourself through the normal campaign page"
                >
                  <FloatingCard style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                    <Ionicons name="add-circle-outline" size={18} color="#076B51" />
                    <Text style={styles.outcomeHint}>Want to help this along? You can pledge shares yourself anytime through the normal campaign page — the same way any participant would.</Text>
                    <Ionicons name="chevron-forward" size={16} color="#C7D2CB" />
                  </FloatingCard>
                </TouchableOpacity>
                <FloatingCard style={{ gap: 10 }}>
                  <TouchableOpacity
                    onPress={() => setShowExtensionForm((v) => !v)}
                    disabled={decisionBusy !== null || campaign.extensionCount >= 1}
                    activeOpacity={0.88}
                    style={[styles.secondaryBtn, { marginTop: 0 }]}
                    accessibilityRole="button"
                    accessibilityLabel={campaign.extensionCount >= 1 ? "Extension already used" : "Request a deadline extension"}
                    accessibilityState={{ disabled: decisionBusy !== null || campaign.extensionCount >= 1, expanded: showExtensionForm }}
                  >
                    <Text style={styles.secondaryBtnText}>{campaign.extensionCount >= 1 ? "Extension already used" : "Request a deadline extension"}</Text>
                  </TouchableOpacity>
                  {extensionForm}
                </FloatingCard>
              </>
            ) : null}

            {refundProgress && refundProgress.total > 0 ? (
              <FloatingCard style={{ gap: 6 }}>
                <Text style={styles.outcomeTitle}>Refund progress</Text>
                <View style={styles.outcomeRow}><Text style={styles.outcomeLabel}>Completed</Text><Text style={styles.outcomeValue}>{refundProgress.completed} of {refundProgress.total}</Text></View>
                {refundProgress.pending > 0 ? <View style={styles.outcomeRow}><Text style={styles.outcomeLabel}>In progress</Text><Text style={styles.outcomeValue}>{refundProgress.pending}</Text></View> : null}
                {refundProgress.failed > 0 ? <View style={styles.outcomeRow}><Text style={[styles.outcomeLabel, { color: "#D6552F" }]}>Needs attention</Text><Text style={[styles.outcomeValue, { color: "#D6552F" }]}>{refundProgress.failed}</Text></View> : null}
              </FloatingCard>
            ) : null}

            {!isEdit && !hideMarketChoice ? (
              <View>
                <Text style={styles.sectionOutside}>Market</Text>
                {marketOptions.length === 0 ? (
                  <FloatingCard><Text style={styles.emptyText}>Community Buy isn't enabled in any market yet.</Text></FloatingCard>
                ) : (
                  <CountrySelectField
                    options={marketOptions.map((m) => ({ code: m.countryCode, name: countryDisplayName(m.countryCode) }))}
                    value={country || null}
                    onSelect={(code) => void applyCountrySelection(code, marketOptions)}
                    placeholder="Choose a market"
                    sheetTitle="Select market"
                    accessibilityLabel={country ? `Market: ${countryDisplayName(country)}` : "Choose a market"}
                  />
                )}
              </View>
            ) : null}

            <FloatingCard style={{ gap: 12 }}>
              <Text style={styles.sectionOutside}>Product</Text>
              <View ref={(node) => { sectionRefs.current.product = node; }}>
                <Text style={styles.label}>Title</Text>
                <TextInput style={styles.input} editable={!isLocked} placeholder="Campaign title" placeholderTextColor="#8AA194" value={title} onChangeText={setTitle} accessibilityLabel="Campaign title" />
              </View>

              <View>
                <Text style={styles.label}>Description (optional)</Text>
                <TextInput style={[styles.input, styles.inputMultiline]} editable={!isLocked} placeholder="What is this campaign for?" placeholderTextColor="#8AA194" value={description} onChangeText={setDescription} multiline accessibilityLabel="Description" />
              </View>

              <View>
                <Text style={styles.label}>Images (optional — one URL per line)</Text>
                <TextInput style={[styles.input, styles.inputMultiline]} editable={!isLocked} placeholder={"https://...\nhttps://..."} placeholderTextColor="#8AA194" value={imagesText} onChangeText={setImagesText} multiline autoCapitalize="none" keyboardType="url" accessibilityLabel="Image URLs, one per line" />
              </View>

              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Unit</Text>
                  <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="e.g. bag, kg, box" placeholderTextColor="#8AA194" value={unit} onChangeText={setUnit} accessibilityLabel="Unit" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Quantity per order</Text>
                  <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="1" placeholderTextColor="#8AA194" keyboardType="number-pad" value={quantityPerOrder} onChangeText={setQuantityPerOrder} accessibilityLabel="Quantity per order" />
                </View>
              </View>

              <View>
                <Text style={styles.label}>Quality / substitution notes (optional)</Text>
                <TextInput style={[styles.input, styles.inputMultiline]} editable={!financialFieldsLocked} placeholder="e.g. brand may vary by availability" placeholderTextColor="#8AA194" value={qualityNotes} onChangeText={setQualityNotes} multiline accessibilityLabel="Quality or substitution notes" />
              </View>

              <View ref={(node) => { sectionRefs.current.quantities = node; }} style={styles.thresholdGroup}>
                <View style={styles.thresholdRow}>
                  <View style={[styles.thresholdDot, { backgroundColor: "#D6552F" }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Minimum shares required</Text>
                    <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="3" placeholderTextColor="#8AA194" keyboardType="number-pad" value={minimumShares} onChangeText={setMinimumShares} accessibilityLabel="Minimum shares required" />
                    <Text style={styles.fieldHint}>Below this, the campaign does not proceed.</Text>
                  </View>
                </View>
                <View style={styles.thresholdRow}>
                  <View style={[styles.thresholdDot, { backgroundColor: "#B48A00" }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Campaign goal</Text>
                    <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="6" placeholderTextColor="#8AA194" keyboardType="number-pad" value={goalShares} onChangeText={setGoalShares} accessibilityLabel="Campaign goal" />
                    <Text style={styles.fieldHint}>A milestone, not a requirement — the campaign proceeds at the minimum even if the goal isn't reached.</Text>
                  </View>
                </View>
                <View style={styles.thresholdRow}>
                  <View style={[styles.thresholdDot, { backgroundColor: "#076B51" }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Maximum capacity</Text>
                    <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="6" placeholderTextColor="#8AA194" keyboardType="number-pad" value={maximumShares} onChangeText={setMaximumShares} accessibilityLabel="Maximum capacity" />
                    <Text style={styles.fieldHint}>Contributions stop being accepted once this is reached. Never required for success.</Text>
                  </View>
                </View>
              </View>

              <View>
                <Text style={styles.label}>Per-buyer limit (optional)</Text>
                <Text style={styles.fieldHint}>Cap how many shares any single buyer may pledge. Leave blank for no limit.</Text>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="Min" placeholderTextColor="#8AA194" keyboardType="number-pad" value={perBuyerMinShares} onChangeText={setPerBuyerMinShares} accessibilityLabel="Minimum shares per buyer" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="Max" placeholderTextColor="#8AA194" keyboardType="number-pad" value={perBuyerMaxShares} onChangeText={setPerBuyerMaxShares} accessibilityLabel="Maximum shares per buyer" />
                  </View>
                </View>
              </View>

              <FloatingCard style={styles.outcomeExplainerCard}>
                <Text style={styles.outcomeExplainerTitle}>What happens at the deadline</Text>
                <Text style={styles.outcomeExplainerText}>• Confirmed shares reach the goal → the campaign proceeds, goal reached.</Text>
                <Text style={styles.outcomeExplainerText}>• Confirmed shares reach the minimum but not the goal → the campaign still proceeds.</Text>
                <Text style={styles.outcomeExplainerText}>• Confirmed shares are below the minimum → a completion period opens (typically 48 hours) for you to close the gap by topping up yourself or inviting more people, or to request one admin-approved extension.</Text>
                <Text style={styles.outcomeExplainerText}>• If the completion period ends still below the minimum → the campaign fails. No participant was ever charged, so nothing needs refunding.</Text>
              </FloatingCard>

              <View>
                <Text style={styles.label}>Price per share ({currency})</Text>
                <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="0.00" placeholderTextColor="#8AA194" keyboardType="decimal-pad" value={pricePerShare} onChangeText={setPricePerShare} accessibilityLabel={`Price per share in ${currency}`} />
                <Text style={styles.fieldHint}>The price per share cannot change after the first confirmed contribution.</Text>
              </View>

              {marketConfig?.communityBuyFeeBps != null ? (
                <FloatingCard style={styles.feeCard}>
                  <Text style={styles.label}>Eki's processing fee</Text>
                  <Text style={styles.feeValue}>{(marketConfig.communityBuyFeeBps / 100).toFixed(2)}%</Text>
                  <Text style={styles.fieldHint}>
                    Taken from the supplier's payment when this campaign succeeds — never an extra charge to you or your participants.
                    {pricePerShare && Number(pricePerShare) > 0 && minimumShares ? ` At the minimum (${minimumShares} shares), the supplier would receive approximately ${formatDisplayMoney((Math.round(Number(pricePerShare) * 100) * (Math.round(Number(minimumShares)) || 0) * (10000 - marketConfig.communityBuyFeeBps)) / 10000 / 100, currency, selectedCurrency)} after Eki's fee.` : ""}
                  </Text>
                </FloatingCard>
              ) : (
                <FloatingCard style={styles.feeCard}>
                  <Text style={styles.fieldHint}>Eki's processing fee for this market hasn't been configured yet. It's taken from the supplier's payment on success — never an extra charge to you or your participants.</Text>
                </FloatingCard>
              )}

              <DatePickerField
                label="Deadline"
                value={deadline}
                onChange={setDeadline}
                disabled={financialFieldsLocked}
                minimumDate={new Date(Date.now() + 24 * 60 * 60 * 1000)}
                hint={isLiveLike ? "Financial terms are locked once a campaign is live. Only the title and description can be changed." : "Contributions stop being accepted after this date."}
              />

              <DatePickerField
                label="Scheduled opening (optional)"
                value={scheduledOpenAt}
                onChange={setScheduledOpenAt}
                disabled={financialFieldsLocked}
                minimumDate={new Date(Date.now() + 24 * 60 * 60 * 1000)}
                hint="Leave blank to go live as soon as you publish. If set, the campaign stays approved but hidden until this date, then opens automatically."
              />
            </FloatingCard>

            <View ref={(node) => { sectionRefs.current.delivery = node; }} style={{ gap: 10 }}>
              <Text style={styles.sectionOutside}>Delivery</Text>
              <TouchableOpacity
                onPress={() => setDeliveryPreference("COLLECTION")}
                disabled={financialFieldsLocked}
                activeOpacity={0.85}
                accessibilityRole="radio"
                accessibilityLabel="Collection point"
                accessibilityState={{ selected: deliveryPreference === "COLLECTION" }}
              >
                <FloatingCard style={[styles.optionRow, deliveryPreference === "COLLECTION" && styles.optionRowActive]}>
                  <Ionicons name={deliveryPreference === "COLLECTION" ? "radio-button-on" : "radio-button-off"} size={18} color={deliveryPreference === "COLLECTION" ? "#076B51" : "#8AA194"} />
                  <Text style={styles.optionText}>Collection point (default)</Text>
                </FloatingCard>
              </TouchableOpacity>
              {/* M4 (spec §14.2, AT-38): individual delivery has no protected
                  contact/courier integration yet — hard-disabled, not just
                  hinted at, while the backend's global flag is off. There is
                  no creator override: the option is unselectable, and even a
                  bypassed tap would still be rejected server-side. */}
              <TouchableOpacity
                onPress={() => marketConfig?.individualDeliveryEnabled && setDeliveryPreference("DELIVERY")}
                disabled={financialFieldsLocked || !marketConfig?.individualDeliveryEnabled}
                activeOpacity={0.85}
                accessibilityRole="radio"
                accessibilityLabel="Individual delivery, not yet available"
                accessibilityState={{ selected: deliveryPreference === "DELIVERY", disabled: !marketConfig?.individualDeliveryEnabled }}
              >
                <FloatingCard style={[styles.optionRow, deliveryPreference === "DELIVERY" && styles.optionRowActive, !marketConfig?.individualDeliveryEnabled && styles.optionRowDisabled]}>
                  <Ionicons name={deliveryPreference === "DELIVERY" ? "radio-button-on" : "radio-button-off"} size={18} color={!marketConfig?.individualDeliveryEnabled ? "#C7CFC9" : deliveryPreference === "DELIVERY" ? "#076B51" : "#8AA194"} />
                  <Text style={[styles.optionText, !marketConfig?.individualDeliveryEnabled && styles.optionTextDisabled]}>Individual delivery — not available yet</Text>
                </FloatingCard>
              </TouchableOpacity>
              <Text style={styles.fieldHint}>Collection point keeps participant addresses out of this — the safer default. Individual delivery needs a protected courier connection that isn't live yet, so it can't be selected.</Text>

              {deliveryPreference === "COLLECTION" ? (
                <FloatingCard style={{ gap: 10 }}>
                  <Text style={styles.label}>Collection point address</Text>
                  <Text style={styles.fieldHint}>Shown to every buyer once this campaign is live.</Text>
                  <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="Address line 1" placeholderTextColor="#8AA194" value={collectionAddressLine1} onChangeText={setCollectionAddressLine1} accessibilityLabel="Collection address line 1" />
                  <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="Address line 2 (optional)" placeholderTextColor="#8AA194" value={collectionAddressLine2} onChangeText={setCollectionAddressLine2} accessibilityLabel="Collection address line 2" />
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="City" placeholderTextColor="#8AA194" value={collectionCity} onChangeText={setCollectionCity} accessibilityLabel="Collection city" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="Postcode" placeholderTextColor="#8AA194" value={collectionPostcode} onChangeText={setCollectionPostcode} autoCapitalize="characters" accessibilityLabel="Collection postcode" />
                    </View>
                  </View>
                </FloatingCard>
              ) : deliveryPreference === "DELIVERY" ? (
                <FloatingCard style={{ gap: 10 }}>
                  <Text style={styles.label}>Delivery coverage areas</Text>
                  <Text style={styles.fieldHint}>Postcode areas this campaign can deliver to, comma-separated (e.g. SW1, E14). A buyer's address must match one of these.</Text>
                  <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder="SW1, E14, NW3" placeholderTextColor="#8AA194" value={deliveryCoverageAreasText} onChangeText={setDeliveryCoverageAreasText} accessibilityLabel="Delivery coverage areas" autoCapitalize="characters" />
                  <Text style={styles.label}>Delivery fee</Text>
                  <Text style={styles.fieldHint}>Charged once per pledge, on top of Eki's service fee — never included inside it. Enter 0 for free delivery.</Text>
                  <TextInput style={styles.input} editable={!financialFieldsLocked} placeholder={`0.00 ${currency}`} placeholderTextColor="#8AA194" value={deliveryFeeAmount} onChangeText={setDeliveryFeeAmount} keyboardType="decimal-pad" accessibilityLabel="Delivery fee" />

                  {fulfilmentOwner === "SUPPLIER" ? (
                    <>
                      <Text style={styles.label}>Delivery arrangement</Text>
                      <Text style={styles.fieldHint}>Who is responsible for getting orders to buyers? This determines who can see a buyer's delivery address.</Text>
                      {([
                        ["ORGANISER", "I deliver / coordinate delivery"],
                        ["SUPPLIER", "The supplier delivers to buyers"],
                        ["SHARED", "Shared between us"],
                      ] as const).map(([value, label]) => (
                        <TouchableOpacity
                          key={value}
                          onPress={() => setDeliveryResponsibility(value)}
                          disabled={financialFieldsLocked}
                          activeOpacity={0.85}
                          accessibilityRole="radio"
                          accessibilityLabel={label}
                          accessibilityState={{ selected: deliveryResponsibility === value }}
                        >
                          <FloatingCard style={[styles.optionRow, deliveryResponsibility === value && styles.optionRowActive]}>
                            <Ionicons name={deliveryResponsibility === value ? "radio-button-on" : "radio-button-off"} size={18} color={deliveryResponsibility === value ? "#076B51" : "#8AA194"} />
                            <Text style={styles.optionText}>{label}</Text>
                          </FloatingCard>
                        </TouchableOpacity>
                      ))}
                    </>
                  ) : null}
                </FloatingCard>
              ) : null}
            </View>
            </>
            ) : null}

            {/* Shown for a brand-new campaign AND for a reopened draft — the
                backend keeps the supply step editable while a campaign is
                still DRAFT/CHANGES_REQUIRED (update() only blocks it once
                live), so hiding it on reopen made "continue at Fulfilment"
                impossible for anyone who saved before choosing. */}
            {!isEdit || isDraftLike ? (
              <View ref={(node) => { sectionRefs.current.fulfilment = node; }} style={{ gap: 10 }}>
                <Text style={styles.sectionOutside}>Fulfilment</Text>
                <TouchableOpacity
                  onPress={() => setFulfilmentOwner("SELF")}
                  activeOpacity={0.85}
                  accessibilityRole="radio"
                  accessibilityLabel="I will supply this Community Buy"
                  accessibilityState={{ selected: fulfilmentOwner === "SELF" }}
                >
                  <FloatingCard style={[styles.optionRow, fulfilmentOwner === "SELF" && styles.optionRowActive]}>
                    <Ionicons name={fulfilmentOwner === "SELF" ? "radio-button-on" : "radio-button-off"} size={18} color={fulfilmentOwner === "SELF" ? "#076B51" : "#8AA194"} />
                    <Text style={styles.optionText}>I will supply this Community Buy</Text>
                  </FloatingCard>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setFulfilmentOwner("SUPPLIER")}
                  activeOpacity={0.85}
                  accessibilityRole="radio"
                  accessibilityLabel="Use a verified Eki supplier"
                  accessibilityState={{ selected: fulfilmentOwner === "SUPPLIER" }}
                >
                  <FloatingCard style={[styles.optionRow, fulfilmentOwner === "SUPPLIER" && styles.optionRowActive]}>
                    <Ionicons name={fulfilmentOwner === "SUPPLIER" ? "radio-button-on" : "radio-button-off"} size={18} color={fulfilmentOwner === "SUPPLIER" ? "#076B51" : "#8AA194"} />
                    <Text style={styles.optionText}>Use a verified Eki supplier</Text>
                  </FloatingCard>
                </TouchableOpacity>
                <Text style={styles.fieldHint}>
                  {fulfilmentOwner === "SELF"
                    ? "Your own stock, or an outside supplier you arrange and pay privately. You're responsible for getting shares to participants."
                    : "Optional — a supplier can accept or decline, but this campaign can still be submitted and go live either way."}
                </Text>

                {fulfilmentOwner === "SUPPLIER" ? (
                  <>
                    {suppliers.length === 0 ? (
                      <Text style={styles.emptyText}>No approved suppliers in {countryDisplayName(country)} yet.</Text>
                    ) : (
                      <View style={{ gap: 8 }}>
                        {suppliers.map((s) => (
                          <TouchableOpacity
                            key={s.id}
                            onPress={() => setSupplierAccountId(s.id)}
                            activeOpacity={0.85}
                            accessibilityRole="radio"
                            accessibilityLabel={s.displayName ?? "Supplier"}
                            accessibilityState={{ selected: supplierAccountId === s.id }}
                          >
                            <FloatingCard style={[styles.optionRow, supplierAccountId === s.id && styles.optionRowActive]}>
                              <Ionicons name={supplierAccountId === s.id ? "radio-button-on" : "radio-button-off"} size={18} color={supplierAccountId === s.id ? "#076B51" : "#8AA194"} />
                              <Text style={styles.optionText}>{s.displayName ?? "Supplier"}</Text>
                            </FloatingCard>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                    {/* Workstream 3 — the third supply route (mandate item 7):
                        invite someone by email, no Eki account required.
                        Only meaningful once a campaign exists to invite them to. */}
                    {isEdit && campaign ? (
                      <View style={{ gap: 8, marginTop: 4 }}>
                        <Text style={styles.label}>Or invite a supplier by email</Text>
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <TextInput
                            style={[styles.input, { flex: 1 }]}
                            placeholder="supplier@example.com"
                            placeholderTextColor="#8AA194"
                            value={inviteEmail}
                            onChangeText={setInviteEmail}
                            autoCapitalize="none"
                            keyboardType="email-address"
                            accessibilityLabel="Supplier email to invite"
                          />
                          <TouchableOpacity
                            onPress={() => void handleSendInvitation()}
                            disabled={inviting}
                            activeOpacity={0.88}
                            style={[styles.secondaryBtn, { marginTop: 0, paddingHorizontal: 16 }]}
                            accessibilityRole="button"
                            accessibilityLabel="Send invitation"
                            accessibilityState={{ busy: inviting, disabled: inviting }}
                          >
                            {inviting ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Invite</Text>}
                          </TouchableOpacity>
                        </View>
                        {inviteError ? <Text style={styles.fieldHint}>{inviteError}</Text> : null}
                        {invitations.length > 0 ? (
                          <View style={{ gap: 6 }}>
                            {invitations.map((inv) => (
                              <FloatingCard key={inv.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.optionText}>{inv.email}</Text>
                                  <Text style={styles.fieldHint}>{inv.status}{inv.declineReason ? `: ${inv.declineReason}` : ""}</Text>
                                </View>
                                {inv.status === "PENDING" ? (
                                  <TouchableOpacity onPress={() => void handleRevokeInvitation(inv.id)} accessibilityRole="button" accessibilityLabel="Revoke invitation">
                                    <Text style={styles.linkText}>Revoke</Text>
                                  </TouchableOpacity>
                                ) : null}
                              </FloatingCard>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </>
                ) : null}
              </View>
            ) : null}

            {showTabs && activeTab === "supplier" && campaign ? (
              <View style={{ gap: 14 }}>
                <View>
                  <Text style={styles.sectionOutside}>Supplier</Text>
                  <FloatingCard style={{ gap: 8 }}>
                    {campaign.fulfilmentOwner === "SELF" ? (
                      <Text style={styles.outcomeHint}>This campaign is self-fulfilled — you are responsible for getting shares to participants yourself.</Text>
                    ) : (
                      <>
                        <View style={styles.previewRow}>
                          <Text style={styles.fieldHint}>Supplier</Text>
                          <Text style={styles.previewValue}>{campaign.supplier?.vendor?.storeName ?? campaign.supplierAccount?.user?.name ?? "Awaiting response"}</Text>
                        </View>
                        <View style={styles.previewRow}>
                          <Text style={styles.fieldHint}>Status</Text>
                          <Text style={styles.previewValue}>
                            {campaign.supplierCommitted ? "Accepted" : campaign.supplierDeclinedAt ? "Declined" : "Invited — awaiting response"}
                          </Text>
                        </View>
                        {campaign.supplierDeclinedAt && campaign.supplierDeclineReason ? (
                          <Text style={styles.fieldHint}>Reason: {campaign.supplierDeclineReason}</Text>
                        ) : null}
                      </>
                    )}
                  </FloatingCard>
                </View>

                {campaign.fulfilmentOwner === "SUPPLIER" && supplierProposals.length > 0 ? (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.sectionOutside}>Supplier's proposed changes</Text>
                    {supplierProposals.map((p) => {
                      const isPending = p.status === "AWAITING_ORGANISER";
                      const busy = proposalDecisionBusy === p.id;
                      return (
                        <FloatingCard key={p.id} style={{ gap: 8 }}>
                          <View style={styles.previewRow}>
                            <StatusPill label={SUPPLIER_PROPOSAL_STATUS_LABELS[p.status]} tone={SUPPLIER_PROPOSAL_STATUS_TONE[p.status]} />
                          </View>
                          {p.proposedWholesaleAmountMinor != null ? (
                            <View style={styles.previewRow}><Text style={styles.fieldHint}>Wholesale amount</Text><Text style={styles.previewValue}>{formatDisplayMoney(p.proposedWholesaleAmountMinor / 100, currency, selectedCurrency)}</Text></View>
                          ) : null}
                          {p.proposedMaximumShares != null ? (
                            <View style={styles.previewRow}><Text style={styles.fieldHint}>Maximum shares</Text><Text style={styles.previewValue}>{p.proposedMaximumShares}</Text></View>
                          ) : null}
                          {p.proposedReadyByDate ? (
                            <View style={styles.previewRow}><Text style={styles.fieldHint}>Ready by</Text><Text style={styles.previewValue}>{new Date(p.proposedReadyByDate).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</Text></View>
                          ) : null}
                          <Text style={styles.fieldHint}>"{p.message}"</Text>
                          {isPending ? (
                            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                              <TouchableOpacity
                                onPress={() => void handleRejectProposal(p.id)}
                                disabled={busy}
                                activeOpacity={0.85}
                                style={[styles.secondaryBtn, { flex: 1, marginTop: 0 }]}
                                accessibilityRole="button"
                                accessibilityLabel="Decline proposal"
                                accessibilityState={{ busy, disabled: busy }}
                              >
                                <Text style={styles.secondaryBtnText}>Decline</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => void handleAcceptProposal(p.id)}
                                disabled={busy}
                                activeOpacity={0.88}
                                style={[styles.primaryBtnInline, { flex: 1 }]}
                                accessibilityRole="button"
                                accessibilityLabel="Accept proposal"
                                accessibilityState={{ busy, disabled: busy }}
                              >
                                {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.fulfilBtnText}>Accept</Text>}
                              </TouchableOpacity>
                            </View>
                          ) : null}
                        </FloatingCard>
                      );
                    })}
                  </View>
                ) : null}

                {campaign.fulfilmentOwner === "SUPPLIER" ? (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.label}>Invite another supplier by email</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        placeholder="supplier@example.com"
                        placeholderTextColor="#8AA194"
                        value={inviteEmail}
                        onChangeText={setInviteEmail}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        accessibilityLabel="Supplier email to invite"
                      />
                      <TouchableOpacity
                        onPress={() => void handleSendInvitation()}
                        disabled={inviting}
                        activeOpacity={0.88}
                        style={[styles.secondaryBtn, { marginTop: 0, paddingHorizontal: 16 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Send invitation"
                        accessibilityState={{ busy: inviting, disabled: inviting }}
                      >
                        {inviting ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Invite</Text>}
                      </TouchableOpacity>
                    </View>
                    {inviteError ? <Text style={styles.fieldHint}>{inviteError}</Text> : null}
                    {invitations.length > 0 ? (
                      <View style={{ gap: 6 }}>
                        {invitations.map((inv) => (
                          <FloatingCard key={inv.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.optionText}>{inv.email}</Text>
                              <Text style={styles.fieldHint}>{inv.status}{inv.declineReason ? `: ${inv.declineReason}` : ""}</Text>
                            </View>
                            {inv.status === "PENDING" ? (
                              <TouchableOpacity onPress={() => void handleRevokeInvitation(inv.id)} accessibilityRole="button" accessibilityLabel="Revoke invitation">
                                <Text style={styles.linkText}>Revoke</Text>
                              </TouchableOpacity>
                            ) : null}
                          </FloatingCard>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            {isEdit && campaign?.supplierDeclinedAt && (!showTabs || activeTab === "supplier") ? (
              <View>
                <Text style={styles.sectionOutside}>Choose a new supplier</Text>
                <FloatingCard style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                    <Ionicons name="close-circle-outline" size={18} color="#D6552F" />
                    <Text style={styles.noticeText}>
                      The supplier declined this campaign{campaign.supplierDeclineReason ? `: ${campaign.supplierDeclineReason}` : ""}. Choose a different supplier to continue.
                    </Text>
                  </View>
                  {suppliers.length === 0 ? (
                    <Text style={styles.emptyText}>No other approved suppliers in {countryDisplayName(country)} yet.</Text>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {suppliers.filter((s) => s.id !== campaign.supplierAccountId).map((s) => (
                        <TouchableOpacity
                          key={s.id}
                          onPress={() => void handleReassignSupplier(s.id)}
                          disabled={reassigning}
                          activeOpacity={0.85}
                          accessibilityRole="button"
                          accessibilityLabel={`Reassign to ${s.displayName ?? "Supplier"}`}
                          accessibilityState={{ busy: reassigning, disabled: reassigning }}
                        >
                          <FloatingCard style={styles.optionRow}>
                            {reassigning ? <ActivityIndicator size="small" color="#076B51" /> : <Ionicons name="radio-button-off" size={18} color="#8AA194" />}
                            <Text style={styles.optionText}>{s.displayName ?? "Supplier"}</Text>
                          </FloatingCard>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </FloatingCard>
              </View>
            ) : null}

            {isEdit && (!showTabs || activeTab === "buyers") ? (
              <View>
                <Text style={styles.sectionOutside}>Participants ({participants.length})</Text>
                {participants.length > 0 ? (
                  <TextInput
                    style={styles.input}
                    placeholder="Search participants"
                    placeholderTextColor="#8AA194"
                    value={participantSearch}
                    onChangeText={setParticipantSearch}
                    accessibilityLabel="Search participants"
                  />
                ) : null}
                {participants.length > 0 ? (
                  <FloatingCard style={{ padding: 0, overflow: "hidden" }}>
                    {participants.filter((p) => !participantSearch.trim() || (p.name ?? "Participant").toLowerCase().includes(participantSearch.trim().toLowerCase())).map((p, index) => (
                      <View key={p.userId} style={[styles.participantRow, index > 0 && styles.participantRowBorder]}>
                        {/* M4 (AT-44): name is omitted for a self-supply campaign — the organiser gets only fulfilment-necessary data, same as a third-party supplier's masked manifest. */}
                        <Text style={styles.optionText}>{p.name ?? "Participant"}{p.isOrganiser ? " (you)" : ""}</Text>
                        {p.contributionStatus ? <Text style={styles.fieldHint}>{p.contributionStatus}</Text> : null}
                        <Text style={styles.fieldHint}>{p.totalQuantity} share{p.totalQuantity === 1 ? "" : "s"} · {formatDisplayMoney(p.totalPaid / 100, currency, selectedCurrency)}</Text>
                        {/* Phase 3 — present only for a DELIVERY campaign, only for this campaign's owning organiser. */}
                        {p.deliveryAddress ? (
                          <Text style={styles.fieldHint}>
                            {p.deliveryAddress.recipientName ?? "—"} · {[p.deliveryAddress.addressLine1, p.deliveryAddress.addressLine2, p.deliveryAddress.city, p.deliveryAddress.postcode].filter(Boolean).join(", ")}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </FloatingCard>
                ) : (
                  <FloatingCard><Text style={styles.emptyText}>No participants yet.</Text></FloatingCard>
                )}
                {participants.length > 0 && campaign && UPDATE_POSTABLE_STATUSES.includes(campaign.status) ? (
                  <TouchableOpacity onPress={() => setActiveTab("updates")} activeOpacity={0.88} style={styles.secondaryBtn} accessibilityRole="button" accessibilityLabel="Message participants">
                    <Text style={styles.secondaryBtnText}>Message participants</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {isEdit && campaign && UPDATE_POSTABLE_STATUSES.includes(campaign.status) && (!showTabs || activeTab === "updates") ? (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={styles.sectionOutside}>Campaign updates</Text>
                  <TouchableOpacity
                    onPress={() => setShowUpdateForm((v) => !v)}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={showUpdateForm ? "Cancel" : "Post an update"}
                    accessibilityState={{ expanded: showUpdateForm }}
                  >
                    <Text style={styles.linkText}>{showUpdateForm ? "Cancel" : "Post an update"}</Text>
                  </TouchableOpacity>
                </View>

                {showUpdateForm ? (
                  <FloatingCard style={{ gap: 8 }}>
                    <Text style={styles.label}>Title</Text>
                    <TextInput style={styles.input} placeholder="e.g. Shipping this week" placeholderTextColor="#8AA194" value={updateTitleInput} onChangeText={setUpdateTitleInput} maxLength={140} accessibilityLabel="Update title" />
                    <Text style={styles.label}>Message</Text>
                    <TextInput style={[styles.input, styles.inputMultiline]} placeholder="What do participants need to know?" placeholderTextColor="#8AA194" value={updateMessageInput} onChangeText={setUpdateMessageInput} multiline maxLength={2000} accessibilityLabel="Update message" />
                    <Text style={styles.outcomeHint}>Every participant is notified. This is for messages only — it can never change price, minimum, goal or maximum.</Text>
                    <TouchableOpacity
                      onPress={() => void handlePostUpdate()}
                      disabled={postingUpdate}
                      activeOpacity={0.88}
                      style={styles.primaryBtnInline}
                      accessibilityRole="button"
                      accessibilityLabel="Post update"
                      accessibilityState={{ busy: postingUpdate, disabled: postingUpdate }}
                    >
                      {postingUpdate ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.fulfilBtnText}>Post update</Text>}
                    </TouchableOpacity>
                  </FloatingCard>
                ) : null}

                {updates.length > 0 ? (
                  <View style={{ gap: 8 }}>
                    {updates.map((u) => (
                      <FloatingCard key={u.id} style={{ gap: 3 }}>
                        <Text style={styles.updateTitle}>{u.title}</Text>
                        {u.body ? <Text style={styles.fieldHint}>{u.body}</Text> : null}
                        <Text style={styles.updateDate}>{formatDateTime(u.createdAt)}</Text>
                      </FloatingCard>
                    ))}
                  </View>
                ) : !showUpdateForm ? (
                  <Text style={styles.fieldHint}>No updates posted yet.</Text>
                ) : null}
              </View>
            ) : null}

            {showTabs && activeTab === "payments" ? (
              <View>
                <Text style={styles.sectionOutside}>Payments</Text>
                {organiserPayout ? (
                  <FloatingCard style={{ gap: 8 }}>
                    <View style={styles.previewRow}><Text style={styles.fieldHint}>Status</Text><Text style={styles.previewValue}>{ORGANISER_PAYOUT_STATUS_LABEL[organiserPayout.status]}</Text></View>
                    <View style={styles.previewRow}><Text style={styles.fieldHint}>Gross proceeds</Text><Text style={styles.previewValue}>{formatDisplayMoney(organiserPayout.amount / 100, organiserPayout.currency, selectedCurrency)}</Text></View>
                    {organiserPayout.commissionAmount != null ? (
                      <View style={styles.previewRow}><Text style={styles.fieldHint}>Eki organiser commission</Text><Text style={styles.previewValue}>-{formatDisplayMoney(organiserPayout.commissionAmount / 100, organiserPayout.currency, selectedCurrency)}</Text></View>
                    ) : null}
                    {organiserPayout.netAmount != null ? (
                      <View style={[styles.previewRow, styles.payoutTotalRow]}><Text style={styles.rescueSectionLabel}>Net payout</Text><Text style={styles.feeValue}>{formatDisplayMoney(organiserPayout.netAmount / 100, organiserPayout.currency, selectedCurrency)}</Text></View>
                    ) : (
                      <Text style={styles.fieldHint}>Your commission and net payout are calculated when this campaign is released for settlement.</Text>
                    )}
                    {organiserPayout.holdReason ? <Text style={[styles.fieldHint, { color: "#D6552F" }]}>{organiserPayout.holdReason}</Text> : null}
                  </FloatingCard>
                ) : (
                  <FloatingCard><Text style={styles.emptyText}>No payout record yet — this appears once the campaign succeeds.</Text></FloatingCard>
                )}
                <TouchableOpacity
                  onPress={() => router.push("/(buyer)/community-buy-organiser-payouts" as any)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Manage Stripe Connect payout setup"
                >
                  <FloatingCard style={[styles.optionRow, { marginTop: 10 }]}>
                    <Ionicons name="card-outline" size={16} color="#076B51" />
                    <Text style={styles.optionText}>Manage Stripe Connect payout setup</Text>
                    <Ionicons name="chevron-forward" size={16} color="#8AA194" style={{ marginLeft: "auto" }} />
                  </FloatingCard>
                </TouchableOpacity>
              </View>
            ) : null}

            {(!showTabs || activeTab === "overview") ? (
            <>
            {!isLocked ? (
              <PrimaryButton label={isEdit ? "Save changes" : "Create campaign"} onPress={() => void handleSave()} loading={saving} />
            ) : null}

            {campaign && ["DRAFT", "CHANGES_REQUIRED"].includes(campaign.status) ? (
              <View style={{ gap: 12 }}>
                <View>
                  <Text style={styles.sectionOutside}>Review before you submit</Text>
                  <FloatingCard style={{ gap: 8 }}>
                    <View style={styles.previewRow}>
                      <Text style={styles.fieldHint}>Fulfilment</Text>
                      <Text style={styles.previewValue}>
                        {campaign.fulfilmentOwner === "SELF"
                          ? "You (self-fulfilled)"
                          : campaign.supplierCommitted
                            ? (suppliers.find((s) => s.id === supplierAccountId)?.displayName ?? campaign.supplier?.vendor?.storeName ?? "Confirmed supplier")
                            : campaign.supplierDeclinedAt
                              ? "Supplier declined — choose a new one below, or submit as-is"
                              : "Supplier invited — awaiting response"}
                      </Text>
                    </View>
                    <View style={styles.previewRow}><Text style={styles.fieldHint}>Participant price per share</Text><Text style={styles.previewValue}>{formatDisplayMoney(Number(pricePerShare) || 0, currency, selectedCurrency)} / share</Text></View>
                    <View style={styles.previewRow}><Text style={styles.fieldHint}>Minimum, goal and maximum</Text><Text style={styles.previewValue}>{minimumShares || "—"} / {goalShares || "—"} / {maximumShares || "—"}</Text></View>
                    {perBuyerMinShares || perBuyerMaxShares ? (
                      <View style={styles.previewRow}><Text style={styles.fieldHint}>Per-buyer limit</Text><Text style={styles.previewValue}>{perBuyerMinShares || "—"} – {perBuyerMaxShares || "—"}</Text></View>
                    ) : null}
                    <View style={styles.previewRow}><Text style={styles.fieldHint}>Deadline</Text><Text style={styles.previewValue}>{deadline || "—"}</Text></View>
                    {scheduledOpenAt ? (
                      <View style={styles.previewRow}><Text style={styles.fieldHint}>Scheduled opening</Text><Text style={styles.previewValue}>{scheduledOpenAt}</Text></View>
                    ) : null}
                    <View style={styles.previewRow}><Text style={styles.fieldHint}>Eki's fee</Text><Text style={styles.previewValue}>{marketConfig?.communityBuyFeeBps != null ? `${(marketConfig.communityBuyFeeBps / 100).toFixed(2)}%` : "Not yet configured"}</Text></View>
                    {deliveryPreference === "DELIVERY" ? (
                      <View style={styles.previewRow}><Text style={styles.fieldHint}>Delivery fee</Text><Text style={styles.previewValue}>{deliveryFeeAmount.trim() ? formatDisplayMoney(Number(deliveryFeeAmount) || 0, currency, selectedCurrency) : "Not yet set"}</Text></View>
                    ) : null}
                    {campaign.fulfilmentOwner === "SUPPLIER" && !campaign.supplierCommitted ? (
                      <Text style={styles.outcomeHint}>Your supplier hasn't responded yet — that's fine, you can submit for review now. They can still accept or decline later, even after this campaign goes live.</Text>
                    ) : null}
                    <Text style={styles.outcomeHint}>Once submitted, an admin reviews this campaign. If changes are needed, you'll see the exact reason and can resubmit.</Text>
                  </FloatingCard>
                </View>
                {submitMissing && submitMissing.length > 0 ? (
                  <FloatingCard style={styles.noticeCard}>
                    <Ionicons name="alert-circle-outline" size={18} color="#B48A00" />
                    <Text style={styles.noticeText}>
                      Still needed before this can be submitted: {submitMissing.map((m) => MISSING_FIELD_LABELS[m] ?? m).join(", ")}
                    </Text>
                  </FloatingCard>
                ) : null}
                <TouchableOpacity
                  onPress={handleSubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                  style={styles.secondaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Submit for review"
                  accessibilityState={{ busy: submitting, disabled: submitting }}
                >
                  {submitting ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Submit for review</Text>}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleDeleteDraft}
                  disabled={deletingDraft || saving || submitting}
                  activeOpacity={0.85}
                  style={styles.deleteDraftBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Delete this draft"
                  accessibilityState={{ busy: deletingDraft, disabled: deletingDraft || saving || submitting }}
                >
                  {deletingDraft ? <ActivityIndicator size="small" color="#D6552F" /> : <Ionicons name="trash-outline" size={16} color="#D6552F" />}
                  <Text style={styles.deleteDraftText}>{deletingDraft ? "Deleting draft" : "Delete draft"}</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {campaign?.status === "CANCELLATION_UNDER_REVIEW" ? (
              <FloatingCard style={styles.noticeCard}>
                <Ionicons name="alert-circle-outline" size={18} color="#B48A00" />
                <Text style={styles.noticeText}>
                  Your request to cancel this campaign is under review. Funds already collected are being kept safe while Eki decides — you'll be notified either way.
                </Text>
              </FloatingCard>
            ) : null}

            {campaign?.status === "APPROVED" ? (
              <TouchableOpacity
                onPress={handlePublish}
                disabled={publishing}
                activeOpacity={0.85}
                style={styles.secondaryBtn}
                accessibilityRole="button"
                accessibilityLabel="Publish campaign"
                accessibilityState={{ busy: publishing, disabled: publishing }}
              >
                {publishing ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Publish campaign</Text>}
              </TouchableOpacity>
            ) : null}

            {campaign && (campaign.status === "LIVE" || campaign.status === "PAUSED") ? (
              <View style={{ gap: 10 }}>
                <TouchableOpacity
                  onPress={() => void handlePauseResume()}
                  disabled={pauseResumeBusy}
                  activeOpacity={0.85}
                  style={styles.secondaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel={campaign.status === "LIVE" ? "Pause campaign" : "Resume campaign"}
                  accessibilityState={{ busy: pauseResumeBusy, disabled: pauseResumeBusy }}
                >
                  {pauseResumeBusy ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>{campaign.status === "LIVE" ? "Pause campaign" : "Resume campaign"}</Text>}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setShowChangeRequestForm((v) => !v)}
                  activeOpacity={0.85}
                  style={styles.secondaryBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Request a change"
                  accessibilityState={{ expanded: showChangeRequestForm }}
                >
                  <Text style={styles.secondaryBtnText}>Request a change</Text>
                </TouchableOpacity>
                {showChangeRequestForm ? (
                  <View style={styles.extensionForm}>
                    <Text style={styles.label}>What would you like to change?</Text>
                    <TextInput
                      style={[styles.input, styles.inputMultiline]}
                      placeholder="Describe the change you're requesting"
                      placeholderTextColor="#8AA194"
                      value={changeRequestText}
                      onChangeText={setChangeRequestText}
                      multiline
                      accessibilityLabel="Describe the change you're requesting"
                    />
                    <Text style={styles.outcomeHint}>Eki reviews every request — this doesn't change your campaign automatically.</Text>
                    <TouchableOpacity
                      onPress={() => void handleRequestChange()}
                      disabled={changeRequestBusy}
                      activeOpacity={0.88}
                      style={styles.secondaryBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Send request"
                      accessibilityState={{ busy: changeRequestBusy, disabled: changeRequestBusy }}
                    >
                      {changeRequestBusy ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.secondaryBtnText}>Send request</Text>}
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Phase 4 (cancellation under review) — reachable both before
                and after a campaign succeeds; the backend alone decides
                whether this needs admin review (funds already captured) or
                resolves immediately. */}
            {campaign && ["LIVE", "PAUSED", "RESCUE_WINDOW", "FULFILLING", "SUCCEEDED"].includes(campaign.status) ? (
              <View style={{ gap: 10 }}>
                <TouchableOpacity
                  onPress={() => setShowCancellationForm((v) => !v)}
                  activeOpacity={0.85}
                  style={styles.cancelBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Request cancellation"
                  accessibilityState={{ expanded: showCancellationForm }}
                >
                  <Text style={styles.cancelBtnText}>Request cancellation</Text>
                </TouchableOpacity>
                {showCancellationForm ? (
                  <View style={styles.extensionForm}>
                    <Text style={styles.label}>Why do you want to cancel this campaign?</Text>
                    <TextInput
                      style={[styles.input, styles.inputMultiline]}
                      placeholder="Explain why this campaign should be cancelled"
                      placeholderTextColor="#8AA194"
                      value={cancellationReason}
                      onChangeText={setCancellationReason}
                      multiline
                      accessibilityLabel="Reason for cancellation"
                    />
                    <Text style={styles.outcomeHint}>
                      If no participant has been charged yet, this cancels the campaign immediately. If funds have already been captured, Eki reviews the request before anything happens — no one is refunded or paid out without that review.
                    </Text>
                    <TouchableOpacity
                      onPress={() => void handleRequestCancellation()}
                      disabled={cancellationBusy}
                      activeOpacity={0.88}
                      style={styles.cancelBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Confirm cancellation request"
                      accessibilityState={{ busy: cancellationBusy, disabled: cancellationBusy }}
                    >
                      {cancellationBusy ? <ActivityIndicator size="small" color="#D6552F" /> : <Text style={styles.cancelBtnText}>Confirm cancellation request</Text>}
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ) : null}
            </>
            ) : null}
          </View>
        </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerIconBtn: { width: 38, height: 38, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  tabBar: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: "#EEF2EF", backgroundColor: "#FFFFFF" },
  tabBarRow: { flexDirection: "row", paddingHorizontal: 16, gap: 4 },
  tabItem: { paddingVertical: 12, paddingHorizontal: 10, borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabItemActive: { borderBottomColor: "#076B51" },
  tabLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#8AA194" },
  tabLabelActive: { color: "#076B51" },
  payoutTotalRow: { borderTopWidth: 1, borderTopColor: "#F0F0F0", paddingTop: 8, marginTop: 2 },
  thresholdGroup: { gap: 14 },
  thresholdRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  thresholdDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  outcomeExplainerCard: { gap: 4, backgroundColor: "#F4F6F5" },
  outcomeExplainerTitle: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#12221A", marginBottom: 2 },
  outcomeExplainerText: { fontSize: 11, fontFamily: "Inter_400Regular", color: "#4A5A52", lineHeight: 16 },
  feeCard: { gap: 4 },
  feeValue: { fontSize: 18, fontFamily: "Inter_700Bold", color: "#151E1B" },
  previewRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  previewValue: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#151E1B", textAlign: "right" },
  noticeCard: { flexDirection: "row", gap: 8, backgroundColor: "rgba(255,197,0,0.14)" },
  noticeText: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: "#151E1B", lineHeight: 17 },
  outcomeTitle: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#151E1B" },
  outcomeRow: { flexDirection: "row", justifyContent: "space-between" },
  outcomeLabel: { fontSize: 13, fontFamily: "Inter_400Regular", color: "#6A7B72" },
  outcomeValue: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#151E1B" },
  outcomeHint: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: "#6A7B72", lineHeight: 17 },
  decisionRow: { flexDirection: "row", gap: 8 },
  addRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  addRowText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#076B51" },
  fulfilBtn: { flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  fulfilBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  cancelBtn: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: "#D6552F", alignItems: "center", justifyContent: "center" },
  cancelBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#D6552F" },
  label: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#516A60", marginBottom: 8 },
  fieldHint: { fontSize: 11, fontFamily: "Inter_400Regular", color: "#8AA194", marginTop: 4 },
  rescueSectionLabel: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#151E1B" },
  quantityRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  quantityInput: { width: 70, backgroundColor: "#F4F6F5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15, fontFamily: "Inter_700Bold", color: "#151E1B", textAlign: "center" },
  extensionForm: { gap: 6, borderTopWidth: 1, borderTopColor: "#F0F0F0", paddingTop: 10 },
  checkboxRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 6 },
  checkboxText: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: "#151E1B", lineHeight: 17 },
  input: { backgroundColor: "#F4F6F5", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontFamily: "Inter_400Regular", color: "#151E1B" },
  inputMultiline: { minHeight: 70, textAlignVertical: "top" },
  sectionOutside: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#12221A", marginBottom: 10 },
  resumeHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  resumeTitle: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#12221A" },
  resumeSteps: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  resumeStep: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: "#F4F6F5", borderWidth: 1, borderColor: "transparent" },
  resumeStepDone: { backgroundColor: "#EFF7F3", borderColor: "#CFE6DB" },
  resumeStepText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#6A7B72" },
  resumeStepTextDone: { color: "#076B51" },
  deleteDraftBtn: { minHeight: 46, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#F2D7D7", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  deleteDraftText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#D6552F" },
  linkText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#076B51" },
  updateTitle: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#151E1B" },
  updateDate: { fontSize: 11, fontFamily: "Inter_400Regular", color: "#8AA194", marginTop: 2 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", color: "#6A7B72" },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "transparent" },
  optionRowActive: { borderColor: "#076B51" },
  optionRowDisabled: { opacity: 0.5 },
  optionText: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#151E1B" },
  optionTextDisabled: { color: "#8AA194" },
  participantRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, gap: 8 },
  participantRowBorder: { borderTopWidth: 1, borderTopColor: "#F0F0F0" },
  primaryBtnInline: { minHeight: 48, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  secondaryBtn: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: "#076B51", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  secondaryBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#076B51" },
});

export default function CommunityBuyOrganiserCampaignScreen() {
  return (
    <InterScope value={true}>
      <CommunityBuyOrganiserCampaignScreenInner />
    </InterScope>
  );
}
