// Vendor reminders and demo password, against the real API and the local verification database only.
const path = require("path");
const BACKEND = process.env.EKI_BACKEND_DIR || path.resolve(__dirname, "../../../../ekiapp-backend-main");
const req = (m) => require(path.join(BACKEND, "node_modules", m));
if (!/localhost:5544\/eki_verify/.test(process.env.DATABASE_URL || "")) throw new Error("Refusing to run: not the local verification database");
req("dotenv").config({ path: path.join(BACKEND, ".env") });
const { PrismaClient } = req("@prisma/client");
const jwt = req("jsonwebtoken");
const bcrypt = req("bcryptjs");
const prisma = new PrismaClient();
const API = "http://localhost:4177/api";
const SECRET = process.env.CRON_SECRET;
const tokenFor = (u) => jwt.sign({ sub: u.id, role: u.role, email: u.email, tv: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: "2h" });
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log("  PASS " + name); }
  else { fail += 1; console.log("  FAIL " + name, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600)); }
}
async function call(method, url, token, body, headers = {}) {
  const res = await fetch(API + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}
const stamp = Date.now();
const job = (name) => call("POST", `/internal/jobs/${name}`, null, {}, { Authorization: `Bearer ${SECRET}` });

(async () => {
  console.log("Vendor like Mama Nelo: no foodstuff, ID check opened and abandoned weeks ago");
  const user = await prisma.user.create({ data: { email: `nelo.${stamp}@example.test`, password: "x", name: "Andy Test", role: "VENDOR", country: process.env.DAYTIME_COUNTRY || "United Kingdom", emailVerifiedAt: new Date(), createdAt: new Date(Date.now() - 40 * 864e5) } });
  const vendor = await prisma.vendor.create({ data: { userId: user.id, storeName: `Nelo ${stamp}`, storeSlug: `nelo-${stamp}`, country: "United Kingdom", currency: "GBP", verificationStatus: "PENDING", stripeVerificationSessionId: "vs_abandoned", stripeIdentityStatus: null, createdAt: new Date(Date.now() - 40 * 864e5) } });
  const runSweeps = async () => { for (const name of ["automation-sweep", "run-scheduled-communications", "notification-deliveries"]) await job(name); };
  // Like production: the three add-your-first-foodstuff reminders already went in October.
  const october = new Date(Date.now() - 34 * 864e5);
  for (const n of [1, 2, 3]) await prisma.automationRun.create({ data: { type: "FIRST_PRODUCT_REMINDER", vendorId: vendor.id, recipientUserId: user.id, status: "SENT", dedupeKey: `FIRST_PRODUCT_REMINDER:${vendor.id}:touch${n}`, sentAt: october, createdAt: october } });
  for (let i = 0; i < 4; i++) await runSweeps();
  let runs = await prisma.automationRun.findMany({ where: { vendorId: vendor.id, createdAt: { gt: october } }, orderBy: { createdAt: "asc" } });
  const sentNow = runs.filter((r) => r.status === "SENT");
  console.log("    runs", JSON.stringify(runs.map((r) => [r.type, r.status, r.suppressedReason])).slice(0, 600));
  check("verification reminder now reaches a vendor who opened the ID check but never finished", sentNow.some((r) => r.type === "VERIFICATION_REMINDER"), runs.map((r) => [r.type, r.status]));
  check("four sweeps in a row send exactly one reminder, not a burst", sentNow.length === 1, sentNow.map((r) => r.type));
  await prisma.automationRun.updateMany({ where: { vendorId: vendor.id, status: "SENT", createdAt: { gt: october } }, data: { sentAt: new Date(Date.now() - 21 * 3600e3) } });
  await runSweeps();
  runs = await prisma.automationRun.findMany({ where: { vendorId: vendor.id, status: "SENT", type: "VERIFICATION_REMINDER" }, orderBy: { createdAt: "asc" } });
  check("the second verification reminder follows a day later", runs.length === 2 && runs[1].dedupeKey.endsWith("touch2"), runs.map((r) => r.dedupeKey));
  const logs = await prisma.communicationLog.findMany({ where: { recipientId: user.id } });
  console.log("    logs", JSON.stringify(logs.map((l) => [l.channel, l.status, l.statusDetail, l.providerRef ? "ref" : null])).slice(0, 700));
  check("no email is left as QUEUED", logs.filter((l) => l.channel === "email").length > 0 && logs.every((l) => !(l.channel === "email" && l.status === "QUEUED")), logs.filter((l) => l.channel === "email").map((l) => l.status));
  check("each email has the provider's answer recorded", logs.filter((l) => l.channel === "email").every((l) => (l.status === "SENT" && l.providerRef) || (l.status === "FAILED" && l.statusDetail)));
  check("push to a vendor with no phone registered says so, not SENT", logs.filter((l) => l.channel === "push").length > 0 && logs.filter((l) => l.channel === "push").every((l) => l.status === "FAILED" && l.statusDetail === "no_push_tokens"), logs.filter((l) => l.channel === "push").map((l) => [l.status, l.statusDetail]));
  check("in-app notices are there", (await prisma.notification.count({ where: { userId: user.id } })) > 0);

  console.log("Stops when Stripe is reviewing");
  const user2 = await prisma.user.create({ data: { email: `nelo2.${stamp}@example.test`, password: "x", name: "Rev", role: "VENDOR", country: "United Kingdom", emailVerifiedAt: new Date() } });
  const vendor2 = await prisma.vendor.create({ data: { userId: user2.id, storeName: `Rev ${stamp}`, storeSlug: `rev-${stamp}`, verificationStatus: "PENDING", stripeVerificationSessionId: "vs_x", stripeIdentityStatus: "processing", createdAt: new Date(Date.now() - 10 * 864e5) } });
  await runSweeps();
  check("no verification reminder while Stripe reviews", (await prisma.automationRun.count({ where: { vendorId: vendor2.id, type: "VERIFICATION_REMINDER" } })) === 0);
  const testUser = await prisma.user.create({ data: { email: `t.${stamp}@example.test`, password: "x", name: "T", role: "VENDOR", isTest: true } });
  const testVendor = await prisma.vendor.create({ data: { userId: testUser.id, storeName: `T ${stamp}`, storeSlug: `t-${stamp}`, isTest: true, verificationStatus: "PENDING", createdAt: new Date(Date.now() - 10 * 864e5) } });
  await runSweeps();
  check("demo or test vendors get no onboarding reminders", (await prisma.automationRun.count({ where: { vendorId: testVendor.id } })) === 0);

  console.log("Demo login password");
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "seed_qa_admin@example.com" } });
  const superRole = await prisma.adminRole.findUniqueOrThrow({ where: { name: "Super Administrator" } });
  await prisma.adminRoleAssignment.upsert({ where: { roleId_userId: { roleId: superRole.id, userId: adminUser.id } }, create: { roleId: superRole.id, userId: adminUser.id }, update: {} });
  const admin = tokenFor(adminUser);
  const email = `filming.${stamp}@demo.eki.invalid`;
  let r = await call("POST", "/admin/demo-environments", admin, { email, password: "FirstPass123!", storeName: `Film ${stamp}`, reason: "Filming demo" });
  check(`demo created with a .invalid login [${r.status}]`, r.status === 201, r.body);
  const envId = r.body.id;
  r = await call("POST", "/auth/login", null, { email, password: "FirstPass123!" });
  check(`the .invalid login signs in [${r.status}]`, r.status === 200 && r.body.token, r.body);
  for (let i = 0; i < 5; i++) await call("POST", "/auth/login", null, { email, password: "wrong-password" });
  r = await call("POST", "/auth/login", null, { email, password: "FirstPass123!" });
  check(`five wrong tries lock it [${r.status}]`, r.status === 423, r.body);
  r = await call("POST", `/admin/demo-environments/${envId}/password`, tokenFor(user), { password: "NewPass123!", reason: "Not allowed" });
  check(`a vendor can't set it [${r.status}]`, r.status === 401 || r.status === 403, r.body);
  r = await call("POST", `/admin/demo-environments/${envId}/password`, admin, { password: "short", reason: "Reset for filming" });
  check(`a short password is refused [${r.status}]`, r.status === 400, r.body);
  r = await call("POST", `/admin/demo-environments/${envId}/password`, admin, { password: "NewPass123!", reason: "Reset for filming" });
  check(`admin sets a new password [${r.status}]`, r.status === 200, r.body);
  r = await call("POST", "/auth/login", null, { email, password: "NewPass123!" });
  check(`new password works and the lock is cleared [${r.status}]`, r.status === 200 && r.body.token, r.body);
  r = await call("POST", "/auth/login", null, { email, password: "FirstPass123!" });
  check(`old password no longer works [${r.status}]`, r.status === 401, r.status);
  const audit = await prisma.auditLog.findFirst({ where: { action: "demo_environment.password", entityId: envId } });
  check("audited without the password", !!audit && !JSON.stringify(audit).includes("NewPass123!"));

  console.log(`\nRESULT pass=${pass} fail=${fail}`);
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
