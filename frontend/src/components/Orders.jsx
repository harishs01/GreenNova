import { useEffect, useRef, useState } from "react";
import api from "../services/api";
import { auth } from "../config/firebase";
import { formatKg, formatPaise } from "../services/marketplaceService";
import { sellerError } from "../services/sellerService";
import "../styles/orders.css";

async function send(uid, method, url, data) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== uid) throw new Error("Account changed.");
  const result = await api.request({ method, url, data, timeout: 30000,
    headers: { Authorization: "Bearer " + token } });
  if (auth.currentUser?.uid !== uid) throw new Error("Account changed.");
  return result.data;
}

function addressText(a) {
  return [a?.house_number, a?.formatted_address, a?.landmark].filter(Boolean).join(", ");
}

export function Checkout({ uid, address, details, onPlaced, onRefresh, disabled }) {
  const dialog = useRef(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const { lines, subtotalPaise } = details;
  const blocked = disabled || !address || !lines.length || lines.length > 20 ||
    lines.some(line => !line.valid || line.amount <= 0);
  const key = "gn:checkout:" + uid;
  async function submit() {
    if (blocked || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    let started = false;
    try {
      const { house_number, formatted_address, latitude, longitude } = address;
      const body = {
        address_id: address.id, payment_method: "cod",
        expected_address: { house_number, formatted_address, landmark: address.landmark || "", latitude, longitude },
        items: lines.map(line => ({ listing_id: line.listingId, quantity_g: line.quantityG,
          expected_price_per_kg_paise: line.listing.price_per_kg_paise }))
      };
      const fingerprint = JSON.stringify({address:address.id, updated:address.updated_at, items:body.items});
      const previous = JSON.parse(sessionStorage.getItem(key) || "null");
      const request_id = previous?.fingerprint === fingerprint ? previous.request_id : crypto.randomUUID();
      sessionStorage.setItem(key, JSON.stringify({fingerprint, request_id}));
      started = true;
      const receipt = await send(uid, "POST", "/orders", {...body, request_id});
      if (!receipt?.orders?.length || receipt.total_amount_paise !== subtotalPaise)
        throw new Error("Unexpected order receipt.");
      sessionStorage.removeItem(key);
      dialog.current?.close();
      onPlaced(receipt);
    } catch (err) {
      const code = err.response?.status;
      const unknown = started && (!code || code >= 500 || code === 408);
      setUncertain(unknown);
      setError(unknown ? "Confirmation interrupted. Retry this same order or check My orders before changing your cart." :
        started ? sellerError(err) : "Enable browser session storage to place an order.");
    } finally { lock.current = false; setBusy(false); }
  }

  return <>
    <p className="cn-muted">Cash on delivery · No extra delivery fee</p>
    {lines.length > 20 && <p role="alert">Choose up to 20 products per checkout.</p>}
    {lines.some(l => l.valid && !l.amount) && <p role="alert">Increase quantities with a zero total.</p>}
    <button type="button" className="cn-primary" disabled={blocked || busy}
      onClick={() => dialog.current.showModal()}>Checkout</button>
    <dialog ref={dialog} className="go-review go" aria-label="Review order"
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2>Review your order</h2>
      <strong>Deliver to {address?.label}</strong>
      <p>{addressText(address)}</p>
      {lines.map(l => <div className="go-row" key={l.listingId}>
        <span>{l.listing?.crop_name} · {formatKg(l.quantityG)}</span>
        <strong>{formatPaise(l.amount)}</strong>
      </div>)}
      <div className="go-row"><strong>Cash on delivery</strong><strong>{formatPaise(subtotalPaise)}</strong></div>
      <p>Each product is a separate order. Its seller receives your delivery address. Pay only for items delivered.</p>
      {error && <p role="alert">{error}</p>}
      <div className="go-actions">
        <button type="button" disabled={busy || blocked} onClick={submit}>
          {busy ? "Placing order…" : uncertain ? "Retry same order" : "Place order · " + formatPaise(subtotalPaise)}
        </button>
        <button type="button" disabled={busy} onClick={() => {
          dialog.current.close();
          if (error && !uncertain) onRefresh();
        }}>{error && !uncertain ? "Refresh cart" : "Back to cart"}</button>
      </div>
    </dialog>
  </>;
}

export function Orders({ uid, seller = false, mode, communityId, onChange }) {
  const [orders, setOrders] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    send(uid, "GET", seller ? "/seller/orders" : "/orders/my").then(data => {
      if (live) setOrders(data.orders);
    }).catch(err => { if (live) setError(sellerError(err)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [uid, seller, refresh]);
  async function act(order, action) {
    if (lock.current) return;
    const prompt = action === "fulfil" ? "Confirm delivery and cash collection of " + formatPaise(order.amount_paise) + "?"
      : action + " this order for " + order.crop_name + "?";
    if (!window.confirm(prompt.charAt(0).toUpperCase() + prompt.slice(1))) return;
    lock.current = true;
    setBusy(true); setError(""); setNote("");
    try {
      const result = await send(uid, "PATCH",
        seller ? "/seller/orders/" + order.order_id : "/orders/" + order.order_id + "/cancel",
        seller ? {action} : undefined);
      setOrders(rows => rows.map(row => row.order_id === result.order_id ? result : row));
      setNote(result.crop_name + " · " + result.status);
      onChange?.();
    } catch (err) { setError(sellerError(err) + " Refresh to check the current status."); }
    finally { lock.current = false; setBusy(false); }
  }
  const rows = orders.filter(o => !seller || (o.owner_type === mode &&
    (mode !== "community" || o.community_id === communityId)));
  return <section className="go go-list">
    <div className="go-row"><h2>{seller ? "Incoming orders" : "My orders"}</h2>
      <button type="button" disabled={loading || busy} onClick={() => setRefresh(n => n + 1)}>Refresh</button></div>
    {note && <p role="status">{note}</p>}
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Loading orders…</p> : !error && !rows.length ? <p>No orders yet.</p> :
      rows.map(o => {
        const open = ["pending","accepted"].includes(o.status);
        const actions = !open ? [] : !seller ? ["cancel"] :
          o.status === "pending" ? ["accept","reject"] : ["fulfil","reject"];
        return <article key={o.order_id}>
          <div className="go-row"><strong>{o.crop_name} · {formatKg(o.quantity_g)}</strong>
            <span className="go-state">{o.status}</span></div>
          <p>#{o.order_id.slice(0,10)} · {new Date(o.created_at).toLocaleString("en-IN")} · {o.community_name || "Individual grower"}</p>
          {o.delivery_address && <p>Deliver to {addressText(o.delivery_address)}</p>}
          <strong>{formatPaise(o.amount_paise)}</strong>
          {o.payment_method === "cod" && <> · {o.payment_status === "void" ? "No payment due" :
            o.payment_status === "collected" ? "Cash collected" : "Cash on delivery"}</>}
          {!!actions.length && <div className="go-actions">{actions.map(a =>
            <button type="button" key={a} disabled={busy || loading || Boolean(error)} onClick={() => act(o,a)}>
              {{cancel:"Cancel order",accept:"Accept",reject:"Reject",fulfil:"Delivered & cash collected"}[a]}
            </button>)}</div>}
        </article>;
      })}
  </section>;
}
