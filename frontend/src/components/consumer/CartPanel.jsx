import { Minus, Plus, ShoppingBag, Trash2, AlertCircle } from "lucide-react";
import { formatKg, formatPaise } from "../../services/marketplaceService";
import { sellerName } from "../../services/consumerCart";

export default function CartPanel({ details, ready, onQuantity, onRemove, onBrowse }) {
  const { lines, invalidCount, subtotalPaise } = details;

  if (!lines.length) return <section className="cn-empty">
    <ShoppingBag size={48}/><h2>Your cart is empty</h2>
    <p>Browse the marketplace and add produce to your cart.</p>
    <button type="button" className="cn-primary" onClick={onBrowse}>Explore Marketplace</button>
  </section>;

  return <section className="cn-cart-layout">
    <div className="cn-cart-list">
      {!ready && <p className="cn-alert" role="status"><AlertCircle size={19}/>
        Refresh the marketplace to check current availability and prices.</p>}
      {ready && invalidCount > 0 && <p className="cn-alert" role="alert">
        <AlertCircle size={19}/>Some cart items are no longer available in the selected quantity.
      </p>}
      {lines.map(line => {
        const { listing, quantityG, listingId, valid, amount } = line;
        return <article className="cn-cart-row" key={listingId}>
          <div className="cn-cart-item-icon"><ShoppingBag size={27}/></div>
          <div className="cn-cart-info">
            <h3>{listing?.crop_name || "Saved product"}</h3>
            {listing && <p>{sellerName(listing)} · {formatPaise(listing.price_per_kg_paise)}/kg</p>}
            <p>{formatKg(quantityG)} in cart</p>
            {ready && !valid && <p className="cn-unavailable">
              {listing ? `Only ${formatKg(listing.remaining_quantity_g)} currently available.`
                : "Listing no longer available."}</p>}
            {ready && listing && !valid && <button type="button" className="cn-secondary"
              onClick={() => onQuantity(listing, listing.remaining_quantity_g)}>Use available quantity</button>}
            <div className="cn-stepper">
              <button type="button" aria-label={`Reduce ${listing?.crop_name || "item"} quantity`}
                disabled={!ready || !valid || quantityG <= 1}
                onClick={() => onQuantity(listing, Math.max(1, quantityG - 250))}><Minus size={16}/></button>
              <span>{formatKg(quantityG)}</span>
              <button type="button" aria-label={`Increase ${listing?.crop_name || "item"} quantity`}
                disabled={!ready || !valid || quantityG >= (listing?.remaining_quantity_g || 0)}
                onClick={() => onQuantity(listing, Math.min(listing.remaining_quantity_g, quantityG + 250))}><Plus size={16}/></button>
            </div>
          </div>
          <div className="cn-cart-side">
            <strong>{ready && valid ? formatPaise(amount) : "—"}</strong>
            <button type="button" className="cn-remove" aria-label={`Remove ${listing?.crop_name || "item"}`}
              onClick={() => onRemove(listingId)}><Trash2 size={18}/></button>
          </div>
        </article>;
      })}
    </div>
    <aside className="cn-cart-summary">
      <h2>Order summary</h2>
      <div className="cn-summary-line"><span>Items</span><strong>{lines.length}</strong></div>
      <div className="cn-summary-line"><span>Estimated subtotal</span>
        <strong>{ready ? formatPaise(subtotalPaise) : "—"}</strong></div>
      {ready && invalidCount > 0 && <p className="cn-muted">Unavailable items excluded from the subtotal.</p>}
      <p className="cn-muted">Delivery and other charges are not included. Prices and stock may change.</p>
      <button type="button" className="cn-primary" disabled>Checkout not available yet</button>
      <p className="cn-muted">Your cart does not reserve stock or place an order. Checkout is coming in the next development phase.</p>
      <button type="button" className="cn-secondary" onClick={onBrowse}>Continue shopping</button>
    </aside>
  </section>;
}
