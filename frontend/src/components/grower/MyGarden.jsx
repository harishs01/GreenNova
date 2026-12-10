import { useState } from "react";

import {
  Sprout,
  Layers,
  CalendarDays
} from "lucide-react";

import PlantCard from "./PlantCard";


export default function MyGarden({
  plants = [],
  onHarvest,
  onRemove,
  onBrowsePlans
}) {

  const [filter, setFilter] = useState("All");

  const filteredPlants =
    filter === "All"
      ? plants
      : plants.filter(
          plant => plant.garden_type === filter
        );

  const totalPlants = plants.reduce(
    (sum, plant) =>
      sum + Number(plant.quantity || 0),
    0
  );

  const totalGardens = new Set(
    plants.map(plant => plant.plan_id)
  ).size;

  const readyPlants = plants.filter(
    plant => plant.days_remaining === 0
  ).length;


  return (

    <section className="gn-panel">

      <p className="gn-eyebrow">
        YOUR LIVING GARDEN
      </p>

      <h2>My Active Garden</h2>

      <p className="gn-muted">
        Track all your growing plants across multiple gardens.
      </p>

      <div className="gn-stat-grid">

        <div className="gn-stat-card">

          <Sprout size={24} />

          <span>Total growing plants</span>

          <strong>{totalPlants}</strong>

        </div>

        <div className="gn-stat-card">

          <Layers size={24} />

          <span>Active garden plans</span>

          <strong>{totalGardens}</strong>

        </div>

        <div className="gn-stat-card">

          <CalendarDays size={24} />

          <span>Harvest date reached</span>

          <strong>{readyPlants}</strong>

        </div>

      </div>

      <div className="gn-garden-filters">

        {[
          "All",
          "Balcony",
          "Terrace",
          "Backyard",
          "Other",
          "Unspecified"
        ].map(type => (

          <button
            key={type}
            className={`gn-filter-btn ${
              filter === type ? "active" : ""
            }`}
            onClick={() => setFilter(type)}
          >

            {type}

          </button>

        ))}

      </div>

      {!plants.length && (

        <div className="gn-empty">

          <Sprout size={48} />

          <h3>Your garden is waiting to grow.</h3>

          <p>
            Select crops from your AI garden plans
            to start growing.
          </p>

          <button
            className="gn-primary-btn"
            onClick={onBrowsePlans}
          >
            Browse Garden Plans
          </button>

        </div>

      )}

      {plants.length > 0 &&
        filteredPlants.length === 0 && (

          <p className="gn-muted">
            No growing plants in this garden type.
          </p>

      )}

      <div className="gn-garden-grid">

        {filteredPlants.map(plant => (

          <PlantCard
            key={plant.plant_id}
            plant={plant}
            onHarvest={onHarvest}
            onRemove={onRemove}
          />

        ))}

      </div>

    </section>

  );
}