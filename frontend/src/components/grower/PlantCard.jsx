import { useState } from "react";

import {
  Sprout,
  CalendarDays,
  Clock,
  MapPin,
  ShoppingBasket,
  Trash2
} from "lucide-react";


export default function PlantCard({
  plant,
  onHarvest,
  onRemove
}) {

  const [showHarvest, setShowHarvest] = useState(false);
  const [actualYield, setActualYield] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const progress = Math.max(
    0,
    Math.min(100, Number(plant.growth_progress || 0))
  );


  async function handleHarvest(e) {

    e.preventDefault();

    if (busy) return;

    setBusy(true);
    setError("");

    try {

      await onHarvest(
        plant.plant_id,
        Number(actualYield)
      );

      setShowHarvest(false);

    } catch {

      setError("Unable to complete harvest.");

    } finally {

      setBusy(false);

    }
  }


  async function handleRemove() {

    if (busy) return;

    const confirmed = window.confirm(
      `Permanently remove ${plant.crop_name} from your garden?`
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");

    try {

      await onRemove(plant.plant_id);

    } catch {

      setError("Unable to remove plant.");

    } finally {

      setBusy(false);

    }
  }


  return (

    <article className="gn-plant-card">

      <div className="gn-plant-header">

        <div className="gn-plant-icon">
          <Sprout size={34} />
        </div>

        <div>

          <h3>{plant.crop_name}</h3>

          <p>{plant.quantity} plant(s)</p>

        </div>

        <span className="gn-plant-status">

          {progress >= 100
            ? "Harvest date reached"
            : "Growing"}

        </span>

      </div>

      <div className="gn-garden-detail">

        <MapPin size={17} />

        {plant.garden_name} · {plant.garden_type}

      </div>

      <div className="gn-progress-label">

        <span>Estimated growth progress</span>

        <strong>{progress}%</strong>

      </div>

      <div className="gn-progress">

        <div style={{ width: `${progress}%` }} />

      </div>

      <div className="gn-plant-stats">

        <div>

          <strong>{plant.days_completed}</strong>

          <span>Days completed</span>

        </div>

        <div>

          <strong>{plant.growing_days}</strong>

          <span>Total days</span>

        </div>

        <div>

          <strong>{plant.days_remaining}</strong>

          <span>Days remaining</span>

        </div>

      </div>

      <div className="gn-garden-detail">

        <CalendarDays size={17} />

        Planted: {plant.planted_at}

      </div>

      <div className="gn-garden-detail">

        <Clock size={17} />

        Expected harvest: {plant.expected_harvest_at}

      </div>

      {plant.crop_details && (

        <div className="gn-plant-care">

          <h4>Growing information</h4>

          <p>
            Pot diameter:{" "}
            {plant.crop_details.pot_diameter_cm} cm
          </p>

          <p>
            Plants per pot:{" "}
            {plant.crop_details.plants_per_pot}
          </p>

          <p>
            Estimated yield per pot:{" "}
            {plant.crop_details.yield_per_pot_kg} kg
          </p>

        </div>

      )}

      {progress >= 100 && (

        <p className="gn-success">
          Estimated harvest date reached.
          Check the crop before harvesting.
        </p>

      )}

      {!showHarvest && (

        <div className="gn-plant-actions">

          <button
            className="gn-primary-btn"
            disabled={busy}
            onClick={() => setShowHarvest(true)}
          >

            <ShoppingBasket size={17} />

            Mark as Harvested

          </button>

          <button
            className="gn-danger-btn"
            disabled={busy}
            onClick={handleRemove}
            title="Remove plant"
            aria-label="Remove plant"
          >

            <Trash2 size={18} />

          </button>

        </div>

      )}

      {showHarvest && (

        <form
          className="gn-plant-select-form"
          onSubmit={handleHarvest}
        >

          <label>

            Actual harvested yield (kg)

            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="2.5"
              value={actualYield}
              onChange={e =>
                setActualYield(e.target.value)
              }
              required
            />

          </label>

          <button
            type="submit"
            className="gn-primary-btn"
            disabled={busy}
          >

            {busy
              ? "Saving..."
              : "Complete Harvest"}

          </button>

          <button
            type="button"
            className="gn-secondary-btn"
            disabled={busy}
            onClick={() => setShowHarvest(false)}
          >
            Cancel
          </button>

        </form>

      )}

      {error && (
        <p className="gn-error">{error}</p>
      )}

    </article>

  );
}