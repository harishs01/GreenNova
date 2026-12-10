import { Maximize, Layers, Sprout } from "lucide-react";

export default function SpaceAnalysis({ data }) {
  if (!data) return null;

  const percentage = data.total_area_sqft
    ? Math.round(
        (data.usable_farming_area_sqft / data.total_area_sqft) * 100
      )
    : 0;

  return (
    <section className="gn-panel">
      <p className="gn-eyebrow">AI SPACE DETECTION</p>
      <h2>{data.space_type}</h2>

      <div className="gn-stat-grid">
        <div className="gn-stat-card">
          <Maximize size={23} />
          <span>Total space</span>
          <strong>{data.total_area_sqft} sq.ft</strong>
        </div>

        <div className="gn-stat-card">
          <Layers size={23} />
          <span>Usable space</span>
          <strong>{data.usable_farming_area_sqft} sq.ft</strong>
        </div>

        <div className="gn-stat-card">
          <Sprout size={23} />
          <span>Existing plants</span>
          <strong>{data.existing_potted_plants}</strong>
        </div>
      </div>

      <div className="gn-progress-label">
        <span>Usable farming area</span>
        <strong>{percentage}%</strong>
      </div>

      <div className="gn-progress">
        <div style={{ width: `${Math.min(100, percentage)}%` }} />
      </div>

      <p className="gn-muted">
        Existing greenery: {data.existing_greenery_coverage_pct}%
      </p>

      <p>
        Obstacles:{" "}
        {data.detected_obstacles?.length
          ? data.detected_obstacles.map(String).join(", ")
          : "None detected"}
      </p>
    </section>
  );
}