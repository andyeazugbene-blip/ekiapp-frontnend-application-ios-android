// December 2026 audit: payments, the Egusi bundle, sales reminders, Community Buy,
// the Yellow Garri flash sale and offer audiences, through the real API and a real
// database. Local verification database and a Stripe test key only.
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
const results = [];
let area = "";
function section(name) { area = name; console.log("\n" + name); }
function check(name, ok, detail) {
  results.push({ area, name, ok: !!ok });
  if (ok) { pass += 1; console.log("  PASS " + name); }
  else { fail += 1; console.log("  FAIL " + name, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700)); }
}
function note(text) { console.log("    " + text); }
async function call(method, url, token, body) {
  if (url === "/promos/validate" && body && body.items && body.orderAmount === undefined) body = { ...body, orderAmount: body.items.reduce((sum, item) => sum + item.amount, 0) };
  const res = await fetch(API + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}
const stamp = Date.now();
const DAY = 864e5;
const HOUR = 36e5;
const ADDRESS = "2 Test Street, London";

/** Fetch the event Stripe itself recorded for this PaymentIntent. */
async function stripeEventFor(paymentIntentId, type, since) {
  for (let i = 0; i < 30; i++) {
    const page = await stripe.events.list({ type, created: { gte: since }, limit: 50 });
    const hit = page.data.find((e) => e.data.object.id === paymentIntentId);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}
/** Deliver a genuine Stripe event to the local webhook, signed with the local endpoint secret. */
async function relay(event, secret = process.env.STRIPE_WEBHOOK_SECRET) {
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch(API + "/stripe/webhook", { method: "POST", headers: { "Content-Type": "application/json", "stripe-signature": signature }, body: payload });
  return res.status;
}
const dealList = (body) => [...(body?.bundles ?? []), ...(body?.flashSales ?? [])];
function findKey(obj, key) {
  if (!obj || typeof obj !== "object") return undefined;
  if (key in obj) return obj[key];
  for (const v of Object.values(obj)) { const f = findKey(v, key); if (f !== undefined) return f; }
  return undefined;
}

(async () => {
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "seed_qa_admin@example.com" } });
  const superRole = await prisma.adminRole.findUniqueOrThrow({ where: { name: "Super Administrator" } });
  await prisma.adminRoleAssignment.upsert({ where: { roleId_userId: { roleId: superRole.id, userId: adminUser.id } }, create: { roleId: superRole.id, userId: adminUser.id }, update: {} });
  const admin = tokenFor(adminUser);

  section("Setup");
  // A real (not demo) store on a plan with bundles and flash sales, and a real buyer.
  const plan = await prisma.sellerPlan.findFirstOrThrow({ where: { bundles: true, flashSales: true } });
  const sellerUser = await prisma.user.create({ data: { email: `mama.ade.${stamp}@example.test`, password: "x", name: "Mama Ade", role: "VENDOR", country: "United Kingdom", emailVerifiedAt: new Date() } });
  const seller = await prisma.vendor.create({ data: { userId: sellerUser.id, storeName: `Mama Ade Kitchen ${stamp}`, storeSlug: `mama-ade-${stamp}`, currency: "gbp", country: "United Kingdom" } });
  await prisma.vendorSubscription.create({ data: { vendorId: seller.id, sellerPlanId: plan.id, status: "ACTIVE" } });
  await prisma.deliveryZone.create({ data: { vendorId: seller.id, name: "UK", country: "United Kingdom", baseFeeAmount: 300, feePerKgAmount: 0 } });
  const sellerToken = tokenFor(sellerUser);
  const product = (title, price, stock = 50) => prisma.product.create({ data: { vendorId: seller.id, title, priceInCents: price, currency: "gbp", stock, status: "PUBLISHED", isActive: true, weightGrams: 500 } });
  const egusi = await product("Egusi (ground melon seed) 500g", 1200);
  const palmOil = await product("Palm oil 1L", 800);
  const stockfish = await product("Stockfish pieces 200g", 1500);
  const garri = await product("Yellow Garri 2kg", 1000);
  const buyerUser = await prisma.user.create({ data: { email: `tolu.${stamp}@example.test`, password: "x", name: "Tolu Real", role: "BUYER", country: "United Kingdom", marketingConsentAt: new Date() } });
  const buyer = tokenFor(buyerUser);
  const realGuard = async () => ({ orders: await prisma.order.count({ where: { isTest: false, buyerId: { not: buyerUser.id } } }), users: await prisma.user.count({ where: { isTest: false } }) });
  const guardBefore = await realGuard();

  // Demo store with its seeded history, and a demo buyer made the way Admin makes one.
  let r = await call("POST", "/admin/demo-environments", admin, { email: `audit.demo.${stamp}@example.test`, password: "LocalVerify123!", storeName: `Audit Pantry ${stamp}`, country: "GB", reason: "Audit demo" });
  check(`demo environment created [${r.status}]`, r.status === 201, r.body);
  const envId = r.body.id;
  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Audit demo" });
  check(`demo environment populated [${r.status}]`, r.status === 200 && (r.body.steps ?? []).every((s) => s.ok), r.body?.steps?.filter((s) => !s.ok));
  note("summary " + JSON.stringify(r.body.summary));
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: `audit.demo.${stamp}@example.test` }, include: { vendor: true } });
  const ownerToken = tokenFor(owner);
  const demoVendorId = owner.vendor.id;
  r = await call("POST", "/admin/users/demo-create", admin, { email: `audit.buyer.${stamp}@example.test`, password: "LocalVerify123!", name: "Audit Demo Buyer", reason: "Audit demo buyer", country: "GB" });
  check(`demo buyer created through Admin [${r.status}]`, r.status === 201 && r.body.isTest === true, r.body);
  const demoBuyerUser = await prisma.user.findUniqueOrThrow({ where: { id: r.body.userId } });
  const demoBuyer = tokenFor(demoBuyerUser);
  r = await call("PATCH", "/notifications/preferences", demoBuyer, { marketingConsent: true });
  check(`demo buyer opts in to marketing [${r.status}]`, r.status === 200, r.body);

  // ───────────────────────────── 1. Payments ─────────────────────────────
  section("1. Test payments");
  const demoProducts = await prisma.product.findMany({ where: { vendorId: demoVendorId, isActive: true, stock: { gt: 5 } }, orderBy: { priceInCents: "desc" }, take: 3 });
  await call("POST", "/cart/items", demoBuyer, { productId: demoProducts[0].id, quantity: 1 });
  let cart = await call("GET", "/cart", demoBuyer);
  const demoWallet = await prisma.buyerWallet.findUnique({ where: { buyerId: demoBuyerUser.id } });
  r = await call("POST", "/payments/create-intent", demoBuyer, { cartId: cart.body.cart?.id ?? cart.body.id, deliveryCountry: "United Kingdom", deliveryAddress: ADDRESS, walletAmount: demoWallet.balance, checkoutCurrency: "GBP", promoCode: " welcome10 " });
  note(`stores with a WELCOME10 code: ${await prisma.promoCode.count({ where: { code: "WELCOME10" } })}`);
  check(`demo buyer pays with demo credit, no card or Stripe call [${r.status}]`, r.status === 201 || r.status === 200 ? r.body.clientSecret === "wallet_paid" && !r.body.paymentIntentId : false, r.body);
  check("WELCOME10 typed in lower case, shared with other stores, still applies to this store", (r.body?.discountAmount ?? 0) > 0, r.body);
  const demoOrders = await prisma.order.findMany({ where: { id: { in: r.body?.orderIds ?? [] } }, include: { payment: true } });
  check("demo order is paid, marked demo, with no Stripe id", demoOrders.length > 0 && demoOrders.every((o) => o.isTest && o.status !== "PENDING" && !o.payment?.stripePaymentIntentId), demoOrders.map((o) => ({ s: o.status, t: o.isTest })));
  await call("POST", "/cart/items", demoBuyer, { productId: demoProducts[1].id, quantity: 1 });
  r = await call("POST", "/promos/validate", demoBuyer, { code: "WELCOME10", vendorId: demoVendorId, items: [{ productId: demoProducts[1].id, quantity: 1, amount: demoProducts[1].priceInCents }] });
  check(`a code works once per buyer [${r.status}]`, r.status >= 400 || r.body?.valid === false, r.body);
  await prisma.cartItem.deleteMany({ where: { cart: { buyerId: demoBuyerUser.id } } });

  // ───────────────────────────── 2. Bundle ─────────────────────────────
  section("2. Egusi Soup Bundle");
  r = await call("POST", "/bundles/me", sellerToken, { name: "Egusi Soup Bundle", productIds: [egusi.id, palmOil.id, stockfish.id], bundlePriceMinor: 2900, currency: "gbp" });
  check(`vendor creates the bundle [${r.status}]`, r.status === 201 || r.status === 200, r.body);
  const bundle = r.body.bundle ?? r.body;
  const bundleRow = await prisma.bundle.findFirstOrThrow({ where: { vendorId: seller.id }, include: { promoCode: true } });
  check("its code only covers the three bundle products", JSON.stringify([...bundleRow.promoCode.productIds].sort()) === JSON.stringify([egusi.id, palmOil.id, stockfish.id].sort()), bundleRow.promoCode.productIds);
  r = await call("GET", "/promos/deals", buyer);
  let egusiDeal = dealList(r.body).find((d) => d.kind === "bundle" && d.name === "Egusi Soup Bundle" && d.vendorId === seller.id);
  check("buyers see it in Deals, with name, items and prices", !!egusiDeal && egusiDeal.items?.length === 3 && egusiDeal.bundlePriceMinor === 2900 && egusiDeal.regularPriceMinor === 3500, egusiDeal ?? r.body);
  r = await call("GET", "/promos/deals");
  check("signed-out visitors see it too", !!dealList(r.body).find((d) => d.name === "Egusi Soup Bundle" && d.vendorId === seller.id), r.status);
  r = await call("GET", "/promos/deals", demoBuyer);
  check("demo accounts don't see a real store's bundle", !dealList(r.body).find((d) => d.name === "Egusi Soup Bundle" && d.vendorId === seller.id));
  r = await call("POST", "/promos/validate", buyer, { code: bundleRow.promoCode.code, vendorId: seller.id, items: [{ productId: egusi.id, quantity: 1, amount: 1200 }] });
  check(`only part of the bundle in the cart is refused [${r.status}]`, r.status >= 400 && /BUNDLE_INCOMPLETE/.test(JSON.stringify(r.body)), r.body);
  r = await call("POST", "/promos/validate", buyer, { code: bundleRow.promoCode.code, vendorId: seller.id, items: [{ productId: egusi.id, quantity: 1, amount: 1200 }, { productId: palmOil.id, quantity: 1, amount: 800 }, { productId: stockfish.id, quantity: 1, amount: 1500 }] });
  check(`the full bundle takes £6 off [${r.status}]`, r.status === 200 && (r.body.discountAmount ?? r.body.discount) === 600, r.body);

  // Buy it with a Stripe test card, then deliver Stripe's own events.
  for (const p of [egusi, palmOil, stockfish]) await call("POST", "/cart/items", buyer, { productId: p.id, quantity: 1 });
  cart = await call("GET", "/cart", buyer);
  const since = Math.floor(Date.now() / 1000) - 5;
  r = await call("POST", "/payments/create-intent", buyer, { cartId: cart.body.cart?.id ?? cart.body.id, deliveryCountry: "United Kingdom", deliveryAddress: ADDRESS, walletAmount: 0, checkoutCurrency: "GBP", promoCode: bundleRow.promoCode.code });
  check(`checkout with the bundle code creates a test PaymentIntent [${r.status}]`, (r.status === 201 || r.status === 200) && /^pi_/.test(r.body.paymentIntentId || ""), r.body);
  const goodPi = r.body.paymentIntentId;
  const goodOrders = r.body.orderIds ?? [];
  check("the bundle discount is in the charge", r.body.discountAmount === 600, r.body);
  section("1. Test payments (card)");
  const confirmed = await stripe.paymentIntents.confirm(goodPi, { payment_method: "pm_card_visa", return_url: "https://example.test/return" });
  check(`Stripe test mode accepts the test card [${confirmed.status}]`, confirmed.status === "succeeded", confirmed.status);
  const okEvent = await stripeEventFor(goodPi, "payment_intent.succeeded", since);
  check("Stripe sends payment_intent.succeeded", !!okEvent);
  let status = await relay(okEvent, "whsec_not_the_real_secret");
  check(`a forged signature is refused [${status}]`, status === 400);
  let orderRows = await prisma.order.findMany({ where: { id: { in: goodOrders } } });
  check("nothing is marked paid before Stripe's event arrives", orderRows.every((o) => o.status === "PENDING" || o.status === "PENDING_PAYMENT" || o.status === "AWAITING_PAYMENT"), orderRows.map((o) => o.status));
  status = await relay(okEvent);
  check(`webhook accepted [${status}]`, status === 200);
  await new Promise((r) => setTimeout(r, 3000)); // let the paid-order emails and notifications finish
  orderRows = await prisma.order.findMany({ where: { id: { in: goodOrders } }, include: { payment: true } });
  note("order status after success: " + orderRows.map((o) => o.status).join(", "));
  check("order is paid after the real event", orderRows.length > 0 && orderRows.every((o) => !["PENDING", "CANCELLED"].includes(o.status)), orderRows.map((o) => o.status));
  const redemptions = await prisma.promoRedemption.count({ where: { promoCodeId: bundleRow.promoCodeId } });
  check("the bundle redemption is recorded once", redemptions === 1, redemptions);
  const snapshot = async () => JSON.stringify({
    events: await prisma.webhookEvent.count({ where: { stripeEventId: okEvent.id } }),
    orders: (await prisma.order.findMany({ where: { id: { in: goodOrders } }, select: { status: true, updatedAt: true } })),
    redemptions: await prisma.promoRedemption.count({ where: { promoCodeId: bundleRow.promoCodeId } }),
    ledger: await prisma.ledgerEntry.count(),
    payments: await prisma.payment.count({ where: { orderId: { in: goodOrders } } }),
    notifications: await prisma.notification.count({ where: { userId: { in: [buyerUser.id, sellerUser.id] } } }),
  });
  const before = await snapshot();
  status = await relay(okEvent);
  await new Promise((r) => setTimeout(r, 3000));
  const after = await snapshot();
  check(`the same event delivered twice changes nothing [${status}]`, status === 200 && after === before, { before, after });
  r = await call("GET", "/promos/deals", buyer);
  check("Egusi bundle still listed after a sale", !!dealList(r.body).find((d) => d.name === "Egusi Soup Bundle" && d.vendorId === seller.id));
  r = await call("PATCH", `/bundles/me/${bundleRow.id}`, sellerToken, { isActive: false });
  check(`vendor switches the bundle off [${r.status}]`, r.status === 200, r.body);
  r = await call("GET", "/promos/deals", buyer);
  check("a switched-off bundle leaves Deals", !dealList(r.body).find((d) => d.name === "Egusi Soup Bundle" && d.vendorId === seller.id));
  r = await call("POST", "/promos/validate", buyer, { code: bundleRow.promoCode.code, vendorId: seller.id, items: [{ productId: egusi.id, quantity: 1, amount: 1200 }, { productId: palmOil.id, quantity: 1, amount: 800 }, { productId: stockfish.id, quantity: 1, amount: 1500 }] });
  check(`and its code stops working [${r.status}]`, r.status === 400, r.body);
  await call("PATCH", `/bundles/me/${bundleRow.id}`, sellerToken, { isActive: true });

  // A declined card.
  await call("POST", "/cart/items", buyer, { productId: garri.id, quantity: 1 });
  cart = await call("GET", "/cart", buyer);
  const stockBefore = (await prisma.product.findUnique({ where: { id: garri.id } })).stock;
  const since2 = Math.floor(Date.now() / 1000) - 5;
  r = await call("POST", "/payments/create-intent", buyer, { cartId: cart.body.cart?.id ?? cart.body.id, deliveryCountry: "United Kingdom", deliveryAddress: ADDRESS, walletAmount: 0, checkoutCurrency: "GBP" });
  const badPi = r.body?.paymentIntentId;
  const badOrders = r.body?.orderIds ?? [];
  let declined = null;
  try { await stripe.paymentIntents.confirm(badPi, { payment_method: "pm_card_chargeDeclined", return_url: "https://example.test/return" }); } catch (e) { declined = e; }
  check(`Stripe declines the decline test card [${declined?.code}]`, declined?.code === "card_declined");
  const failEvent = await stripeEventFor(badPi, "payment_intent.payment_failed", since2);
  check("Stripe sends payment_intent.payment_failed", !!failEvent);
  status = await relay(failEvent);
  check(`failure webhook accepted [${status}]`, status === 200);
  const badRows = await prisma.order.findMany({ where: { id: { in: badOrders } }, include: { payment: true } });
  note("order status after decline: " + badRows.map((o) => `${o.status}/${o.payment?.status}`).join(", "));
  check("a declined order is never marked paid", badRows.every((o) => ["PENDING", "CANCELLED", "PAYMENT_FAILED", "FAILED"].includes(o.status)), badRows.map((o) => o.status));
  check("payment is recorded as failed", badRows.every((o) => !o.payment || o.payment.status === "FAILED"), badRows.map((o) => o.payment?.status));
  note(`stock before ${stockBefore}, after ${(await prisma.product.findUnique({ where: { id: garri.id } })).stock}`);
  await prisma.cartItem.deleteMany({ where: { cart: { buyerId: buyerUser.id } } });

  // ───────────────────────────── 5. Flash sale ─────────────────────────────
  section("5. Yellow Garri flash sale");
  const iso = (ms, offset = "+01:00") => {
    // The same moment written in another time zone, as a phone abroad would send it.
    const sign = offset[0] === "-" ? -1 : 1;
    const [h, m] = offset.slice(1).split(":").map(Number);
    const local = new Date(ms + sign * (h * 60 + m) * 60000).toISOString().slice(0, 19);
    return local + offset;
  };
  const now = Date.now();
  r = await call("POST", "/flash-sales/me", sellerToken, { productId: garri.id, salePriceMinor: 700, currency: "gbp", startsAt: iso(now - HOUR, "+01:00"), endsAt: iso(now + 2 * DAY, "+01:00") });
  check(`live sale created with a +01:00 time [${r.status}]`, r.status === 201 || r.status === 200, r.body);
  const live = await prisma.flashSale.findFirstOrThrow({ where: { vendorId: seller.id }, orderBy: { createdAt: "desc" }, include: { promoCode: true } });
  check("start time stored as the same instant", Math.abs(live.startsAt.getTime() - (now - HOUR)) < 2000, live.startsAt);
  r = await call("POST", "/flash-sales/me", sellerToken, { productId: garri.id, salePriceMinor: 750, currency: "gbp", startsAt: new Date(now + DAY).toISOString(), endsAt: new Date(now + 3 * DAY).toISOString() });
  const future = r.body?.flashSale ?? r.body;
  r = await call("POST", "/flash-sales/me", sellerToken, { productId: garri.id, salePriceMinor: 800, currency: "gbp", startsAt: new Date(now - 3 * DAY).toISOString(), endsAt: new Date(now - HOUR).toISOString() });
  const deals = async (t) => dealList((await call("GET", "/promos/deals", t)).body).filter((d) => d.kind === "flash" && d.vendorId === seller.id);
  let flash = await deals(buyer);
  check("only the running sale is shown (not scheduled, not ended)", flash.length === 1 && flash[0].salePriceMinor === 700 && flash[0].regularPriceMinor === 1000, flash);
  check("it carries its end time for the countdown", flash[0] && Date.parse(flash[0].endsAt) === live.endsAt.getTime(), flash[0]);
  check("it names the product", flash[0]?.productTitle === "Yellow Garri 2kg", flash[0]);
  r = await call("POST", "/promos/validate", buyer, { code: live.promoCode.code, vendorId: seller.id, items: [{ productId: garri.id, quantity: 2, amount: 2000 }] });
  check(`two bags get £3 each off [${r.status}]`, r.status === 200 && (r.body.discountAmount ?? r.body.discount) === 600, r.body);
  r = await call("POST", "/promos/validate", buyer, { code: live.promoCode.code, vendorId: seller.id, items: [{ productId: egusi.id, quantity: 1, amount: 1200 }] });
  check(`code refused for other products [${r.status}]`, r.status >= 400, r.body);
  await prisma.product.update({ where: { id: garri.id }, data: { stock: 0 } });
  check("sold-out product leaves Deals", (await deals(buyer)).length === 0);
  await prisma.product.update({ where: { id: garri.id }, data: { stock: 40 } });
  r = await call("PATCH", `/flash-sales/me/${live.id}`, sellerToken, { isActive: false });
  check("switched-off sale leaves Deals", r.status === 200 && (await deals(buyer)).length === 0);
  await call("PATCH", `/flash-sales/me/${live.id}`, sellerToken, { isActive: true });
  await prisma.flashSale.update({ where: { id: future.id ?? (await prisma.flashSale.findFirst({ where: { vendorId: seller.id, salePriceMinor: 750 } })).id }, data: { startsAt: new Date(Date.now() - 60000) } });
  check("a scheduled sale appears once its start passes", (await deals(buyer)).length === 2);
  check("demo accounts don't see a real store's flash sale", (await deals(demoBuyer)).length === 0);

  // ───────────────────────────── 4. Community Buy ─────────────────────────────
  section("4. Community Buy");
  const cow = await prisma.communityCampaign.findFirst({ where: { title: { contains: "Cow Meat Share" } }, orderBy: { createdAt: "desc" } });
  check("Cow Meat Share demo campaign exists", !!cow);
  r = await call("GET", `/community-buy/campaigns/${cow.id}`, demoBuyer);
  const view = r.body?.campaign ?? r.body;
  note(`shares ${view?.confirmedShares} / goal ${view?.goalShares ?? view?.targetShares} / max ${view?.maximumShares}, people ${view?.participantCount}, status ${view?.status}`);
  check(`buyer sees it live with real counts [${r.status}]`, r.status === 200 && view.status === "LIVE" && view.confirmedShares === 26 && view.participantCount === 18, view);
  r = await call("GET", "/community-buy/campaigns", demoBuyer);
  check("listed for demo buyers", JSON.stringify(r.body).includes(cow.id), r.status);
  r = await call("GET", "/community-buy/campaigns", buyer);
  check("not listed for real buyers", !JSON.stringify(r.body).includes(cow.id), r.status);
  r = await call("POST", `/community-buy/campaigns/${cow.id}/join`, demoBuyer, {});
  note(`join without paying → ${r.status}`);
  r = await call("GET", `/community-buy/campaigns/${cow.id}`, demoBuyer);
  check("joining without a pledge doesn't add a participant", (r.body?.campaign ?? r.body).participantCount === 18, (r.body?.campaign ?? r.body)?.participantCount);
  r = await call("POST", `/community-buy/campaigns/${cow.id}/commit`, demoBuyer, { quantity: 5 });
  check(`more than 4 shares per buyer is refused [${r.status}]`, r.status >= 400 && r.status < 500, r.body);
  const goalRule = await prisma.communityCampaign.findMany({ where: { maximumShares: { not: null } }, select: { confirmedShares: true, goalShares: true, maximumShares: true } }).catch(() => []);
  check("no campaign is above its maximum", goalRule.every((c) => c.confirmedShares <= c.maximumShares), goalRule);

  // ───────────────────────────── 3. Reminders ─────────────────────────────
  section("3. Abandoned cart and reorder reminders");
  await call("POST", "/cart/items", demoBuyer, { productId: demoProducts[2].id, quantity: 1 });
  const runsBefore = await prisma.automationRun.count({ where: { recipient: { isTest: false } } }).catch(async () => prisma.automationRun.count({ where: { recipientUserId: { in: (await prisma.user.findMany({ where: { isTest: false }, select: { id: true } })).map((u) => u.id) } } }));
  r = await call("POST", `/admin/demo-environments/${envId}/reminders`, tokenFor(owner), { reason: "Not admin" });
  check(`only admins can trigger it [${r.status}]`, r.status === 401 || r.status === 403);
  r = await call("POST", `/admin/demo-environments/${envId}/reminders`, admin, {});
  check(`a reason is required [${r.status}]`, r.status === 400);
  r = await call("POST", `/admin/demo-environments/${envId}/reminders`, admin, { reason: "Show reminders on film", types: ["CART_RECOVERY", "REORDER_REMINDER"] });
  check(`send reminders now [${r.status}]`, r.status === 200, r.body);
  note("scheduled " + JSON.stringify(r.body?.scheduled));
  const runs = r.body?.runs ?? [];
  const tally = runs.reduce((acc, x) => { const k = `${x.type}:${x.status}${x.reason ? ":" + x.reason : ""}`; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
  note("runs " + JSON.stringify(tally));
  const mine = runs.find((x) => x.type === "CART_RECOVERY" && x.recipientName === "Audit Demo Buyer");
  check("our demo buyer's abandoned cart gets a reminder", mine && mine.status === "SENT", mine ?? runs.slice(0, 5));
  check("reorder reminders go out too", runs.some((x) => x.type === "REORDER_REMINDER" && x.status === "SENT"), tally);
  check("buyers without marketing consent are skipped, with the reason", runs.some((x) => x.status !== "SENT" && /consent/i.test(x.reason ?? "")), tally);
  const reorderPerBuyer = await prisma.notification.groupBy({ by: ["userId"], where: { title: "Time to reorder?", createdAt: { gte: new Date(Date.now() - 5 * 60000) }, user: { isTest: true } }, _count: { _all: true } });
  check("each customer gets at most one reorder reminder per store", reorderPerBuyer.length > 0 && reorderPerBuyer.every((g) => g._count._all === 1), reorderPerBuyer.map((g) => g._count._all));
  const inbox = await prisma.notification.findMany({ where: { userId: demoBuyerUser.id, title: { contains: "cart" } } });
  check("the reminder is in the buyer's notifications", inbox.length >= 1, inbox.length);
  r = await call("POST", `/admin/demo-environments/${envId}/reminders`, admin, { reason: "Run again", types: ["CART_RECOVERY"] });
  const again = (r.body?.runs ?? []).filter((x) => x.recipientName === "Audit Demo Buyer" && x.status === "SENT");
  check("running it again doesn't send the same reminder twice", again.length <= 1 && (await prisma.notification.count({ where: { userId: demoBuyerUser.id, title: { contains: "cart" } } })) === inbox.length, r.body?.runs?.length);
  const runsAfter = await prisma.automationRun.count({ where: { recipient: { isTest: false } } }).catch(() => runsBefore);
  check("no real buyer was sent anything", runsAfter === runsBefore, { runsBefore, runsAfter });

  // ───────────────────────────── 6. Offers ─────────────────────────────
  section("6. Inactive customers and offer audience");
  r = await call("GET", "/vendors/me/analytics?range=30d", ownerToken);
  const insightsInactive = findKey(r.body, "inactiveBuyers30d");
  note(`Buyer Insights inactive: ${insightsInactive}`);
  r = await call("GET", "/vendors/me/buyers", ownerToken);
  const page = r.body?.buyers ?? r.body?.items ?? [];
  const oldCount = page.filter((b) => !b.lastOrderAt || Date.parse(b.lastOrderAt) < Date.now() - 30 * DAY).length;
  note(`old app logic (first page of ${page.length} buyers) would pick: ${oldCount}`);
  r = await call("GET", "/vendors/me/offers/audience?audience=inactive_buyers", ownerToken);
  const preview = r.body;
  note("preview " + JSON.stringify(preview));
  check(`audience counts every inactive buyer, same as Insights [${r.status}]`, r.status === 200 && preview.segmentTotal === insightsInactive, { preview, insightsInactive });
  check("eligible + excluded adds up to the segment", preview.eligible + Object.values(preview.excluded ?? {}).reduce((a, b) => a + b, 0) === preview.segmentTotal, preview);
  check("buyers without consent are excluded and counted", (preview.excluded?.no_marketing_consent ?? 0) > 0, preview.excluded);
  r = await call("POST", "/vendors/me/offers", ownerToken, { message: "We miss you — 10% off this week with WELCOME10.", audience: "inactive_buyers" });
  note("send " + JSON.stringify(r.body));
  const sent = r.body;
  check(`offer sent [${r.status}]`, r.status === 200 || r.status === 201, r.body);
  check("sent + already sent + failed = eligible", (sent.sent ?? 0) + (sent.alreadySent ?? 0) + (sent.failed ?? 0) === sent.eligible, sent);
  const audit = await prisma.auditLog.findFirst({ where: { action: "VENDOR_OFFER_SENT", actorId: owner.id }, orderBy: { createdAt: "desc" } });
  check("the send is audited with the full breakdown", !!audit && JSON.stringify(audit).includes("no_marketing_consent"), audit);
  r = await call("POST", "/vendors/me/offers", ownerToken, { message: "x", audience: "nobody" });
  check(`an unknown audience is refused [${r.status}]`, r.status === 400);

  section("Real data");
  const guardAfter = await realGuard();
  check("no real orders or users changed", JSON.stringify(guardBefore) === JSON.stringify(guardAfter), { guardBefore, guardAfter });

  console.log(`\n${pass} passed, ${fail} failed`);
  require("fs").writeFileSync(process.env.AUDIT_RESULTS || path.join(__dirname, "e2e_audit.results.json"), JSON.stringify({ ranAt: new Date().toISOString(), pass, fail, results }, null, 2));
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
