import { ShoppingBasket } from "lucide-react";

export default function YieldEstimation({ data }) {
  if (!data) return null;

  return (
    <section className="gn-panel gn-yield-panel">
      <div className="gn-crop-icon">
        <ShoppingBasket size={34} />
      </div>

      <p className="gn-eyebrow">FROM GARDEN TO TABLE</p>
      <h2>Estimated harvest</h2>

      <div className="gn-yield-value">
        {data.total_estimated_harvest_kg}
        <span> kg</span>
      </div>

      <p className="gn-muted">{data.note}</p>
    </section>
  );
}