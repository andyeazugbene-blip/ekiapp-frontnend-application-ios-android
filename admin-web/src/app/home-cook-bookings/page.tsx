"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, Button, Card, ErrorPanel, LoadingPanel, PageHeader, TextLink } from "@/components/AdminUI";
import { Banner, DataTable, ExternalLink, KeyValue, SearchInput, ShortText, StatusTabs, formatDateTime, formatDateUtc, formatMinor, useConfirm, type Column } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { homeCookAPI, METHOD_LABEL, type AdminBooking, type AdminBookingRow, type AdminEventDate, type AdminVenue, type BookingStatus } from "@/lib/services/home-cook.api";

const messageOf = (err: unknown, fallback: string) => (err instanceof APIError ? err.message : fallback);
const STATUS: Record<BookingStatus, string> = {
  REQUESTED: "Waiting for a quote", QUOTED: "Quoted", BOOKED: "Booked", COMPLETED: "Done", DECLINED: "Declined", EXPIRED: "Ran out", CANCELLED: "Cancelled", CLOSED: "Closed by buyer",
};
const TONE: Record<BookingStatus, "green" | "amber" | "red" | "gray"> = {
  REQUESTED: "amber", QUOTED: "amber", BOOKED: "green", COMPLETED: "green", DECLINED: "gray", EXPIRED: "gray", CANCELLED: "red", CLOSED: "gray",
};
const VENUE_STATUS: Record<AdminVenue["status"], string> = { SUBMITTED: "To check", CHANGES_NEEDED: "Changes asked", APPROVED: "Approved", DECLINED: "Declined", NOT_STARTED: "Not sent" };
type Section = "bookings" | "venues" | "events";

function BookingView({ id, onBack }: { id: string; onBack: () => void }) {
  const canAct = usePermissions().has("verification.mutate");
  const confirm = useConfirm();
  const [booking, setBooking] = useState<AdminBooking | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setBooking(await homeCookAPI.booking(id));
    } catch (err) {
      setError(messageOf(err, "Could not load this booking"));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="space-y-4"><Button variant="ghost" onClick={onBack}>Back to bookings</Button><ErrorPanel message={error} onRetry={() => void load()} /></div>;
  if (!booking) return <LoadingPanel label="Loading booking…" />;
  const act = (action: "CANCEL" | "RETRY_REFUNDS" | "MESSAGE", ask: Parameters<typeof confirm.ask>[0]) =>
    confirm.ask({ ...ask, requireReason: true }, async (text) => setBooking(await homeCookAPI.actOnBooking(id, action, text)));
  const live = ["REQUESTED", "QUOTED", "BOOKED"].includes(booking.status);
  const refundsOpen = booking.status === "CANCELLED" && booking.payments.some((payment) => !["REFUNDED", "CANCELLED", "COMPLETED"].includes(payment.status));

  return (
    <div className="space-y-6">
      <Button variant="ghost" onClick={onBack}>Back to bookings</Button>
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black text-[#101820]">{booking.occasion}</h2>
            <p className="mt-1 text-sm text-slate-600">{METHOD_LABEL[booking.kind] ?? booking.kind} · {booking.reference} · {booking.storeName}</p>
          </div>
          <Badge tone={TONE[booking.status]}>{STATUS[booking.status]}</Badge>
        </div>
        {booking.balanceLate ? <Banner tone="warning" title="Balance is late">{formatMinor(booking.balanceInCents, booking.currency)} is overdue. The seller can cancel under their terms.</Banner> : null}
        {booking.cancelReason ? <Banner tone="info" title="Why it closed">{booking.cancelReason}{booking.refundPercent !== null ? ` Buyer refund: ${booking.refundPercent}%.` : ""}</Banner> : null}
        <KeyValue
          items={[
            { label: "When", value: `${booking.dateWords}, ${booking.fromTime}` },
            { label: "Guests", value: String(booking.guests) },
            { label: "Area", value: booking.area },
            { label: "Dietary needs", value: booking.dietary ?? "None given" },
            { label: "Buyer", value: [booking.buyer.name, booking.buyer.email, booking.buyer.phone].filter(Boolean).join(", ") },
            { label: "Address", value: booking.buyer.address ?? "Not given yet" },
            { label: "Paid", value: booking.quote ? `${formatMinor(booking.paidInCents, booking.currency)} of ${formatMinor(booking.totalInCents, booking.currency)}` : "No quote yet" },
          ]}
        />
        {booking.details ? <p className="whitespace-pre-line text-sm text-slate-700">{booking.details}</p> : null}
        <TextLink href={`/kitchens?kitchen=${encodeURIComponent(booking.vendorId)}`}>Open the kitchen</TextLink>
        {canAct ? (
          <div className="flex flex-wrap gap-3">
            {live ? <Button variant="danger" onClick={() => act("CANCEL", { title: "Cancel this booking?", description: `The buyer gets everything they paid back (${formatMinor(booking.paidInCents, booking.currency)}) and both sides are told why.`, confirmLabel: "Cancel and refund", tone: "danger", reasonLabel: "Why (both sides see this)" })}>Cancel and refund</Button> : null}
            {refundsOpen ? <Button onClick={() => act("RETRY_REFUNDS", { title: "Try the refunds again?", confirmLabel: "Try again", tone: "primary", reasonLabel: "Note for the audit log" })}>Try refunds again</Button> : null}
            <Button variant="secondary" onClick={() => act("MESSAGE", { title: "Message both sides", description: "The buyer gets an email and the seller an app alert.", confirmLabel: "Send", tone: "primary", reasonLabel: "Message" })}>Send a message</Button>
          </div>
        ) : null}
      </Card>

      {booking.quote ? (
        <>
          <h3 className="text-xl font-black text-[#101820]">Agreed quote</h3>
          <DataTable
            rows={booking.quote.lines.map((line, index) => ({ ...line, index }))}
            rowKey={(row) => String(row.index)}
            columns={[
              { key: "name", header: "Line", render: (row) => row.name },
              { key: "amount", header: "Price", render: (row) => formatMinor(row.amountInCents, booking.currency) },
            ]}
          />
          <p className="text-sm text-slate-600">{booking.quote.dateWords}, {booking.quote.fromTime} to {booking.quote.toTime}. Deposit {formatMinor(booking.quote.depositInCents, booking.currency)}. {booking.quote.termsInWords}</p>
        </>
      ) : null}

      <h3 className="text-xl font-black text-[#101820]">Payments</h3>
      <DataTable
        rows={booking.payments}
        rowKey={(row) => row.orderId}
        emptyTitle="Nothing paid yet"
        columns={[
          { key: "order", header: "Order", render: (row) => <TextLink href={`/orders/${row.orderId}`}>{row.orderNumber}</TextLink> },
          { key: "part", header: "Part", render: (row) => row.part },
          { key: "amount", header: "Amount", render: (row) => formatMinor(row.amountInCents, booking.currency) },
          { key: "status", header: "Status", render: (row) => row.status },
        ]}
      />

      <h3 className="text-xl font-black text-[#101820]">Messages</h3>
      <DataTable
        rows={booking.messages}
        rowKey={(row) => row.id}
        emptyTitle="No messages"
        columns={[
          { key: "from", header: "From", render: (row) => (row.from === "EKI" ? "Eki" : row.from === "SELLER" ? "Seller" : "Buyer") },
          { key: "body", header: "Message", render: (row) => <span className="whitespace-pre-line">{row.body}</span> },
          { key: "at", header: "Sent", render: (row) => formatDateTime(row.at) },
        ]}
      />
      {confirm.dialog}
    </div>
  );
}

function BookingList({ onOpen }: { onOpen: (id: string) => void }) {
  const [status, setStatus] = useState<BookingStatus | "">("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ items: AdminBookingRow[]; refundsToFinish: { id: string; reference: string }[] } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setData(null);
      setData(await homeCookAPI.bookings(status, q));
    } catch (err) {
      setError(messageOf(err, "Could not load bookings"));
    }
  }, [status, q]);
  useEffect(() => { void load(); }, [load]);
  const columns: Column<AdminBookingRow>[] = [
    { key: "ref", header: "Booking", render: (row) => <button type="button" className="text-left font-bold text-[#096B4A] hover:underline" onClick={() => onOpen(row.id)}>{row.reference}</button> },
    { key: "what", header: "What", render: (row) => <ShortText text={`${row.occasion} (${METHOD_LABEL[row.kind] ?? row.kind})`} /> },
    { key: "store", header: "Seller", render: (row) => <ShortText text={row.storeName} /> },
    { key: "date", header: "Day", render: (row) => `${formatDateUtc(row.date)} · ${row.guests} guests` },
    { key: "money", header: "Paid", render: (row) => (row.totalInCents ? `${formatMinor(row.paidInCents, row.currency)} of ${formatMinor(row.totalInCents, row.currency)}` : "No quote yet") },
    { key: "status", header: "Status", render: (row) => <Badge tone={TONE[row.status]}>{STATUS[row.status]}</Badge> },
  ];
  return (
    <div className="space-y-5">
      <StatusTabs tabs={[{ key: "", label: "All" }, ...(Object.keys(STATUS) as BookingStatus[]).map((key) => ({ key, label: STATUS[key] }))]} active={status} onChange={(key) => setStatus(key as BookingStatus | "")} />
      <SearchInput value={q} onChange={setQ} placeholder="Booking number or seller" />
      {data && data.refundsToFinish.length > 0 ? (
        <Banner tone="warning" title="Refunds to finish">
          {data.refundsToFinish.map((entry) => <button key={entry.id} type="button" className="mr-3 font-bold underline" onClick={() => onOpen(entry.id)}>{entry.reference}</button>)}
        </Banner>
      ) : null}
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : !data ? <LoadingPanel label="Loading bookings…" /> : <DataTable columns={columns} rows={data.items} rowKey={(row) => row.id} emptyTitle="No bookings here" />}
    </div>
  );
}

function Venues() {
  const canAct = usePermissions().has("verification.mutate");
  const confirm = useConfirm();
  const [status, setStatus] = useState<AdminVenue["status"]>("SUBMITTED");
  const [rows, setRows] = useState<AdminVenue[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setRows(null);
      setRows(await homeCookAPI.venues(status));
    } catch (err) {
      setError(messageOf(err, "Could not load venues"));
    }
  }, [status]);
  useEffect(() => { void load(); }, [load]);
  const decide = (venue: AdminVenue, decision: "APPROVED" | "CHANGES_NEEDED" | "DECLINED") =>
    confirm.ask(
      decision === "APPROVED"
        ? { title: `Approve ${venue.name}?`, description: "The host can open dates and sell seats there.", confirmLabel: "Approve", tone: "primary", requireReason: false }
        : { title: decision === "DECLINED" ? `Decline ${venue.name}?` : "Ask for a change", confirmLabel: decision === "DECLINED" ? "Decline" : "Send", tone: decision === "DECLINED" ? "danger" : "primary", requireReason: true, reasonLabel: "What the host needs to know" },
      async (text) => { await homeCookAPI.reviewVenue(venue.id, decision, text); await load(); },
    );
  const columns: Column<AdminVenue>[] = [
    { key: "name", header: "Place", render: (row) => <div><p className="font-bold">{row.name}</p><p className="text-sm text-slate-600">{row.kind} · up to {row.capacity} guests</p></div> },
    { key: "store", header: "Host", render: (row) => <TextLink href={`/kitchens?kitchen=${encodeURIComponent(row.vendorId)}`}>{row.storeName}</TextLink> },
    { key: "address", header: "Address", render: (row) => <div><p>{row.address}</p>{row.accessNotes ? <p className="text-sm text-slate-600">{row.accessNotes}</p> : null}</div> },
    { key: "proof", header: "Proof", render: (row) => (row.documentUrl ? <ExternalLink href={row.documentUrl}>Open document</ExternalLink> : "None sent") },
    { key: "sent", header: "Sent", render: (row) => formatDateTime(row.submittedAt) },
    ...(canAct && status === "SUBMITTED" ? [{ key: "act", header: "", render: (row: AdminVenue) => (
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => decide(row, "APPROVED")}>Approve</Button>
        <Button variant="secondary" onClick={() => decide(row, "CHANGES_NEEDED")}>Ask for a change</Button>
        <Button variant="danger" onClick={() => decide(row, "DECLINED")}>Decline</Button>
      </div>
    ) }] : []),
  ];
  return (
    <div className="space-y-5">
      <StatusTabs tabs={(Object.keys(VENUE_STATUS) as AdminVenue["status"][]).map((key) => ({ key, label: VENUE_STATUS[key] }))} active={status} onChange={(key) => setStatus(key as AdminVenue["status"])} />
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : !rows ? <LoadingPanel label="Loading venues…" /> : <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} emptyTitle="Nothing to check" />}
      {confirm.dialog}
    </div>
  );
}

function EventDates() {
  const canAct = usePermissions().has("verification.mutate");
  const confirm = useConfirm();
  const [rows, setRows] = useState<AdminEventDate[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setRows(await homeCookAPI.eventDates());
    } catch (err) {
      setError(messageOf(err, "Could not load event dates"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const cancel = (row: AdminEventDate) =>
    confirm.ask(
      { title: `Cancel ${row.title} on ${formatDateUtc(row.date)}?`, description: `${row.seatsPaid} paid ${row.seatsPaid === 1 ? "seat is" : "seats are"} refunded in full, and the host and guests are told why.`, confirmLabel: "Cancel and refund", tone: "danger", requireReason: true, reasonLabel: "Why (host and guests see this)" },
      async (text) => setRows((await homeCookAPI.cancelEventDate(row.id, text)).items),
    );
  const columns: Column<AdminEventDate>[] = [
    { key: "what", header: "Event", render: (row) => <div><p className="font-bold">{row.title}</p><p className="text-sm text-slate-600">{row.storeName} · {row.venueName}</p></div> },
    { key: "when", header: "When", render: (row) => `${formatDateUtc(row.date)}, ${row.fromTime} to ${row.toTime}` },
    { key: "seats", header: "Seats paid", render: (row) => `${row.seatsPaid} of ${row.capacity}${row.minGuests > 1 ? ` (needs ${row.minGuests})` : ""}` },
    { key: "price", header: "Per seat", render: (row) => formatMinor(row.priceInCents, row.currency) },
    { key: "status", header: "Status", render: (row) => (row.status === "CANCELLED" ? <Badge tone="red">Cancelled</Badge> : row.goAhead ? <Badge tone="green">Going ahead</Badge> : <Badge tone="amber">Selling</Badge>) },
    ...(canAct ? [{ key: "act", header: "", render: (row: AdminEventDate) => (row.status === "OPEN" ? <Button variant="danger" onClick={() => cancel(row)}>Cancel</Button> : row.cancelReason ?? "") }] : []),
  ];
  return (
    <div className="space-y-5">
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : !rows ? <LoadingPanel label="Loading dates…" /> : <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} emptyTitle="No event dates coming up" />}
      {confirm.dialog}
    </div>
  );
}

function BookingsAndEvents() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("booking");
  const section = (params.get("tab") as Section | null) ?? "bookings";
  return (
    <div className="space-y-6">
      <PageHeader title="Bookings and events" subtitle="Party orders, private chefs, dining venues and event dates." />
      {!selected ? (
        <StatusTabs
          tabs={[{ key: "bookings", label: "Bookings" }, { key: "venues", label: "Venues to check" }, { key: "events", label: "Event dates" }]}
          active={section}
          onChange={(key) => router.push(`/home-cook-bookings?tab=${key}`)}
        />
      ) : null}
      {selected ? <BookingView id={selected} onBack={() => router.push("/home-cook-bookings")} />
        : section === "venues" ? <Venues />
          : section === "events" ? <EventDates />
            : <BookingList onOpen={(id) => router.push(`/home-cook-bookings?booking=${encodeURIComponent(id)}`)} />}
    </div>
  );
}

export default function BookingsAndEventsPage() {
  return (
    <ProtectedRoute>
      <AdminLayout>
        <Suspense fallback={<LoadingPanel label="Loading…" />}><BookingsAndEvents /></Suspense>
      </AdminLayout>
    </ProtectedRoute>
  );
}
