import { useEffect, useRef, useState } from "react";
import { CalendarDays, Sprout } from "lucide-react";
import { getGardenPlants } from "../../services/gardenService";
import { getCommunityInventory, sellerError } from "../../services/sellerService";
import { formatKg, formatPaise, toMinorUnits } from "../../services/marketplaceService";
import { sellerOffers, publishOffer, updateOffer, incomingBookings, sellerBookingAction } from "../../services/prebookingService";
import "../../styles/prebooking.css";

const currentDate = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const blank = { source: "", quantity: "", price: "", harvest: "", deadline: "" };
const statusText = { pending: "Awaiting acceptance", accepted: "Awaiting harvest",
  ready: "Ready for order", converted: "Order placed", rejected: "Rejected", cancelled: "Cancelled" };

export default function SellerPrebooking({ uid, mode, communityId, refresh, onChange }) {
  const [offers, setOffers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [sources, setSources] = useState([]);
  const [form, setForm] = useState(blank);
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
    const cropSources = mode === "individual" ? getGardenPlants().then(garden =>
      (garden.active_plants || []).filter(p => !p.community_id && p.owner_type !== "community").map(p => ({
        key: p.plant_id, label: p.crop_name + " · " + (p.garden_name || "My garden"),
        harvest: p.expected_harvest_at?.slice(0,10), payload: {owner_type: mode, plant_id: p.plant_id}
      }))) : getCommunityInventory(communityId).then(stock =>
        (stock.inventory || []).filter(p => p.project_status === "cultivating" && p.can_manage_sales &&
          Math.min(p.committed_g, p.target_g) > 0).map(p => ({
          key: JSON.stringify([p.project_id,p.crop_name]), cap: Math.min(p.committed_g,p.target_g),
          label: p.crop_name + " · " + p.project_name,
          payload: {owner_type: mode, community_id: communityId, project_id: p.project_id, crop_name: p.crop_name}
        })));
    Promise.all([sellerOffers(uid), incomingBookings(uid), cropSources])
      .then(([a,b,c]) => { if (live) { setOffers(a.offers.filter(matches)); setBookings(b.bookings.filter(matches)); setSources(c); } })
      .catch(err => { if (live) setError(sellerError(err)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [uid, mode, communityId, refresh, version]);

  const chosen = sources.find(s => s.key === form.source);
  const grams = toMinorUnits(form.quantity, 3, 100000000);
  const price = toMinorUnits(form.price, 2, 10000000);
  const field = (key, value) => setForm(f => ({...f, [key]: value}));
  const valid = chosen && grams && price && (!chosen.cap || grams <= chosen.cap) &&
    form.harvest >= currentDate() && form.deadline >= currentDate() && form.deadline <= form.harvest;

  async function perform(callback, message) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      await callback(); setNotice(message); reload(); onChange?.();
    } catch (err) { setError(sellerError(err) + " Refresh to check the latest status before trying again."); }
    finally { lock.current = false; setBusy(false); }
  }
  function create(e) {
    e.preventDefault();
    if (!valid) return;
    perform(async () => {
      await publishOffer(uid, {...chosen.payload, quantity_g: grams,
        price_per_kg_paise: price, expected_harvest: form.harvest, booking_deadline: form.deadline});
      setForm(blank);
    }, "Pre-booking offer published.");
  }
  const sourceAlreadyOffered = s => offers.some(o => mode === "individual" ? o.plant_id === s.key :
    o.project_id === s.payload.project_id && o.crop_name === s.payload.crop_name);
  const availableSources = sources.filter(s => !sourceAlreadyOffered(s));

  return <section className="pb-workspace">
    <div className="pb-heading"><div><h2>Pre-Booking Management</h2>
      <p>Offer future harvests, then reserve real inventory after harvest.</p></div>
      <button className="pb-secondary" disabled={busy || loading} onClick={reload}>Refresh</button></div>
    {error && <p role="alert" className="pb-error">{error}</p>}
    {notice && <p role="status" className="pb-notice">{notice}</p>}
    {loading ? <p role="status">Loading pre-bookings…</p> : <>
      <form className="pb-card pb-form" onSubmit={create}>
        <h3><Sprout size={20}/> Publish upcoming harvest</h3>
        <label>Growing crop<select required value={form.source} disabled={busy} onChange={e => {
          const selected = sources.find(s => s.key === e.target.value);
          setForm({...blank, source: e.target.value, harvest: selected?.harvest || ""});
        }}>
          <option value="">Select a crop</option>
          {availableSources.map(s => <option value={s.key} key={s.key}>{s.label}</option>)}
        </select></label>
        {!availableSources.length && <p>No new eligible growing crops. Each crop has one offer.</p>}
        {chosen?.cap && <p>Maximum community commitment: {formatKg(chosen.cap)}</p>}
        <div className="pb-form-grid">
          <label>Quantity (kg)<input type="number" min="0.001" step="0.001" required value={form.quantity} onChange={e=>field("quantity",e.target.value)} disabled={busy}/></label>
          <label>Price (₹/kg)<input type="number" min="0.01" step="0.01" required value={form.price} onChange={e=>field("price",e.target.value)} disabled={busy}/></label>
          <label>Expected harvest<input type="date" min={currentDate()} required value={form.harvest} onChange={e=>field("harvest",e.target.value)} disabled={busy}/></label>
          <label>Booking deadline<input type="date" min={currentDate()} max={form.harvest || undefined} required value={form.deadline} onChange={e=>field("deadline",e.target.value)} disabled={busy}/></label>
        </div>
        <button className="pb-primary" disabled={!valid || busy || (chosen && sourceAlreadyOffered(chosen))} type="submit">Publish pre-booking</button>
      </form>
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
                <button className="pb-secondary" disabled={busy} onClick={()=>perform(()=>updateOffer(uid,o.offer_id,{status:o.status==="open"?"paused":"open"}),"Offer updated.")}>{o.status==="open"?"Pause":"Open"}</button>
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
