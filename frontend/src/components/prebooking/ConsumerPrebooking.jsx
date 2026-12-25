import { useEffect, useRef, useState } from "react";
import { Sprout, CalendarDays, MapPin } from "lucide-react";
import { formatKg, formatPaise, potentialValue, toMinorUnits } from "../../services/marketplaceService";
import { sellerError } from "../../services/sellerService";
import { browseOffers, myBookings, createBooking, cancelBooking } from "../../services/prebookingService";
import { Checkout } from "../Orders";
import "../../styles/prebooking.css";

const statusText = { pending: "Awaiting grower acceptance", accepted: "Awaiting harvest",
  ready: "Ready for order", converted: "Order placed", rejected: "Rejected", cancelled: "Cancelled" };

export default function ConsumerPrebooking({uid, page, address, onRefresh, onPlaced}) {
  const [offers,setOffers]=useState([]);
  const [bookings,setBookings]=useState([]);
  const [quantities,setQuantities]=useState({});
  const [query,setQuery]=useState("");
  const [type,setType]=useState("all");
  const [sort,setSort]=useState("nearest");
  const [version,setVersion]=useState(0);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const reload=()=>setVersion(v=>v+1);
  const addressId=address?.id;
  useEffect(()=>{
    let live=true; setLoading(true); setError(""); setOffers([]);
    Promise.all([myBookings(uid), page==="prebooking" && addressId ? browseOffers(uid,addressId) : Promise.resolve({offers:[]})])
      .then(([a,b])=>{if(live){setBookings(a.bookings);setOffers(b.offers);}})
      .catch(err=>{if(live)setError(sellerError(err));})
      .finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[uid,page,addressId,version]);
  async function perform(work,message) {
    if(lock.current) return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try { await work();setNotice(message);reload(); }
    catch(err){setError(sellerError(err)+" Refresh to check the latest status.");}
    finally{lock.current=false;setBusy(false);}
  }
  const visible=offers.filter(o=>(type==="all"||o.owner_type===type)&&
    [o.crop_name,o.seller_name,o.community_name,o.project_name].some(v=>String(v||"").toLowerCase().includes(query.trim().toLowerCase())));
  if(sort==="price") visible.sort((a,b)=>a.price_per_kg_paise-b.price_per_kg_paise);
  if(sort==="harvest") visible.sort((a,b)=>a.expected_harvest.localeCompare(b.expected_harvest));
  return <section className="pb-workspace">
    <div className="pb-heading"><div><h2>{page==="bookings"?"My Pre-Bookings":"Upcoming Harvests"}</h2>
      <p>{page==="bookings"?"Track bookings and place an order after the harvest.":"Book future produce from nearby growers. No payment now."}</p></div>
      <button className="pb-secondary" onClick={reload} disabled={loading||busy}>Refresh</button></div>
    {error && <p className="pb-error" role="alert">{error}</p>}
    {notice && <p className="pb-notice" role="status">{notice}</p>}
    {loading ? <p role="status">Loading pre-bookings…</p> : page==="prebooking" ? <>
      {!addressId ? <div className="pb-card"><Sprout size={32}/><h3>Select your delivery address above</h3><p>We'll show offers from growers serving your address.</p></div> : <>
        <div className="pb-actions pb-filters">
          <input type="search" placeholder="Search crops or growers" aria-label="Search upcoming harvests" value={query} onChange={e=>setQuery(e.target.value)}/>
          <select aria-label="Grower type" value={type} onChange={e=>setType(e.target.value)}><option value="all">All growers</option><option value="individual">Individual</option><option value="community">Community</option></select>
          <select aria-label="Sort offers" value={sort} onChange={e=>setSort(e.target.value)}><option value="nearest">Nearest first</option><option value="price">Lowest price</option><option value="harvest">Earliest harvest</option></select>
        </div>
        <div className="pb-grid">{visible.map(o=>{
          const value=quantities[o.offer_id]??"";
          const q=toMinorUnits(value,3,100000000);
          const booked=bookings.some(b=>b.offer_id===o.offer_id);
          return <article className="pb-card" key={o.offer_id}>
            <div className="pb-crop-icon"><Sprout size={28}/></div><h3>{o.crop_name}</h3>
            <p>{o.community_name||o.seller_name} {o.project_name && "· "+o.project_name}</p>
            <p><MapPin size={15}/> {o.distance_km} km · {o.owner_type==="community"?"Community":"Individual grower"}</p>
            <strong className="pb-price">{formatPaise(o.price_per_kg_paise)}/kg</strong>
            <p><CalendarDays size={15}/> Expected harvest: {o.expected_harvest}</p>
            <p>Booking closes: {o.booking_deadline}</p>
            <progress max={o.quantity_g} value={o.booked_g}/>
            <strong>{formatKg(o.available_g)} available for booking</strong>
            <label>Quantity (kg)<input type="number" min="0.001" step="0.001" max={o.available_g/1000}
              disabled={booked||busy} value={value} onChange={e=>setQuantities(v=>({...v,[o.offer_id]:e.target.value}))}/></label>
            <p>Estimated total: {q ? formatPaise(potentialValue(q,o.price_per_kg_paise)) : "—"}</p>
            <button className="pb-primary" disabled={booked||busy||error!==""||!q||q>o.available_g||potentialValue(q,o.price_per_kg_paise)<=0} onClick={()=>{
              if(window.confirm("Request "+formatKg(q)+" of "+o.crop_name+"? No payment now. Harvest may be delayed or reduced."))
                perform(()=>createBooking(uid,{offer_id:o.offer_id,quantity_g:q,expected_price_per_kg_paise:o.price_per_kg_paise}),"Booking requested. Check My Pre-Bookings.");
            }}>{booked?"Already booked":"Request pre-booking"}</button>
          </article>;
        })}</div>
        {!visible.length && <p className="pb-card">No matching upcoming harvests for this address.</p>}
      </>}
    </> : <div className="pb-grid">
      {bookings.map(b=>{
        const ready=b.status==="ready";
        const line={listingId:b.checkout_listing_id,quantityG:b.confirmed_quantity_g,
          listing:{crop_name:b.crop_name,price_per_kg_paise:b.price_per_kg_paise},amount:b.amount_paise,valid:ready};
        return <article className="pb-card" key={b.booking_id}>
          <div className="pb-heading"><strong>{b.crop_name} · {formatKg(b.quantity_g)}</strong><span className="pb-status">{statusText[b.status]||b.status}</span></div>
          <p>{b.community_name||b.seller_name} · #{b.booking_id.slice(0,10)}</p>
          <p><CalendarDays size={15}/> Expected harvest: {b.expected_harvest}</p>
          <strong>{formatPaise(b.amount_paise)}</strong>
          {ready && <>
            <p>Actual reserved quantity: {formatKg(b.confirmed_quantity_g)}.</p>
            {b.confirmed_quantity_g<b.quantity_g && <p className="pb-notice">Partial harvest. Accept this reduced quantity by checking out, or cancel.</p>}
            {!address && <p>Select a delivery address above to check out.</p>}
            <Checkout uid={uid} address={address} details={{lines:[line],subtotalPaise:b.amount_paise}} disabled={busy||!address}
              onRefresh={()=>{reload();onRefresh?.();}} onPlaced={onPlaced}/>
          </>}
          {b.status==="converted" && <p>Order #{b.order_id?.slice(0,10)} · Track payment and delivery in My orders.</p>}
          {["pending","accepted","ready"].includes(b.status)&&<button className="pb-secondary" disabled={busy} onClick={()=>{
            if(window.confirm("Cancel this booking?")) perform(()=>cancelBooking(uid,b.booking_id),"Booking cancelled.");
          }}>Cancel booking</button>}
        </article>;
      })}
      {!bookings.length&&<p className="pb-card">You haven't booked any upcoming harvests yet.</p>}
    </div>}
  </section>;
}
