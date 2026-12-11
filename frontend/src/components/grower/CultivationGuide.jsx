import {
  Droplets,
  Sprout,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";

export default function CultivationGuide({
  guides = {},
  planId,
  activePlants = [],
}) {
  const normalize = (name) =>
    String(name ?? "").trim().toLowerCase();

  // Get selected crops belonging to this garden plan
  const selectedCrops = new Set(
    activePlants
      .filter(
        (plant) => planId && plant.plan_id === planId
      )
      .map((plant) => normalize(plant.crop_name))
  );

  // Display only guides for selected crops
  const filteredGuides = Object.entries(guides).filter(
    ([crop]) => selectedCrops.has(normalize(crop))
  );

  return (
    <section className="gn-panel">
      <p className="gn-eyebrow">LEARN TO GROW</p>
      <h2>Your cultivation guide</h2>

      {!filteredGuides.length && (
        <p className="gn-muted">
          {selectedCrops.size === 0
            ? "Start growing a crop to view its cultivation guide."
            : "Cultivation guides are not available for your selected crops."}
        </p>
      )}

      {filteredGuides.map(([crop, guide]) => (
        <details className="gn-guide" key={crop}>
          <summary>{crop}</summary>

          <div className="gn-guide-content">

            <h4>
              <Sprout size={18} /> Soil preparation
            </h4>
            <p>{guide.soil_mix}</p>

            <h4>Planting steps</h4>
            <ol>
              {guide.planting_steps?.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>

            <h4>
              <Droplets size={18} /> Watering schedule
            </h4>
            <p>{guide.watering_schedule}</p>

            <h4>Organic fertilizer</h4>
            <p>{guide.organic_fertilizer}</p>

            <h4>
              <ShieldCheck size={18} /> Pest management
            </h4>
            <p>{guide.pest_control}</p>

            <h4>
              <AlertTriangle size={18} /> Potential risks
            </h4>
            <ul>
              {guide.risk_analysis?.map((risk, index) => (
                <li key={index}>{risk}</li>
              ))}
            </ul>

          </div>
        </details>
      ))}
    </section>
  );
}
