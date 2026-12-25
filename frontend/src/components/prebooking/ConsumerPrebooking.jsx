import { useEffect, useRef, useState } from "react";
import { Sprout, CalendarDays, MapPin } from "lucide-react";
import { formatKg, formatPaise, toMinorUnits } from "../../services/marketplaceService";
import { sellerError } from "../../services/sellerService";
import {
  discoverGrowers, createProduceRequest, myProduceRequests, cancelProduceRequest,
  myBookings, cancelBooking, confirmProduceRequest,
} from "../../services/prebookingService";
import { Checkout } from "../Orders";
import "../../styles/prebooking.css";

const statusText = { pending: "Awaiting grower response", quoted: "Awaiting your price confirmation", accepted: "Awaiting harvest",
  ready: "Ready for order", converted: "Order placed", rejected: "Rejected", cancelled: "Cancelled" };
const currentDate = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata",
    year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = type => parts.find(p => p.type === type)?.value;
  return [get("year"), get("month"), get("day")].join("-");
};
const blank = { crop: "", quantity: "", date: "", notes: "" };
const storageKey = uid => "gn:produce-request:" + uid;
function readPending(uid) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey(uid)) || "null");
    return saved?.payload?.request_id && saved?.payload?.grower_id ? saved : null;
  } catch { return null; }
}

export default function ConsumerPrebooking({uid, page, address, onRefresh, onPlaced}) {
  const [growers, setGrowers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [sort, setSort] = useState("nearest");
  const [selected, setSelected] = useState("");
  const [form, setForm] = useState(blank);
  const [pending, setPending] = useState(() => readPending(uid));
  const [hasAddress, setHasAddress] = useState(false);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const reload = () => setVersion(v => v + 1);
  const addressId = address?.id;
  useEffect(() => {
    let live = true;
    setLoading(true); setError("");
    if (page === "bookings") {
      setBookings([]);
      Promise.allSettled([myProduceRequests(uid), myBookings(uid)]).then(results => {
        if (!live) return;
        const rows = results.flatMap(result => result.status === "fulfilled" ? result.value.bookings || [] : []);
        rows.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
        setBookings(rows);
        if (results.some(r => r.status === "rejected"))
          setError("Some pre-bookings could not be loaded. Refresh to try again.");
      }).finally(() => { if (live) setLoading(false); });
    } else {
      setGrowers([]); setHasAddress(false);
      discoverGrowers(uid, sort).then(data => {
        if (!live) return;
        setGrowers(data.growers || []);
        setHasAddress(data.has_delivery_address === true);
      }).catch(err => { if (live) setError(sellerError(err)); })
        .finally(() => { if (live) setLoading(false); });
    }
    return () => { live = false; };
  }, [uid, page, addressId, address?.latitude, address?.longitude, sort, version]);

  const chosen = growers.find(g => g.grower_id === selected);
  const grams = toMinorUnits(form.quantity, 3, 100000000);
  const valid = Boolean(chosen && addressId && hasAddress && !loading &&
    form.crop.trim().length >= 2 && form.crop.trim().length <= 100 &&
    grams &&
    form.date >= currentDate() && form.notes.length <= 500);
  const field = (key, value) => setForm(f => ({...f, [key]: value}));

  async function sendRequest(saved) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    let started = false;
    try {
      // Keep the same request ID and payload if the connection is interrupted.
      sessionStorage.setItem(storageKey(uid), JSON.stringify(saved));
      setPending(saved);
      started = true;
      const result = await createProduceRequest(uid, saved.payload);
      if (!result?.booking_id) throw new Error("Request confirmation unavailable.");
      try { sessionStorage.removeItem(storageKey(uid)); } catch { /* a retry remains idempotent */ }
      setPending(null); setSelected(""); setForm(blank);
      setNotice("Request sent. Track it in My Pre-Bookings.");
      reload();
    } catch (err) {
      const code = err.response?.status;
      if (!started) setError("Enable browser session storage before sending a request.");
      else if ([400, 404, 409, 422].includes(code)) {
        try { sessionStorage.removeItem(storageKey(uid)); } catch { /* existing ID remains safe */ }
        setPending(null); setError(sellerError(err));
      } else {
        setError("Confirmation interrupted. Retry the saved request with the same details, or check My Pre-Bookings.");
      }
    } finally { lock.current = false; setBusy(false); }
  }

  function submit(event) {
    event.preventDefault();
    if (!valid || busy || pending) return;
    sendRequest({name: chosen.name, payload: {
      grower_id: chosen.grower_id, request_id: crypto.randomUUID(),
      crop_name: form.crop.trim(), quantity_g: grams,
      required_date: form.date, notes: form.notes.trim(),
    }});
  }

  async function confirmPrice(b) {
    if (lock.current || b.status !== "quoted" || b.flow !== "consumer_request"
        || !Number.isSafeInteger(b.price_per_kg_paise) || b.price_per_kg_paise <= 0
        || !Number.isSafeInteger(b.amount_paise) || b.amount_paise <= 0
        || !window.confirm("Confirm this booking for " + formatPaise(b.amount_paise) + "?")) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await confirmProduceRequest(uid, b.booking_id, b.price_per_kg_paise);
      setNotice("Booking confirmed. Awaiting harvest.");
      reload(); onRefresh?.();
    } catch (err) {
      setError(sellerError(err) + " Refresh to check the latest status.");
    } finally { lock.current = false; setBusy(false); }
  }

  async function cancel(b) {
    if (lock.current || !window.confirm("Cancel this pre-booking?")) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const action = b.flow === "consumer_request" ? cancelProduceRequest : cancelBooking;
      await action(uid, b.booking_id);
      setNotice("Pre-booking cancelled."); reload(); onRefresh?.();
    } catch (err) { setError(sellerError(err) + " Refresh to check the latest status."); }
    finally { lock.current = false; setBusy(false); }
  }

  return <section className="pb-workspace">
    <div className="pb-heading"><div><h2>{page === "bookings" ? "My Pre-Bookings" : "Find a Grower"}</h2>
      <p>{page === "bookings" ? "Track requests and place an order after the harvest." : "Choose a grower and request the produce you need. No payment now."}</p></div>
      <button className="pb-secondary" onClick={reload} disabled={loading || busy}>Refresh</button></div>
    {error && <p className="pb-error" role="alert">{error}</p>}
    {notice && <p className="pb-notice" role="status">{notice}</p>}
    {page !== "bookings" && pending && <div className="pb-card">
      <strong>Unconfirmed request to {pending.name || "grower"}</strong>
      <p>{pending.payload.crop_name} · {formatKg(pending.payload.quantity_g)}</p>
      <p>Retry the same request to avoid creating a duplicate.</p>
      <button className="pb-primary" disabled={busy} onClick={() => sendRequest(pending)}>Retry saved request</button>
    </div>}
    {loading ? <p role="status">Loading…</p> : page !== "bookings" ? <>
      {(!addressId || !hasAddress) && <p className="pb-notice">You can browse all growers. Select a valid delivery address above to send a request and see distances.</p>}
      <div className="pb-heading">
        <strong>{growers.length} {growers.length === 1 ? "grower" : "growers"} accepting requests</strong>
        <label>Show growers<select aria-label="Show growers" value={sort} disabled={busy}
          onChange={e => setSort(e.target.value)}>
          <option value="nearest">Nearest first</option><option value="all">All growers (A–Z)</option>
        </select></label>
      </div>
      <div className="pb-grid">{growers.map(g => <article className="pb-card" key={g.grower_id}>
        <div className="pb-heading"><div className="pb-crop-icon"><Sprout size={26}/></div><span className="pb-status">Accepting requests</span></div>
        <h3>{g.name}</h3>
        <p><MapPin size={15}/> {[g.public_area, g.distance_km == null ? "Distance unavailable" : "Approx. " + g.distance_km + " km away"].filter(Boolean).join(" · ")}</p>
        <div className="pb-form-grid pb-metrics">
          <div><strong>{formatKg(g.total_harvested_g || 0)}</strong><span>Recorded harvest</span></div>
          <div><strong>{g.completed_orders || 0}</strong><span>Completed orders</span></div>
        </div>
        <div><strong>Currently growing</strong><p>{g.current_crops?.length ? g.current_crops.join(", ") : "No crops recorded yet"}</p></div>
        {g.within_delivery_radius === false && <p>Outside current delivery coverage. Delivery must be confirmed before the order.</p>}
        <button className="pb-primary" type="button" disabled={busy || Boolean(pending) || !addressId || !hasAddress}
          onClick={() => { setSelected(g.grower_id); setForm(blank); setNotice(""); }}>Request produce</button>
        {selected === g.grower_id && <form className="pb-request-form" onSubmit={submit}>
          <h3>Request from {g.name}</h3>
          <label>Crop name<input required minLength={2} maxLength={100} value={form.crop}
            placeholder="e.g. Tomato" list={"pb-crops-" + g.grower_id} disabled={busy || Boolean(pending)} onChange={e => field("crop", e.target.value)}/></label>
          <datalist id={"pb-crops-" + g.grower_id}>{(g.current_crops || []).map(c => <option key={c} value={c}/>)}</datalist>
          <div className="pb-form-grid">
            <label>Quantity (kg)<input type="number" min="0.001" max="100000" step="0.001" required value={form.quantity} disabled={busy || Boolean(pending)} onChange={e => field("quantity", e.target.value)}/></label>
          </div>
          <label>Required date<input type="date" min={currentDate()} required value={form.date} disabled={busy || Boolean(pending)} onChange={e => field("date", e.target.value)}/></label>
          <label>Notes (optional)<textarea maxLength={500} rows={2} value={form.notes} disabled={busy || Boolean(pending)} onChange={e => field("notes", e.target.value)} placeholder="Any special requirements"/></label>
          <p>The grower will propose a price for your confirmation.</p>
          <div className="pb-actions">
            <button className="pb-primary" type="submit" disabled={!valid || busy || Boolean(pending)}>{busy ? "Sending…" : "Send request"}</button>
            <button className="pb-secondary" type="button" disabled={busy} onClick={() => { setSelected(""); setForm(blank); }}>Close</button>
          </div>
        </form>}
      </article>)}</div>
      {!growers.length && !error && <p className="pb-card">No growers are accepting requests right now.</p>}
    </> : <div className="pb-grid">
      {bookings.map(b => {
        const ready = b.status === "ready";
        const line = { listingId: b.checkout_listing_id, quantityG: b.confirmed_quantity_g,
          listing: { crop_name: b.crop_name, price_per_kg_paise: b.price_per_kg_paise }, amount: b.amount_paise, valid: ready };
        return <article className="pb-card" key={b.booking_id}>
          <div className="pb-heading"><strong>{b.crop_name} · {formatKg(b.quantity_g)}</strong><span className="pb-status">{statusText[b.status] || b.status}</span></div>
          <p>{b.community_name || b.seller_name} · #{b.booking_id.slice(0,10)}</p>
          <p><CalendarDays size={15}/> {b.flow === "consumer_request" ? "Required by" : "Expected harvest"}: {b.required_date || b.expected_harvest}</p>
          {b.flow === "consumer_request" && (b.status === "pending" || b.price_per_kg_paise == null)
            ? <p>{b.status === "cancelled" || b.status === "rejected" ? "No price confirmed." : "Waiting for the grower to propose a price."}</p>
            : <strong>{formatPaise(b.price_per_kg_paise)}/kg · {formatPaise(b.amount_paise)} total</strong>}
          {b.flow === "consumer_request" && b.status === "quoted" &&
            <button className="pb-primary" disabled={busy || !b.price_per_kg_paise || !b.amount_paise}
              onClick={() => confirmPrice(b)}>Confirm booking</button>}
          {b.notes && <p>{b.notes}</p>}
          {ready && <>
            <p>Actual reserved quantity: {formatKg(b.confirmed_quantity_g)}.</p>
            {b.confirmed_quantity_g < b.quantity_g && <p className="pb-notice">Partial harvest. Accept this reduced quantity by checking out, or cancel.</p>}
            {!address && <p>Select a delivery address above to check out.</p>}
            <Checkout uid={uid} address={address} details={{lines:[line], subtotalPaise:b.amount_paise}} disabled={busy || !address}
              onRefresh={() => { reload(); onRefresh?.(); }} onPlaced={receipt => { reload(); onPlaced?.(receipt); }}/>
          </>}
          {b.status === "converted" && <p>Order #{b.order_id?.slice(0,10)} · Track payment and delivery in My orders.</p>}
          {["pending","quoted","accepted","ready"].includes(b.status) && <button className="pb-secondary" disabled={busy} onClick={() => cancel(b)}>{b.status === "quoted" ? "Decline price" : "Cancel booking"}</button>}
        </article>;
      })}
      {!bookings.length && !error && <p className="pb-card">You have no pre-bookings yet.</p>}
    </div>}
  </section>;
}
