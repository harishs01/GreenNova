import { useEffect, useRef, useState } from "react";
import { Leaf, X, ShoppingBag } from "lucide-react";
import { formatKg, formatPaise, toMinorUnits, potentialValue } from "../../services/marketplaceService";
import { sellerName } from "../../services/consumerCart";

export default function ProductDetailsModal({ product, inCart, onClose, onAdd, ready }) {
  const ref = useRef(null);
  const max = Math.max(0, product.remaining_quantity_g - inCart);
  const [quantity, setQuantity] = useState(() => String(Math.min(1000, max) / 1000));
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const grams = toMinorUnits(quantity, 3, 100_000_000);
  const valid = ready && grams !== null && grams <= max;
  return <dialog className="cn-dialog" ref={ref} aria-labelledby="cn-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="cn-dialog-head">
      <span className="cn-seller-label">{sellerName(product)}</span>
        {Number.isFinite(product.distance_km) && (
          <div style={{ color: "#176342", fontSize: 14, margin: "6px 0" }}>
            <strong>{product.distance_km < 0.01 ? "Under 10 m" : product.distance_km.toFixed(2) + " km"} away</strong>
            {" · Straight-line distance"}
          </div>
        )}
      <button type="button" aria-label="Close product details" className="cn-icon-btn" onClick={onClose}><X size={22}/></button>
    </div>
    <div className="cn-dialog-image"><Leaf size={60} strokeWidth={1.3}/><span>Product photo unavailable</span></div>
    <h2 id="cn-detail-title">{product.crop_name}</h2>
    {product.project_name && <p>{product.project_name}</p>}
    <strong className="cn-price">{formatPaise(product.price_per_kg_paise)}<small>/kg</small></strong>
    <p>{product.description || "No product description provided."}</p>
    <p>{formatKg(product.remaining_quantity_g)} listed · {formatKg(inCart)} in cart</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (valid) { onAdd(product, grams); onClose(); }
    }}>
      <label htmlFor="cn-detail-quantity">Quantity (kg)</label>
      <input id="cn-detail-quantity" inputMode="decimal" value={quantity}
        onChange={event => setQuantity(event.target.value)}/>
      {max > 0 && <p className="cn-muted">Up to {formatKg(max)} more can be added.</p>}
      {grams && grams > max && <p className="cn-unavailable">Quantity exceeds available stock.</p>}
      <div className="cn-summary-line"><span>Estimated value</span>
        <strong>{valid ? formatPaise(potentialValue(grams, product.price_per_kg_paise)) : "—"}</strong></div>
      <button type="submit" className="cn-primary" disabled={!valid}><ShoppingBag size={18}/>Add to Cart</button>
    </form>
  </dialog>;
}

