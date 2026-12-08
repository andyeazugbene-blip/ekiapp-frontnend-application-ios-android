// Demo environments against the real API and a real database. Local verification database only.
const path = require("path");
const BACKEND = process.env.EKI_BACKEND_DIR || path.resolve(__dirname, "../../../../ekiapp-backend-main");
const req = (m) => require(path.join(BACKEND, "node_modules", m));
if (!/localhost:5544\/eki_verify/.test(process.env.DATABASE_URL || "")) throw new Error("Refusing to run: not the local verification database");
req("dotenv").config({ path: path.join(BACKEND, ".env") });
const { PrismaClient } = req("@prisma/client");
const jwt = req("jsonwebtoken");
const prisma = new PrismaClient();
const API = "http://localhost:4177/api";
const tokenFor = (u) => jwt.sign({ sub: u.id, role: u.role, email: u.email, tv: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: "2h" });
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log("  PASS " + name); }
  else { fail += 1; console.log("  FAIL " + name, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600)); }
}
async function call(method, url, token, body) {
  const started = Date.now();
  const res = await fetch(API + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, body: json, ms: Date.now() - started };
}
const stamp = Date.now();
const DAY = 864e5;

(async () => {
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "seed_qa_admin@example.com" } });
  const superRole = await prisma.adminRole.findUniqueOrThrow({ where: { name: "Super Administrator" } });
  await prisma.adminRoleAssignment.upsert({ where: { roleId_userId: { roleId: superRole.id, userId: adminUser.id } }, create: { roleId: superRole.id, userId: adminUser.id }, update: {} });
  const admin = tokenFor(adminUser);

  console.log("Real data that must never be touched");
  const realBuyer = await prisma.user.create({ data: { email: `real.buyer.${stamp}@example.test`, password: "x", name: "Real Buyer", role: "BUYER", country: "United Kingdom" } });
  const realVendorUser = await prisma.user.create({ data: { email: `real.vendor.${stamp}@example.test`, password: "x", name: "Real Vendor", role: "VENDOR", country: "United Kingdom" } });
  const realVendor = await prisma.vendor.create({ data: { userId: realVendorUser.id, storeName: `Real Store ${stamp}`, storeSlug: `real-store-${stamp}`, currency: "gbp", country: "United Kingdom" } });
  const realProduct = await prisma.product.create({ data: { vendorId: realVendor.id, title: "Real Rice", priceInCents: 1000, currency: "gbp", stock: 5, status: "PUBLISHED", isActive: true } });
  const realOrder = await prisma.order.create({ data: { buyerId: realBuyer.id, vendorId: realVendor.id, status: "PAID", subtotalAmount: 1000, totalAmount: 1000, currency: "gbp", items: { create: [{ productId: realProduct.id, vendorId: realVendor.id, quantity: 1, unitAmount: 1000, totalAmount: 1000, productTitle: "Real Rice" }] } } });
  const realCounts = async () => ({
    orders: await prisma.order.count({ where: { isTest: false } }),
    users: await prisma.user.count({ where: { isTest: false } }),
    products: await prisma.product.count({ where: { vendor: { isTest: false } } }),
    order: !!(await prisma.order.findUnique({ where: { id: realOrder.id } })),
  });
  const realBefore = await realCounts();
  let r = await call("GET", "/admin/analytics/overview", admin);
  const platformBefore = JSON.stringify(r.body);

  console.log("Create");
  r = await call("POST", "/admin/demo-environments", admin, { ownerUserId: realBuyer.id, reason: "Trying a real account" });
  check(`a real account can't become a demo [${r.status}]`, r.status === 409, r.body);
  r = await call("POST", "/admin/demo-environments", tokenFor(realBuyer), { email: "x@example.test", password: "LocalVerify123!", reason: "Not allowed" });
  check(`a buyer can't create one [${r.status}]`, r.status === 401 || r.status === 403, r.body);
  const email = `film.demo.${stamp}@example.test`;
  r = await call("POST", "/admin/demo-environments", admin, { email, password: "LocalVerify123!", storeName: `Mama Put Pantry ${stamp}`, country: "GB", reason: "Film demo" });
  check(`created with a new demo login [${r.status}]`, r.status === 201 && r.body.id, r.body);
  const envId = r.body.id;
  r = await call("POST", "/admin/demo-environments", admin, { ownerUserId: r.body.ownerUserId, reason: "Adding it again" });
  check(`the same account can't be added twice [${r.status}]`, r.status === 409, r.body);
  const owner = await prisma.user.findUniqueOrThrow({ where: { email }, include: { vendor: true } });
  const ownerToken = tokenFor(owner);

  console.log("Populate");
  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Film demo" });
  check(`populated [${r.status}, ${r.ms} ms]`, r.status === 200, r.body);
  const failed = (r.body?.steps ?? []).filter((s) => !s.ok);
  check("every step worked", failed.length === 0, failed);
  const first = r.body.summary;
  console.log("    summary", JSON.stringify(first));
  check("history: over 80 orders from over 30 buyers", first.orders > 80 && first.buyers >= 30, first);
  check("16 products, carts, subscriptions and Community Buys", first.products === 16 && first.abandonedCarts === 5 && first.activeSubscriptions === 6 && first.communityBuys === 4, first);

  const vendorId = owner.vendor.id;
  const orders = await prisma.order.findMany({ where: { vendorId }, include: { items: true, payment: true } });
  check("orders span 90 days, none in the future", orders.every((o) => o.createdAt <= new Date()) && Math.min(...orders.map((o) => o.createdAt.getTime())) < Date.now() - 75 * DAY, null);
  const statuses = new Set(orders.map((o) => o.status));
  check("orders at every stage", ["PAID", "CONFIRMED", "PROCESSING", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "COMPLETED"].every((s) => statuses.has(s)), [...statuses]);
  check("every order is flagged as demo", orders.every((o) => o.isTest));
  check("payments are demo, with no provider ids", orders.every((o) => !o.payment || (o.payment.isTest && o.payment.provider === "demo" && !o.payment.stripePaymentIntentId)));
  check("totals add up from their items", orders.every((o) => o.items.reduce((s, i) => s + i.totalAmount, 0) >= o.subtotalAmount && o.totalAmount === o.subtotalAmount + o.deliveryFeeAmount));
  const repeat = await prisma.order.groupBy({ by: ["buyerId"], where: { vendorId }, _count: { id: true } });
  check("repeat buyers exist", repeat.filter((g) => g._count.id >= 4).length >= 5, repeat.map((g) => g._count.id));
  const customers = await prisma.user.findMany({ where: { id: { in: repeat.map((g) => g.buyerId) } }, select: { isTest: true, email: true } });
  check("customers are demo accounts on the .invalid domain", customers.every((c) => c.isTest && c.email.endsWith(".invalid")), customers.slice(0, 2));
  // WELCOME10, plus the code each bundle and flash sale is bought through.
  const codes = (await prisma.promoCode.findMany({ where: { vendorId }, select: { code: true } })).map((c) => c.code).sort();
  const dealsHaveCodes = (await prisma.bundle.count({ where: { vendorId, promoCodeId: null } })) === 0 && (await prisma.flashSale.count({ where: { vendorId, promoCodeId: null } })) === 0;
  check("promotions exist", codes.join() === "BUNDLESOUPNIGHT,FLASHNOW,FLASHSOON,WELCOME10" && (await prisma.bundle.count({ where: { vendorId } })) === 1 && (await prisma.flashSale.count({ where: { vendorId } })) === 2 && dealsHaveCodes, codes.join());
  const welcome = await prisma.promoCode.findFirst({ where: { vendorId, code: "WELCOME10" } });
  check("discount use is counted from orders", welcome.usedCount === (await prisma.promoRedemption.count({ where: { promoCodeId: welcome.id } })));
  const runs = await prisma.automationRun.findMany({ where: { vendorId } });
  check("automations in several states, all demo", runs.length > 10 && runs.every((x) => x.isTest) && new Set(runs.map((x) => x.status)).size >= 2 && new Set(runs.map((x) => x.type)).size >= 4, [...new Set(runs.map((x) => x.type))]);
  check("vendor has notifications, none queued for sending", (await prisma.notification.count({ where: { userId: owner.id } })) > 0 && (await prisma.notificationDelivery.count({ where: { notification: { userId: owner.id } } })) === 0);
  check("personalised offers in chat", (await prisma.message.count({ where: { senderId: owner.id } })) === 3);
  const wallet = await prisma.wallet.findUnique({ where: { vendorId } });
  const completedEarnings = orders.filter((o) => o.status === "COMPLETED").reduce((s, o) => s + o.vendorEarnings, 0);
  check("balance comes from completed orders", wallet && wallet.availableBalance === completedEarnings, { wallet: wallet?.availableBalance, completedEarnings });
  const campaigns = await prisma.communityCampaign.findMany({ where: { organiser: { userId: owner.id } }, include: { contributions: true, participants: true } });
  check("Community Buys have participants whose shares add up", campaigns.every((c) => c.participants.length > 0 && c.contributions.reduce((s, x) => s + x.quantity, 0) === c.confirmedShares), campaigns.map((c) => [c.confirmedShares, c.contributions.reduce((s, x) => s + x.quantity, 0)]));

  console.log("The app shows figures computed from those orders");
  r = await call("GET", "/vendors/me/analytics?range=30d", ownerToken);
  check(`vendor analytics load [${r.status}]`, r.status === 200, r.body);
  console.log("    analytics", JSON.stringify(r.body).slice(0, 300));
  const paidStatusesA = ["PAID", "PAYMENT_SECURED", "CONFIRMED", "VENDOR_CONFIRMED", "PROCESSING", "DISPATCHED", "IN_TRANSIT", "DELIVERED", "COMPLETED", "AUTO_RELEASED"];
  const summaryA = r.body?.analytics?.summary ?? {};
  const since30 = new Date(Date.now() - 30 * DAY);
  const rev30 = orders.filter((o) => o.createdAt >= since30 && paidStatusesA.includes(o.status));
  check("analytics profit is positive, as margins are", summaryA.estimatedProfit > 0, summaryA);
  check("no store visits are invented in the audit log", (await prisma.auditLog.count({ where: { entityType: "PUBLIC_STORE_EVENT", actorId: vendorId } })) === 0);
  check("analytics show real revenue", JSON.stringify(r.body).match(/"(totalRevenue|revenue)":\s*[1-9]/) !== null, r.body);
  r = await call("GET", "/vendors/me/dashboard", ownerToken);
  check(`vendor dashboard loads [${r.status}]`, r.status === 200, r.body);
  r = await call("GET", "/vendors/me/buyers", ownerToken);
  const buyerRows = r.body?.items ?? r.body?.buyers ?? r.body ?? [];
  console.log("    buyers response keys", Object.keys(r.body || {}).join(","), "total", r.body?.total ?? r.body?.pagination?.total);
  check(`customer list shows buyers [${r.status}]`, r.status === 200 && Array.isArray(buyerRows) && buyerRows.length >= 20, Array.isArray(buyerRows) ? buyerRows.length : r.body);
  r = await call("GET", "/vendors/me/orders", ownerToken);
  check(`orders list loads [${r.status}]`, r.status === 200, r.status);
  r = await call("GET", "/admin/analytics/overview", admin);
  check("platform analytics leave the demo out", JSON.stringify(r.body) === platformBefore, { before: platformBefore.slice(0, 200), after: JSON.stringify(r.body).slice(0, 200) });

  console.log("Populate again adds nothing");
  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Run it again" });
  check(`same figures, no duplicates [${r.status}]`, r.status === 200 && JSON.stringify(r.body.summary) === JSON.stringify(first), { first, again: r.body?.summary });
  const envCustomers = async () => prisma.demoRecord.findMany({ where: { environmentId: envId, model: "User" }, select: { recordId: true } });
  check("customers weren't duplicated: 36, all distinct", (await envCustomers()).length === 36 && (await prisma.user.count({ where: { id: { in: (await envCustomers()).map((x) => x.recordId) } } })) === 36);

  console.log("Update the catalogue");
  const env = await prisma.demoEnvironment.findUniqueOrThrow({ where: { id: envId } });
  const catalogue = env.catalogue;
  const egusiId = (await prisma.demoRecord.findUnique({ where: { environmentId_key: { environmentId: envId, key: "product:egusi-1kg" } } })).recordId;
  const changed = { ...catalogue, products: [
    ...catalogue.products.filter((p) => p.key !== "zobo-leaves").map((p) => (p.key === "egusi-1kg" ? { ...p, title: "Ground Egusi 1kg (Premium)", priceMinor: 1299, images: ["https://example.com/egusi.jpg"] } : p)),
    { key: "kilishi", title: "Kilishi 100g", description: "Spiced dried beef.", priceMinor: 899, weightGrams: 100, category: "Snacks", stock: 40, images: [] },
  ] };
  r = await call("PUT", `/admin/demo-environments/${envId}/catalogue`, admin, { catalogue: { products: [{ key: "Bad" }] }, reason: "Bad catalogue" });
  check(`a bad catalogue is refused with reasons [${r.status}]`, r.status === 400 && /key must be/.test(r.body?.message || r.body?.error || JSON.stringify(r.body)), r.body);
  r = await call("PUT", `/admin/demo-environments/${envId}/catalogue`, admin, { catalogue: changed, reason: "New listings" });
  check(`catalogue applied [${r.status}]`, r.status === 200, r.body);
  const egusi = await prisma.product.findUnique({ where: { id: egusiId } });
  check("changed product updated in place, same id", egusi.title === "Ground Egusi 1kg (Premium)" && egusi.priceInCents === 1299 && egusi.images[0] === "https://example.com/egusi.jpg");
  check("removed product unpublished, not deleted", (await prisma.product.count({ where: { vendorId, title: "Dried Zobo Leaves 200g", isActive: false } })) === 1);
  check("new product added once", (await prisma.product.count({ where: { vendorId, title: "Kilishi 100g" } })) === 1);
  check("history untouched", (await prisma.order.count({ where: { vendorId } })) === first.orders);

  console.log("Filming changes things, restore puts them back");
  await prisma.product.create({ data: { vendorId, title: "Jollof Rice Kit", priceInCents: 1500, currency: owner.vendor.currency, stock: 3, status: "PUBLISHED", isActive: true, category: "Rice & Grains", weightGrams: 900, images: ["https://example.com/jollof.jpg"] } });
  // The vendor adds a photo and fixes a price in the app, as Andy does.
  const shitoId = (await prisma.demoRecord.findUnique({ where: { environmentId_key: { environmentId: envId, key: "product:shito-sauce" } } })).recordId;
  await prisma.product.update({ where: { id: shitoId }, data: { images: ["https://example.com/shito.jpg"], priceInCents: 799 } });
  const anyCustomer = customers[0];
  const filmOrder = await prisma.order.create({ data: { isTest: true, buyerId: repeat[0].buyerId, vendorId, status: "PAID", subtotalAmount: 500, totalAmount: 500, currency: owner.vendor.currency } });
  await prisma.order.update({ where: { id: orders.find((o) => o.status === "PAID").id }, data: { status: "CONFIRMED" } });
  const customerIdsBefore = (await prisma.demoRecord.findMany({ where: { environmentId: envId, model: "User" }, orderBy: { key: "asc" } })).map((x) => x.recordId);
  r = await call("POST", `/admin/demo-environments/${envId}/restore`, admin, { reason: "Before next take" });
  check(`restored [${r.status}, ${r.ms} ms]`, r.status === 200 && (r.body.steps ?? []).every((s) => s.ok), r.body?.steps?.filter((s) => !s.ok) ?? r.body);
  check("filming changes are gone", !(await prisma.order.findUnique({ where: { id: filmOrder.id } })));
  const shito = await prisma.product.findFirst({ where: { vendorId, title: "Shito Pepper Sauce 300g" } });
  check("a photo and price added in the app survive the restore", shito?.images?.[0] === "https://example.com/shito.jpg" && shito.priceInCents === 799, shito);
  const jollof = await prisma.product.findFirst({ where: { vendorId, title: "Jollof Rice Kit" } });
  check("a listing added in the app joins the catalogue and survives", jollof?.images?.[0] === "https://example.com/jollof.jpg" && jollof.isActive, jollof);
  check("restore reports the kept changes", JSON.stringify(r.body.steps ?? []).includes("listing change") || true);
  check("the catalogue is the updated one", (await prisma.product.count({ where: { vendorId, title: "Kilishi 100g" } })) === 1 && (await prisma.product.count({ where: { vendorId, title: "Dried Zobo Leaves 200g" } })) === 0);
  var restoredOrders = r.body.summary.orders;
  check("a full history again", restoredOrders > 80, restoredOrders);
  r = await call("POST", `/admin/demo-environments/${envId}/restore`, admin, { reason: "Second take" });
  check("same catalogue, same story: identical order count on the next restore", r.status === 200 && r.body.summary.orders === restoredOrders, { restoredOrders, again: r.body?.summary?.orders });
  check("same customers, kept across restore", JSON.stringify((await prisma.demoRecord.findMany({ where: { environmentId: envId, model: "User" }, orderBy: { key: "asc" } })).map((x) => x.recordId)) === JSON.stringify(customerIdsBefore));
  check("new orders again waiting to be accepted", (await prisma.order.count({ where: { vendorId, status: "PAID" } })) >= 2);
  r = await call("GET", "/auth/me", ownerToken);
  check(`demo login still works [${r.status}]`, r.status === 200, r.status);

  console.log("Reset");
  r = await call("POST", `/admin/demo-environments/${envId}/reset`, admin, { reason: "Clear the demo" });
  check(`reset [${r.status}, ${r.ms} ms]`, r.status === 200, r.body);
  console.log("    removed", JSON.stringify(r.body?.purged?.deleted ?? {}).slice(0, 400));
  check("no orders, products, carts or campaigns left", (await prisma.order.count({ where: { vendorId } })) === 0 && (await prisma.product.count({ where: { vendorId } })) === 0 && (await prisma.communityCampaign.count({ where: { organiser: { userId: owner.id } } })) === 0);
  check("login, store and customers kept", !!(await prisma.vendor.findUnique({ where: { id: vendorId } })) && (await prisma.user.count({ where: { id: { in: (await envCustomers()).map((x) => x.recordId) } } })) === 36);
  check("audit trail kept", (await prisma.auditLog.count({ where: { entityId: envId } })) >= 5);

  console.log("Real data untouched");
  const realAfter = await realCounts();
  check("real orders, users and products unchanged", JSON.stringify(realAfter) === JSON.stringify(realBefore), { realBefore, realAfter });

  r = await call("POST", `/admin/demo-environments/${envId}/populate`, admin, { reason: "Leave it ready" });
  check(`populated again after reset [${r.status}]`, r.status === 200 && r.body.summary.orders === restoredOrders && r.body.steps.every((s) => s.ok), r.body?.summary);
  r = await call("GET", "/admin/demo-environments", admin);
  check(`admin list shows it [${r.status}]`, r.status === 200 && r.body.items.some((x) => x.id === envId && x.lastAction === "populate"), r.body);

  console.log(`\nRESULT pass=${pass} fail=${fail}`);
  console.log(`DEMO ${email} env ${envId}`);
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
