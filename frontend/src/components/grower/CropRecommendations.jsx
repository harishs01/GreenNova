import { useState } from "react";

import {
  Sprout,
  CalendarDays,
  Leaf,
  Plus,
  CheckCircle
} from "lucide-react";


function getToday() {
  const now = new Date();

  return new Date(
    now.getTime() - now.getTimezoneOffset() * 60000
  ).toISOString().split("T")[0];
}


export default function CropRecommendations({
  crops = [],
  planId,
  onAddPlant,
  activePlants = []
}) {

  return (
    <section className="gn-panel">

      <p className="gn-eyebrow">
        PERSONALIZED FOR YOUR SPACE
      </p>

      <h2>Recommended crops</h2>

      <p className="gn-muted">
        Choose the crops you want to grow in your garden.
      </p>

      {!crops.length && (
        <p>No suitable crops found.</p>
      )}

      <div className="gn-crop-grid">

        {crops.map((crop, index) => (

          <CropCard
            key={`${planId}-${crop.crop_name}-${index}`}
            crop={crop}
            planId={planId}
            onAddPlant={onAddPlant}
            alreadyGrowing={activePlants.some(
              plant =>
                plant.plan_id === planId &&
                plant.crop_name === crop.crop_name
            )}
          />

        ))}

      </div>

    </section>
  );
}


function CropCard({
  crop,
  planId,
  onAddPlant,
  alreadyGrowing
}) {

  const [showForm, setShowForm] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [plantedAt, setPlantedAt] = useState(getToday());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");


  async function handleAddPlant(e) {

    e.preventDefault();

    if (saving || !planId || !onAddPlant) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {

      await onAddPlant({
        plan_id: planId,
        crop_name: crop.crop_name,
        quantity: Number(quantity),
        planted_at: plantedAt
      });

      setMessage("Successfully added to your garden!");
      setShowForm(false);

    } catch (err) {

      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : "Unable to add plant. Please try again."
      );

    } finally {

      setSaving(false);

    }
  }


  return (
    <article className="gn-crop-card">

      <div className="gn-crop-icon">
        <Sprout size={34} />
      </div>

      <span className="gn-tag">
        {crop.category}
      </span>

      <h3>{crop.crop_name}</h3>

      <div className="gn-progress-label">

        <span>Suitability score</span>

        <strong>
          {crop.suitability_score}/100
        </strong>

      </div>

      <div className="gn-progress">

        <div
          style={{
            width: `${Math.max(
              0,
              Math.min(100, crop.suitability_score)
            )}%`
          }}
        />

      </div>

      <div className="gn-crop-detail">

        <CalendarDays size={17} />

        {crop.harvest_days} days to harvest

      </div>

      <div className="gn-crop-detail">

        <Leaf size={17} />

        {crop.yield_per_pot_kg} kg estimated per pot

      </div>

      <p>
        Pot diameter: {crop.pot_diameter_cm} cm
      </p>

      <p>
        Plants per pot: {crop.plants_per_pot}
      </p>

      <p className="gn-crop-reason">
        {crop.why_suitable}
      </p>

      {alreadyGrowing && (

        <div className="gn-growing-label">
          <CheckCircle size={16} />
          Already growing in your garden
        </div>

      )}

      {planId && onAddPlant && !showForm && (

        <button
          type="button"
          className="gn-primary-btn"
          onClick={() => {
            setShowForm(true);
            setMessage("");
          }}
        >

          <Plus size={17} />

          {alreadyGrowing
            ? "Add Another Batch"
            : "Start Growing"}

        </button>

      )}

      {showForm && (

        <form
          className="gn-plant-select-form"
          onSubmit={handleAddPlant}
        >

          <label>
            Number of plants

            <input
              type="number"
              min="1"
              max="1000"
              value={quantity}
              onChange={e =>
                setQuantity(e.target.value)
              }
              required
            />

          </label>

          <label>
            Planting Date

            <input
              type="date"
              value={plantedAt}
              max={getToday()}
              onChange={e =>
                setPlantedAt(e.target.value)
              }
              required
            />

          </label>

          <button
            type="submit"
            className="gn-primary-btn"
            disabled={saving}
          >
            {saving
              ? "Saving..."
              : "Confirm Planting"}
          </button>

          <button
            type="button"
            className="gn-secondary-btn"
            disabled={saving}
            onClick={() => setShowForm(false)}
          >
            Cancel
          </button>

        </form>

      )}

      {message && (
        <p className="gn-success">{message}</p>
      )}

      {error && (
        <p className="gn-error">{error}</p>
      )}

    </article>
  );
}