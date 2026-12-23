import { Leaf, Users, UserRound, Plus } from "lucide-react";
import { formatKg, formatPaise } from "../../services/marketplaceService";
import { sellerName } from "../../services/consumerCart";

export default function ProductCard({ product, inCart = 0, onDetails, onAdd, disabled }) {
  const remaining = Math.max(0, product.remaining_quantity_g - inCart);
  const community = product.owner_type === "community";
  // No actual seller photo is provided by the API. Use an honest placeholder.
  return (
    <article className="cn-product">
      <button type="button" className="cn-product-visual"
        onClick={() => onDetails(product.listing_id)} aria-label={`View ${product.crop_name} details`}>
        <div className="cn-produce-icon"><Leaf size={50} strokeWidth={1.3}/></div>
        <span className="cn-photo-caption">Product photo unavailable</span>
      </button>
      <div className="cn-product-body">
        <p className="cn-seller-label">{community ? <Users size={15}/> : <UserRound size={15}/>}
          {sellerName(product)}</p>
        {Number.isFinite(product.distance_km) && (
          <div style={{ color: "#176342", fontSize: 14, margin: "6px 0" }}>
            <strong>{product.distance_km < 0.01 ? "Under 10 m" : product.distance_km.toFixed(2) + " km"} away</strong>
            {" · Straight-line distance"}
          </div>
        )}
        <h3><button type="button" className="cn-product-link"
          onClick={() => onDetails(product.listing_id)}>{product.crop_name}</button></h3>
        <div className="cn-product-stock">{formatKg(product.remaining_quantity_g)} listed</div>
        <div className="cn-product-footer">
          <div className="cn-price">{formatPaise(product.price_per_kg_paise)}<small>/kg</small></div>
          <button className="cn-add" type="button"
            disabled={disabled || remaining <= 0}
            aria-label={`Add ${product.crop_name} to cart`}
            onClick={() => onAdd(product, Math.min(1000, remaining))}>
            <Plus size={18}/>{remaining <= 0 ? "In cart" : "Add"}
          </button>
        </div>
        {inCart > 0 && <p className="cn-in-cart">{formatKg(inCart)} in your cart</p>}
      </div>
    </article>
  );
}

