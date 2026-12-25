import { useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import GrowerRequestPanel from "./GrowerRequestPanel";
import { sellerError } from "../../services/sellerService";
import { formatKg, formatPaise, toMinorUnits } from "../../services/marketplaceService";
import { sellerOffers, updateOffer, incomingBookings, sellerBookingAction } from "../../services/prebookingService";
import "../../styles/prebooking.css";

const statusText = { pending: "Awaiting acceptance", accepted: "Awaiting harvest",
  ready: "Ready for order", converted: "Order placed", rejected: "Rejected", cancelled: "Cancelled" };

export default function SellerPrebooking(props) {
  const [legacy, setLegacy] = useState(false);
  return <>
    {props.mode === "individual" && <GrowerRequestPanel {...props}/>}
    {props.mode === "community" && <p className="pb-notice">New consumer-led requests are available in the individual workspace. Existing community bookings can still be managed here.</p>}
    <details className="pb-legacy" onToggle={event => setLegacy(event.currentTarget.open)}>
      <summary>Manage existing grower-published bookings</summary>
      {legacy && <LegacySellerPrebooking {...props}/>}
    </details>
  </>;
}

function LegacySellerPrebooking({ uid, mode, communityId, refresh, onChange }) {
  const [offers, setOffers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [quantities, setQuantities] = useState({});
  const [dates, setDates] = useState({});
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const reload = () => setVersion(n => n + 1);
  useEffect(() => {
    let live = true;
    setLoading(true); setError("");
    const matches = row => row.owner_type === mode &&
      (mode !== "community" || row.community_id === communityId);
    Promise.all([sellerOffers(uid), incomingBookings(uid)])
      .then(([a,b]) => { if (live) { setOffers(a.offers.filter(matches)); setBookings(b.bookings.filter(matches)); } })
      .catch(err => { if (live) setError(sellerError(err)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [uid, mode, communityId, refresh, version]);

  async function perform(callback, message) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await callback(); setNotice(message); reload(); onChange?.();
    } catch (err) { setError(sellerError(err) + " Refresh to check the latest status before trying again."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="pb-workspace">
    <div className="pb-heading"><div><h2>Existing grower-published bookings</h2>
      <p>Manage offers and commitments created before the workflow update.</p></div>
      <button className="pb-secondary" disabled={busy || loading} onClick={reload}>Refresh</button></div>
    {error && <p role="alert" className="pb-error">{error}</p>}
    {notice && <p role="status" className="pb-notice">{notice}</p>}
    {loading ? <p role="status">Loading pre-bookings…</p> : <>
      <h3>My offers</h3>
      <div className="pb-grid">
        {offers.map(o => {
          const draft = dates[o.offer_id] || {};
          return <article className="pb-card" key={o.offer_id}>
            <div className="pb-heading"><strong>{o.crop_name}</strong><span className="pb-status">{o.status}</span></div>
            <p>{formatPaise(o.price_per_kg_paise)}/kg · {formatKg(o.booked_g)} / {formatKg(o.quantity_g)} committed</p>
            <progress max={o.quantity_g} value={o.booked_g}/>
            <label>Expected harvest<input type="date" value={draft.harvest ?? o.expected_harvest}
              disabled={busy} onChange={e=>setDates(d=>({...d,[o.offer_id]:{...draft,harvest:e.target.value}}))}/></label>
            <label>Booking deadline<input type="date" value={draft.deadline ?? o.booking_deadline}
              disabled={busy} onChange={e=>setDates(d=>({...d,[o.offer_id]:{...draft,deadline:e.target.value}}))}/></label>
            <div className="pb-actions">
              <button className="pb-secondary" disabled={busy || !(draft.harvest || draft.deadline)} onClick={()=>perform(
                ()=>updateOffer(uid,o.offer_id,{expected_harvest:draft.harvest ?? o.expected_harvest,booking_deadline:draft.deadline ?? o.booking_deadline}),"Dates updated.")}>Save dates</button>
              {o.status !== "closed" && <>
                {o.status === "open" && <button className="pb-secondary" disabled={busy} onClick={()=>perform(()=>updateOffer(uid,o.offer_id,{status:"paused"}),"Offer updated.")}>Pause</button>}
                <button className="pb-secondary" disabled={busy} onClick={()=>{if(window.confirm("Close this offer permanently? Existing bookings remain.")) perform(()=>updateOffer(uid,o.offer_id,{status:"closed"}),"Offer closed.");}}>Close</button>
              </>}
            </div>
          </article>;
        })}
        {!offers.length && <p>No offers yet.</p>}
      </div>
      <h3>Incoming bookings</h3>
      <div className="pb-grid">
        {bookings.map(b=>{
          const quantity = quantities[b.booking_id] ?? String(b.quantity_g/1000);
          const q = toMinorUnits(quantity,3,100000000);
          const act = (action, extra={})=>perform(()=>sellerBookingAction(uid,b.booking_id,{action,...extra}),"Booking updated.");
          return <article className="pb-card" key={b.booking_id}>
            <div className="pb-heading"><strong>{b.crop_name} · {formatKg(b.quantity_g)}</strong><span className="pb-status">{statusText[b.status] || b.status}</span></div>
            <p>#{b.booking_id.slice(0,10)} · {formatPaise(b.amount_paise)}</p>
            <p><CalendarDays size={15}/> Expected {b.expected_harvest}</p>
            {b.confirmed_quantity_g>0 && <p>Confirmed: {formatKg(b.confirmed_quantity_g)}</p>}
            {b.status==="pending" && <div className="pb-actions"><button className="pb-primary" disabled={busy} onClick={()=>act("accept")}>Accept</button></div>}
            {b.status==="accepted" && <>
              <label>Actual quantity available (kg)<input type="number" min="0.001" step="0.001" max={b.quantity_g/1000} value={quantity} disabled={busy} onChange={e=>setQuantities(v=>({...v,[b.booking_id]:e.target.value}))}/></label>
              <p>Allocate harvested stock in Inventory first. A smaller confirmed quantity requires the consumer's agreement.</p>
              <button className="pb-primary" disabled={busy || !q || q>b.quantity_g} onClick={()=>act("ready",{quantity_g:q})}>Reserve stock & mark ready</button>
            </>}
            {["pending","accepted","ready"].includes(b.status) && <button className="pb-secondary" disabled={busy} onClick={()=>{if(window.confirm("Reject this booking and release its reservation?"))act("reject");}}>Reject booking</button>}
          </article>;
        })}
        {!bookings.length && <p>No incoming bookings yet.</p>}
      </div>
    </>}
  </section>;
}
