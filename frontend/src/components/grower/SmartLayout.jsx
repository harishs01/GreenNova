import { Flower2 } from "lucide-react";

export default function SmartLayout({ layout = [] }) {
  const totalPots = layout.reduce(
    (sum, crop) => sum + crop.recommended_pots,
    0
  );

  const totalPlants = layout.reduce(
    (sum, crop) => sum + crop.total_plants,
    0
  );

  return (
    <section className="gn-panel">
      <p className="gn-eyebrow">SPACE OPTIMIZATION</p>
      <h2>Your smart garden layout</h2>

      <div className="gn-stat-grid">
        <div className="gn-stat-card">
          <span>Recommended pots</span>
          <strong>{totalPots}</strong>
        </div>

        <div className="gn-stat-card">
          <span>Total plants</span>
          <strong>{totalPlants}</strong>
        </div>
      </div>

      <div className="gn-layout-grid">
        {layout.map((crop) => (
          <article className="gn-layout-card" key={crop.crop_name}>
            <h3>{crop.crop_name}</h3>

            <div className="gn-pot-visual">
              {Array.from({
                length: Math.min(20, crop.recommended_pots),
              }).map((_, index) => (
                <div className="gn-pot" key={index}>
                  <Flower2 size={24} />
                </div>
              ))}

              {crop.recommended_pots > 20 && (
                <span>+{crop.recommended_pots - 20}</span>
              )}
            </div>

            <p>{crop.recommended_pots} pots</p>
            <p>{crop.total_plants} total plants</p>
            <p>Pot size: {crop.pot_size_cm} cm</p>
            <p>Spacing: {crop.spacing_between_pots_cm} cm</p>
            <p>Harvest: {crop.expected_harvest_days} days</p>
            <p>Estimated yield: {crop.estimated_yield_kg} kg</p>

            <div className="gn-tip">{crop.placement_tip}</div>
          </article>
        ))}
      </div>

      <p className="gn-muted">
        Illustrative pot arrangement. Not a measured floor plan.
      </p>
    </section>
  );
}