// Accounts for recording the December 2026 audit in the web build: a populated
// demo store and a demo buyer, made through the real Admin API. Local
// verification database only. Writes the logins to AUDIT_UI_OUT (never to the repo).
const path = require("path");
const fs = require("fs");
const BACKEND = process.env.EKI_BACKEND_DIR || path.resolve(__dirname, "../../../../ekiapp-backend-main");
const req = (m) => require(path.join(BACKEND, "node_modules", m));
if (!/localhost:5544\/eki_verify/.test(process.env.DATABASE_URL || "")) throw new Error("Refusing to run: not the local verification database");
if (!process.env.AUDIT_UI_OUT) throw new Error("Set AUDIT_UI_OUT to a file outside the repository");
req("dotenv").config({ path: path.join(BACKEND, ".env") });
const { PrismaClient } = req("@prisma/client");
const jwt = req("jsonwebtoken");
const crypto = require("crypto");
const prisma = new PrismaClient();
const API = "http://localhost:4177/api";
const tokenFor = (u) => jwt.sign({ sub: u.id, role: u.role, email: u.email, tv: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: "6h" });
async function call(method, url, token, body) {
  const res = await fetch(API + url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await res.json(); } catch {}
  if (res.status >= 400) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  return json;
}

(async () => {
  const stamp = Date.now().toString(36);
  const password = `Ui-${crypto.randomBytes(6).toString("hex")}`; // fresh test password each run
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "seed_qa_admin@example.com" } });
  const admin = tokenFor(adminUser);

  const vendorEmail = `mama.ade.${stamp}@example.test`;
  const env = await call("POST", "/admin/demo-environments", admin, { email: vendorEmail, password, storeName: "Mama Ade Kitchen", country: "GB", reason: "Audit recording" });
  await call("POST", `/admin/demo-environments/${env.id}/populate`, admin, { reason: "Audit recording" });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: vendorEmail }, include: { vendor: true } });

  const buyerEmail = `tolu.${stamp}@example.test`;
  const buyer = await call("POST", "/admin/users/demo-create", admin, { email: buyerEmail, password, name: "Tolu Adebayo", reason: "Audit recording buyer", country: "GB" });
  const buyerUser = await prisma.user.findUniqueOrThrow({ where: { id: buyer.userId } });
  await call("PATCH", "/notifications/preferences", tokenFor(buyerUser), { marketingConsent: true });
  await prisma.user.update({ where: { id: buyerUser.id }, data: { emailVerifiedAt: new Date() } });
  // A saved delivery address, so checkout is filled in the way a returning buyer's would be.
  await call("POST", "/addresses", tokenFor(buyerUser), { recipientName: "Tolu Adebayo", line1: "12 Example Street", city: "London", postalCode: "E1 6AN", country: "GB", isDefault: true });

  fs.writeFileSync(process.env.AUDIT_UI_OUT, JSON.stringify({ envId: env.id, vendorId: owner.vendor.id, storeSlug: owner.vendor.storeSlug, vendorEmail, buyerEmail, buyerId: buyerUser.id, password }, null, 2));
  console.log("ready", { envId: env.id, store: owner.vendor.storeName });
})().catch((e) => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
