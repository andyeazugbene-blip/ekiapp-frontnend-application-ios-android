// The three issues the client's production team reported on 9 December 2026,
// end to end as a demo vendor and demo buyer: the Egusi Soup Bundle on the
// storefront, the COMEBACK10 code at checkout, and a Foodstuff Subscription
// with demo payment. Extended on 15 December with a Community Buy pledge and
// triggered reminders, the rest of the client's recording list. Local verification database and a Stripe test key only.
const path = require("path");
const BACKEND = process.env.EKI_BACKEND_DIR || path.resolve(__dirname, "../../../../ekiapp-backend-main");
const req = (m) => require(path.join(BACKEND, "node_modules", m));
if (!/localhost:5544\/eki_verify/.test(process.env.DATABASE_URL || "")) throw new Error("Refusing to run: not the local verification database");
req("dotenv").config({ path: path.join(BACKEND, ".env") });
if (!(process.env.STRIPE_SECRET_KEY || "").startsWith("sk_test_")) throw new Error("Refusing to run: not a Stripe test key");
const { PrismaClient } = req("@prisma/client");
const jwt = req("jsonwebtoken");
const stripe = req("stripe")(process.env.STRIPE_SECRET_KEY);
const prisma = new PrismaClient();
const API = "http://localhost:4177/api";
const tokenFor = (u) => jwt.sign({ sub: u.id, role: u.role, email: u.email, tv: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: "2h" });
let pass = 0, fail = 0;
function section(name) { console.log("\n" + name); }
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log("  PASS " + name); }
  else { fail += 1; console.log("  FAIL " + name, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600)); }
}
const note = (text) => console.log("    " + text);
async function call(method, url, token, body) {
  const res = await fetch(API + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}
async function stripeEventFor(paymentIntentId, type, since) {
  for (let i = 0; i < 30; i++) {
    const page = await stripe.events.list({ type, created: { gte: since }, limit: 50 });
    const hit = page.data.find((e) => e.data.object.id === paymentIntentId);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}
async function relay(event) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const res = await fetch(API + "/stripe/webhook", { method: "POST", headers: { "Content-Type": "application/json", "stripe-signature": signature }, body: payload });
  return res.status;
}
const stamp = Date.now();
const ADDRESS = "12 Example Street, London";

(async () => {
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "seed_qa_admin@example.com" } });
  const admin = tokenFor(adminUser);
  // Production has Foodstuff Subscriptions on in the UK; the local database may not.
  await prisma.marketConfiguration.updateMany({ where: { countryCode: "GB" }, data: { regularDeliveriesEnabled: true } });

  section("Setup: a demo store and a demo buyer, made through Admin");
  let r = await call("POST", "/admin/demo-environments", admin, { email: `dec9.vendor.${stamp}@example.test`, password: "LocalVerify123!", storeName: `Dec9 Kitchen ${stamp}`, country: "GB", reason: "Client issues 9 Dec" });
  check(`demo environment created [${r.status}]`, r.status === 201, r.body);
  const envId = r.body.id;
  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Client issues 9 Dec" });
  check(`demo environment populated [${r.status}]`, r.status === 200, r.body?.steps?.filter((s) => !s.ok));
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: `dec9.vendor.${stamp}@example.test` }, include: { vendor: true } });
  const vendor = tokenFor(owner);
  const vendorId = owner.vendor.id;
  r = await call("POST", "/admin/users/demo-create", admin, { email: `dec9.buyer.${stamp}@example.test`, password: "LocalVerify123!", name: "Dec9 Demo Buyer", reason: "Client issues 9 Dec", country: "GB" });
  check(`demo buyer created [${r.status}]`, r.status === 201 && r.body.isTest === true, r.body);
  const buyerUser = await prisma.user.findUniqueOrThrow({ where: { id: r.body.userId } });
  const buyer = tokenFor(buyerUser);
  r = await call("POST", "/addresses", buyer, { recipientName: "Dec9 Demo Buyer", line1: "12 Example Street", city: "London", postalCode: "E1 6AN", country: "GB", isDefault: true });
  const addressId = r.body?.id ?? r.body?.address?.id;
  check(`demo buyer has a delivery address [${r.status}]`, r.status === 201 && !!addressId, r.body);
  const realUser = await prisma.user.create({ data: { email: `dec9.real.${stamp}@example.test`, password: "x", name: "Real Buyer", role: "BUYER", country: "United Kingdom" } });
  const real = tokenFor(realUser);
  const products = await prisma.product.findMany({ where: { vendorId, isActive: true, stock: { gt: 5 } }, orderBy: { priceInCents: "desc" } });

  // ─────────────────────── 1. Egusi Soup Bundle ───────────────────────
  section("1. Egusi Soup Bundle: vendor creates it, buyer sees it");
  const bundleProducts = products.slice(0, 4);
  const regular = bundleProducts.reduce((sum, p) => sum + p.priceInCents, 0);
  r = await call("POST", "/bundles/me", vendor, { name: "Egusi Soup Bundle", productIds: bundleProducts.map((p) => p.id), bundlePriceMinor: regular - 600, currency: "gbp" });
  check(`vendor creates the bundle [${r.status}]`, r.status === 201, r.body);
  const bundleId = r.body?.bundle?.id;
  r = await call("GET", "/bundles/me", vendor);
  let mine = (r.body?.items ?? []).find((b) => b.id === bundleId);
  check("vendor sees it is on the storefront for demo buyers", mine?.storefront?.live === true && mine.storefront.audience === "demo", mine?.storefront);
  r = await call("GET", "/promo-codes/deals", buyer);
  check("demo buyer sees Egusi Soup Bundle in deals", (r.body?.bundles ?? []).some((b) => b.id === bundleId), (r.body?.bundles ?? []).map((b) => b.name));
  r = await call("GET", "/promo-codes/deals", real);
  check("a real buyer doesn't see a demo store's bundle", !(r.body?.bundles ?? []).some((b) => b.id === bundleId));
  const stockBefore = bundleProducts[0].stock;
  await prisma.product.update({ where: { id: bundleProducts[0].id }, data: { stock: 0 } });
  r = await call("GET", "/bundles/me", vendor);
  mine = (r.body?.items ?? []).find((b) => b.id === bundleId);
  check("vendor is told why when it drops off", mine?.storefront?.live === false && mine.storefront.reason === `${bundleProducts[0].title} is out of stock`, mine?.storefront);
  r = await call("GET", "/promo-codes/deals", buyer);
  check("and buyers no longer see it", !(r.body?.bundles ?? []).some((b) => b.id === bundleId));
  await prisma.product.update({ where: { id: bundleProducts[0].id }, data: { stock: stockBefore } });
  await prisma.cartItem.deleteMany({ where: { cart: { buyerId: buyerUser.id } } });
  for (const p of bundleProducts) await call("POST", "/cart/items", buyer, { productId: p.id, quantity: 1 });
  const bundleCode = (await prisma.bundle.findUnique({ where: { id: bundleId }, include: { promoCode: true } })).promoCode.code;
  let cart = await call("GET", "/cart", buyer);
  let wallet = await prisma.buyerWallet.findUnique({ where: { buyerId: buyerUser.id } });
  r = await call("POST", "/payments/create-intent", buyer, { cartId: cart.body.cart?.id ?? cart.body.id, deliveryCountry: "United Kingdom", deliveryAddress: ADDRESS, walletAmount: wallet.balance, checkoutCurrency: "GBP", promoCode: bundleCode });
  check(`demo buyer buys the bundle with demo credit [${r.status}]`, r.status === 201, r.body);
  let order = r.body?.orderIds?.[0] ? await prisma.order.findUnique({ where: { id: r.body.orderIds[0] } }) : null;
  check("bundle order is paid with £6.00 off", order?.status === "PAID" && order.subtotalAmount === regular - 600, order && { status: order.status, subtotal: order.subtotalAmount, regular });

  // ─────────────────────────── 2. COMEBACK10 ───────────────────────────
  section("2. COMEBACK10 at checkout");
  r = await call("POST", "/promo-codes/me", vendor, { code: "comeback10", type: "PERCENTAGE", value: 10, productIds: [], audience: "all" });
  check(`vendor creates COMEBACK10 [${r.status}]`, r.status === 201, r.body);
  const two = products.slice(4, 6);
  const lines = two.map((p) => ({ productId: p.id, amount: p.priceInCents, quantity: 1 }));
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  r = await call("POST", "/promos/validate", buyer, { code: "COMEBACK10", vendorId, orderAmount: subtotal, items: lines });
  check(`code is accepted at checkout [${r.status}]`, r.status === 200 && (r.body?.discountAmount ?? r.body?.promo?.discountAmount) === Math.round(subtotal / 10), r.body);

  // A card attempt that Stripe declines must give the code back.
  const cardBuy = async () => {
    await prisma.cartItem.deleteMany({ where: { cart: { buyerId: buyerUser.id } } });
    for (const p of two) await call("POST", "/cart/items", buyer, { productId: p.id, quantity: 1 });
    cart = await call("GET", "/cart", buyer);
    return call("POST", "/payments/create-intent", buyer, { cartId: cart.body.cart?.id ?? cart.body.id, deliveryCountry: "United Kingdom", deliveryAddress: ADDRESS, walletAmount: 0, checkoutCurrency: "GBP", promoCode: "COMEBACK10" });
  };
  const since = Math.floor(Date.now() / 1000) - 5;
  r = await cardBuy();
  check(`card checkout with COMEBACK10 starts [${r.status}]`, r.status === 201 && r.body?.clientSecret, r.body);
  const pi = r.body?.clientSecret?.split("_secret_")[0];
  const declinedOrders = r.body?.orderIds ?? [];
  let declined = null;
  try { await stripe.paymentIntents.confirm(pi, { payment_method: "pm_card_chargeDeclined", return_url: "https://example.test/return" }); } catch (e) { declined = e; }
  check(`Stripe declines the card [${declined?.code}]`, declined?.code === "card_declined");
  const failEvent = await stripeEventFor(pi, "payment_intent.payment_failed", since);
  check(`decline webhook accepted [${failEvent ? await relay(failEvent) : "none"}]`, !!failEvent);
  const failedRows = await prisma.order.findMany({ where: { id: { in: declinedOrders } } });
  note("orders after decline: " + failedRows.map((o) => o.status).join(", "));
  r = await call("POST", "/promos/validate", buyer, { code: "COMEBACK10", vendorId, orderAmount: subtotal, items: lines });
  check(`after the decline the code works again [${r.status}]`, r.status === 200, r.body);

  // An unpaid checkout holds the code for a short time, with a clear reason.
  r = await cardBuy();
  const abandoned = r.body?.orderIds ?? [];
  r = await call("POST", "/promos/validate", buyer, { code: "COMEBACK10", vendorId, orderAmount: subtotal, items: lines });
  check(`while a checkout is unpaid the code is held, with the reason [${r.status}]`, r.status === 400 && r.body?.code === "PROMO_HELD", r.body);
  await prisma.order.updateMany({ where: { id: { in: abandoned } }, data: { createdAt: new Date(Date.now() - 20 * 60_000) } });
  r = await call("POST", "/promos/validate", buyer, { code: "COMEBACK10", vendorId, orderAmount: subtotal, items: lines });
  check(`after the hold the code works again [${r.status}]`, r.status === 200, r.body);

  // Paid with demo credit: the discount is applied and the code is then used.
  await prisma.cartItem.deleteMany({ where: { cart: { buyerId: buyerUser.id } } });
  for (const p of two) await call("POST", "/cart/items", buyer, { productId: p.id, quantity: 1 });
  cart = await call("GET", "/cart", buyer);
  wallet = await prisma.buyerWallet.findUnique({ where: { buyerId: buyerUser.id } });
  r = await call("POST", "/payments/create-intent", buyer, { cartId: cart.body.cart?.id ?? cart.body.id, deliveryCountry: "United Kingdom", deliveryAddress: ADDRESS, walletAmount: wallet.balance, checkoutCurrency: "GBP", promoCode: "COMEBACK10" });
  check(`demo buyer pays with COMEBACK10 [${r.status}]`, r.status === 201, r.body);
  order = r.body?.orderIds?.[0] ? await prisma.order.findUnique({ where: { id: r.body.orderIds[0] } }) : null;
  check("order is paid with 10% off", order?.status === "PAID" && order.subtotalAmount === subtotal - Math.round(subtotal / 10), order && { status: order.status, charged: order.subtotalAmount, subtotal });
  const promoRow = await prisma.promoCode.findFirst({ where: { vendorId, code: "COMEBACK10" } });
  check("the code is counted once", promoRow.usedCount === 1 && (await prisma.promoRedemption.count({ where: { promoCodeId: promoRow.id } })) === 1, promoRow.usedCount);
  r = await call("POST", "/promos/validate", buyer, { code: "COMEBACK10", vendorId, orderAmount: subtotal, items: lines });
  check(`and can't be used twice [${r.status}]`, r.status === 400 && /already used/.test(r.body?.message ?? ""), r.body);

  // ──────────────────── 3. Foodstuff Subscription ────────────────────
  section("3. Foodstuff Subscription with demo payment");
  r = await call("GET", "/buyer/payment-methods", buyer);
  check(`app is told this is a demo account [${r.status}]`, r.status === 200 && r.body?.demoAccount === true, r.body);
  r = await call("POST", "/buyer/payment-methods/demo", buyer, {});
  check(`demo payment is added, no Stripe card needed [${r.status}]`, r.status === 201 && !!r.body?.id, r.body);
  const demoPm = r.body?.id;
  r = await call("POST", "/buyer/payment-methods/demo", buyer, {});
  check("asking again reuses it", r.body?.id === demoPm);
  r = await call("POST", "/buyer/payment-methods/demo", real, {});
  check(`a real account can't add demo payment [${r.status}]`, r.status === 403);
  // Demo environments made before 9 Dec had an offer with no frequencies; running Populate again repairs it.
  const pantry = await prisma.subscriptionOffer.findFirst({ where: { vendorId } });
  check("the demo offer has delivery frequencies", pantry.frequencies.length > 0, pantry.frequencies);
  await prisma.subscriptionOffer.update({ where: { id: pantry.id }, data: { frequencies: [] } });
  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Repair demo offer" });
  const repaired = await prisma.subscriptionOffer.findUnique({ where: { id: pantry.id } });
  check(`running Populate again repairs an older demo offer [${r.status}]`, r.status === 200 && repaired.frequencies.length > 0, repaired.frequencies);
  r = await call("GET", `/subscription-offers/public?vendorId=${vendorId}`, buyer);
  const offerSummary = (r.body?.items ?? [])[0];
  check(`demo buyer finds the store's subscription offer [${r.status}]`, !!offerSummary, r.body);
  r = await call("GET", `/subscription-offers/${offerSummary.id}`, buyer);
  const offer = r.body.offer;
  const item = offer.products.find((p) => p.product.stock > 0 && !p.pausedAt);
  const firstDate = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  r = await call("POST", "/buyer/subscriptions", buyer, { offerId: offer.id, frequency: offer.frequencies[0], deliveryAddressId: addressId, paymentMethodId: demoPm, items: [{ productId: item.productId, quantity: 2 }], recurringConsent: true, firstDeliveryDate: firstDate });
  check(`subscription is confirmed [${r.status}]`, r.status === 201 && r.body?.subscription?.status === "ACTIVE", r.body);
  const subId = r.body?.subscription?.id;
  r = await call("GET", "/buyer/subscriptions", buyer);
  check("buyer sees it in their subscriptions", JSON.stringify(r.body).includes(subId));
  r = await call("GET", "/vendor/subscribers", vendor);
  check(`vendor sees the new subscriber [${r.status}]`, r.status === 200 && JSON.stringify(r.body).includes(subId), JSON.stringify(r.body).slice(0, 300));
  const campaign = await prisma.communityCampaign.findFirst({ where: { organiser: { user: { isTest: true } }, status: "LIVE", title: { contains: "Cow Meat" } }, orderBy: { createdAt: "desc" } });
  // ─────────────────── 4. Community Buy pledge ───────────────────
  section("4. Community Buy pledge with demo payment");
  check("the demo has a live campaign", !!campaign);
  // Demo campaigns last 4 to 12 days, so an older demo store has ended ones; Populate reopens them.
  await prisma.communityCampaign.update({ where: { id: campaign.id }, data: { deadline: new Date(Date.now() - 864e5) } });
  r = await call("POST", `/community-buy/campaigns/${campaign.id}/contributions`, buyer, { quantity: 1, paymentMethodId: demoPm });
  check(`an ended campaign takes no pledge [${r.status}]`, r.status === 409, r.body);
  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Reopen demo campaigns" });
  const reopened = await prisma.communityCampaign.findUnique({ where: { id: campaign.id } });
  check(`running Populate again reopens it, shares unchanged [${r.status}]`, r.status === 200 && reopened.deadline > new Date(Date.now() + 2 * 864e5) && reopened.confirmedShares === campaign.confirmedShares, reopened.deadline);
  const sharesBefore = reopened.confirmedShares;
  r = await call("POST", `/community-buy/campaigns/${campaign.id}/contributions`, buyer, { quantity: 1, paymentMethodId: demoPm });
  check(`demo buyer pledges one share [${r.status}]`, r.status < 300 && r.body?.status === "PLEDGED", r.body);
  const contributionId = r.body?.contributionId;
  const pledged = await prisma.communityCampaign.findUnique({ where: { id: campaign.id } });
  check("the campaign counts the share", pledged.confirmedShares === sharesBefore + 1, [sharesBefore, pledged.confirmedShares]);
  const contribution = await prisma.campaignContribution.findUnique({ where: { id: contributionId } });
  check("nothing was charged", contribution.status === "PLEDGED" && !contribution.stripePaymentIntentId && (await prisma.campaignChargeAttempt.count({ where: { contributionId } })) === 0, contribution);
  check("buyer gets a pledge notification", (await prisma.notification.count({ where: { userId: buyerUser.id, title: "Pledge recorded" } })) === 1);
  r = await call("POST", `/community-buy/campaigns/${campaign.id}/contributions`, real, { quantity: 1, paymentMethodId: demoPm });
  check(`a real buyer can't reach a demo campaign [${r.status}]`, r.status === 404, r.body);

  // ─────────────────── 5. Cart and reorder reminders ───────────────────
  section("5. Reminders, triggered from Admin");
  await prisma.cartItem.deleteMany({ where: { cart: { buyerId: buyerUser.id } } });
  await call("POST", "/cart/items", buyer, { productId: products[0].id, quantity: 1 });
  // Reminders only go to buyers who agreed to marketing messages, demo buyers included.
  r = await call("PATCH", "/notifications/preferences", buyer, { marketingConsent: true });
  check(`buyer turns on offers and reminders in the app [${r.status}]`, r.status === 200 && r.body?.marketingConsent === true, r.body);
  r = await call("POST", `/admin/demo-environments/${envId}/reminders`, admin, { reason: "Client recording" });
  const cartRun = (r.body?.runs ?? []).find((run) => run.type === "CART_RECOVERY" && run.recipientName === "Dec9 Demo Buyer");
  check(`Send reminders now runs [${r.status}]`, r.status === 200, r.body);
  check("this buyer's cart reminder is sent", cartRun?.status === "SENT", cartRun ?? r.body?.runs);
  const reminder = await prisma.notification.findFirst({ where: { userId: buyerUser.id, title: "You left something in your cart" } });
  check("it is in the buyer's notifications", !!reminder);
  r = await call("GET", "/notifications", buyer);
  check(`the app shows it [${r.status}]`, JSON.stringify(r.body).includes("You left something in your cart"), r.body);

  console.log(`\nRESULT pass=${pass} fail=${fail}`);
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error("CRASH", e); await prisma.$disconnect(); process.exit(1); });
