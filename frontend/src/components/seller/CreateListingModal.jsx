import { useEffect, useRef, useState } from "react";
import { Store, X, AlertCircle } from "lucide-react";
import {
  createListing, savePendingListing, clearPendingListing,
  toMinorUnits, formatKg, formatPaise, potentialValue,
} from "../../services/marketplaceService";
import { sellerError } from "../../services/sellerService";

export default function CreateListingModal({ uid, source, recovery, onClose, onSuccess, onPending }) {
  const saved = recovery?.payload;
  const [quantity, setQuantity] = useState(saved ? String(saved.quantity_g / 1000) : "");
  const [price, setPrice] = useState(saved ? String(saved.price_per_kg_paise / 100)
    : source.expectedPrice > 0 ? String(source.expectedPrice / 100) : "");
  const [description, setDescription] = useState(saved?.description || "");
  const [pending, setPending] = useState(recovery || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const dialog = useRef(null);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  const grams = toMinorUnits(quantity, 3, 100_000_000);
  const paise = toMinorUnits(price, 2, 10_000_000);
  const valid = grams !== null && paise !== null &&
    grams <= source.available && description.trim().length <= 500;
  const estimate = grams && paise ? potentialValue(grams, paise) : 0;

  async function submit(event) {
    event.preventDefault();
    if ((!valid && !pending) || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError("");
    let entry = pending;
    try {
      if (!entry) {
        const payload = {
          ...(source.type === "community" ? {
            community_id: source.communityId, project_id: source.projectId,
            crop_name: source.cropName,
          } : { inventory_id: source.inventoryId }),
          request_id: crypto.randomUUID(),
          quantity_g: grams,
          price_per_kg_paise: paise,
          description: description.trim(),
        };
        entry = { source, payload };
        // No network request if a recoverable request cannot be saved.
        savePendingListing(uid, entry);
        setPending(entry);
        onPending(entry);
      }
    } catch (err) {
      setError("Unable to save a safe retry request. Check browser storage and try again.");
      busy.current = false;
      setLoading(false);
      return;
    }

    let result;
    try {
      result = await createListing(uid, source.type, entry.payload);
    } catch (err) {
      const status = err.response?.status;
      // A definitive validation/stock rejection may be corrected as a new request.
      // Keep unresolved requests for authentication, timeout or server errors.
      if ([400, 409, 422].includes(status)) {
        clearPendingListing(uid);
        setPending(null);
        onPending(null);
        setError(sellerError(err));
      } else {
        setError(`${sellerError(err)} — result not confirmed. Retry this saved request.`);
      }
      busy.current = false;
      setLoading(false);
      return;
    }

    clearPendingListing(uid);
    onPending(null);
    busy.current = false;
    setLoading(false);
    onSuccess(result);
  }

  return (
    <dialog ref={dialog} className="ss-modal ss-listing-modal"
      aria-labelledby="ss-listing-title" onCancel={(event) => {
        event.preventDefault(); if (!busy.current) onClose();
      }}>
      <form onSubmit={submit} noValidate>
        <div className="ss-modal-header">
          <Store size={25}/>
          <h2 id="ss-listing-title">Publish Marketplace Listing</h2>
          <button type="button" className="ss-icon-button" onClick={onClose}
            disabled={loading} aria-label="Close"><X size={22}/></button>
        </div>
        <div className="ss-listing-source">
          <span className="ss-badge">{source.type}</span>
          <h3>{source.cropName}</h3>
          <p>{source.label}</p>
          <strong>{formatKg(source.available)} available when opened</strong>
        </div>
        {pending && <div className="ss-market-notice" role="status">
          A publish request is saved. Retry the same quantity, price and request ID
          until its result is confirmed. You may close and resume from the dashboard.
        </div>}
        <label htmlFor="ss-list-qty">Quantity to list (kg)</label>
        <input id="ss-list-qty" type="text" inputMode="decimal" value={quantity}
          placeholder="e.g. 2.5" disabled={loading || !!pending}
          onChange={e => { setQuantity(e.target.value); setError(""); }}/>
        <label htmlFor="ss-list-price">Price per kg (₹)</label>
        <input id="ss-list-price" type="text" inputMode="decimal" value={price}
          placeholder="e.g. 60.00" disabled={loading || !!pending}
          onChange={e => { setPrice(e.target.value); setError(""); }}/>
        <label htmlFor="ss-list-description">Product description (optional)</label>
        <textarea id="ss-list-description" rows={3} maxLength={500} value={description}
          placeholder="Describe your produce and growing method accurately..."
          disabled={loading || !!pending} onChange={e => setDescription(e.target.value)}/>
        <div className="ss-allocation-summary">
          <div><span>Listing quantity</span><strong>{grams ? formatKg(grams) : "—"}</strong></div>
          <div><span>Potential value</span><strong>{formatPaise(estimate)}</strong></div>
        </div>
        {!pending && grams !== null && grams > source.available && (
          <p className="ss-error">Quantity exceeds the available stock.</p>
        )}
        <p className="ss-muted">Publishing reserves this stock. It does not record a sale or collect payment.</p>
        {error && <div className="ss-error" role="alert"><AlertCircle size={18}/>{error}</div>}
        <button className="ss-primary" type="submit" disabled={loading || (!valid && !pending)}>
          {loading ? "Publishing..." : pending ? "Retry Saved Request" : "Publish Listing"}
        </button>
      </form>
    </dialog>
  );
}
