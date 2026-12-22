import { useEffect, useRef, useState } from "react";
import { Store, RefreshCw, Pause, Play, XCircle } from "lucide-react";
import {
  getSellerListings, updateListingStatus, formatKg, formatPaise, potentialValue,
} from "../../services/marketplaceService";
import { sellerError } from "../../services/sellerService";

export default function MarketplaceListings({ uid, mode, communityId, refresh, onChanged, onBrowse }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [retry, setRetry] = useState(0);
  const busy = useRef(false);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    getSellerListings(uid).then(data => {
      if (live) setItems(data.listings || []);
    }).catch(err => {
      if (live) setError(sellerError(err));
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [uid, refresh, retry, mode, communityId]);

  const own = items.filter(item => item.owner_type === mode &&
    (mode !== "community" || item.community_id === communityId));
  const visible = own.filter(item => filter === "all" || item.status === filter);
  const held = own.filter(x => ["active", "paused"].includes(x.status));
  const reserved = held.reduce((sum, x) => sum + x.remaining_quantity_g, 0);
  const potential = held.reduce((sum, x) => sum + potentialValue(x.remaining_quantity_g, x.price_per_kg_paise), 0);

  async function change(item, status) {
    if (busy.current) return;
    if (status === "cancelled" && !window.confirm(
      "Cancel this listing and return its unsold stock to inventory? This cannot be undone."
    )) return;
    busy.current = true;
    setBusyId(item.listing_id);
    setActionError("");
    try {
      const result = await updateListingStatus(uid, item, status);
      setItems(list => list.map(x => x.listing_id === result.listing_id ? result : x));
      onChanged(result);
    } catch (err) {
      setActionError(`${sellerError(err)}. Refreshing listing status before another change.`);
      setRetry(n => n + 1);
    } finally {
      busy.current = false;
      setBusyId(null);
    }
  }

  if (loading) return <div className="ss-empty" role="status">Loading marketplace listings...</div>;
  if (error) return <div className="ss-error" role="alert">{error}
    <button className="ss-secondary" onClick={() => setRetry(n => n + 1)}><RefreshCw size={16}/>Retry</button>
  </div>;

  return (
    <section className="ss-marketplace">
      <div className="ss-market-summary">
        <div><span>Active listings</span><strong>{own.filter(x => x.status === "active").length}</strong></div>
        <div><span>Stock held by listings</span><strong>{formatKg(reserved)}</strong></div>
        <div><span>Potential listing value</span><strong>{formatPaise(potential)}</strong></div>
      </div>
      <div className="ss-market-toolbar">
        <div className="ss-market-filters" aria-label="Filter listings">
          {["all", "active", "paused", "cancelled"].map(status =>
            <button key={status} type="button" aria-pressed={filter === status}
              className={filter === status ? "ss-market-filter active" : "ss-market-filter"}
              onClick={() => setFilter(status)}>{status}</button>)}
        </div>
        <button type="button" className="ss-secondary" onClick={onBrowse}><Store size={17}/>Browse Inventory</button>
      </div>
      {actionError && <div className="ss-error" role="alert">{actionError}</div>}
      {!visible.length && <div className="ss-empty">
        <Store size={40}/><h3>{own.length ? "No listings with this status" : "No marketplace listings yet"}</h3>
        <p>{own.length ? "Choose another filter." : "Select available produce in your inventory to create a listing."}</p>
      </div>}
      <div className="ss-card-grid">
        {visible.map(item => {
          const locked = busyId !== null;
          return <article className="ss-card ss-listing-card" key={item.listing_id}>
            <div className="ss-card-top">
              <Store size={24}/><span className={`ss-listing-status ss-status-${item.status}`}>{item.status}</span>
            </div>
            <h3>{item.crop_name}</h3>
            <p>{item.owner_type === "community" ? item.project_name : "Personal inventory"}</p>
            <div className="ss-stock-value">{formatPaise(item.price_per_kg_paise)}<small>/kg</small></div>
            {item.description && <p className="ss-listing-description">{item.description}</p>}
            <div className="ss-details">
              <div><span>Originally listed</span><strong>{formatKg(item.quantity_g)}</strong></div>
              <div><span>Remaining listed</span><strong>{formatKg(item.remaining_quantity_g)}</strong></div>
              <div><span>Potential value</span><strong>{formatPaise(potentialValue(item.remaining_quantity_g, item.price_per_kg_paise))}</strong></div>
            </div>
            {item.status !== "cancelled" && <div className="ss-market-actions">
              {item.status === "active" && <button disabled={locked} className="ss-secondary"
                onClick={() => change(item, "paused")}><Pause size={17}/>Pause</button>}
              {item.status === "paused" && <button disabled={locked} className="ss-secondary"
                onClick={() => change(item, "active")}><Play size={17}/>Resume</button>}
              <button disabled={locked} className="ss-market-cancel"
                onClick={() => change(item, "cancelled")}><XCircle size={17}/>Cancel</button>
            </div>}
            {busyId === item.listing_id && <p role="status">Updating...</p>}
          </article>;
        })}
      </div>
    </section>
  );
}
