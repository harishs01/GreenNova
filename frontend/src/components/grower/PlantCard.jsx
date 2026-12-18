
import { useState, useEffect } from "react";

import {
  Sprout,
  CalendarDays,
  Clock,
  MapPin,
  ShoppingBasket,
  Trash2,
  Droplets,
  CheckCircle2,
  Bell,
  ChevronDown
} from "lucide-react";

import {
  getPlantIrrigationHistory
} from "../../services/gardenService";


// ==========================================
// FORMAT DATE AND TIME
// ==========================================

function formatDateTime(value, timezoneName) {
  if (!value) return "Not recorded";
  if (!timezoneName) return "Timezone unavailable";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";

  try {
    return date.toLocaleString("en-IN", {
      timeZone: timezoneName,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short"
    });
  } catch {
    return "Timezone unavailable";
  }
}


// ==========================================
// PLANT CARD
// ==========================================

export default function PlantCard({
  plant,
  onHarvest,
  onRemove,
  onWater
}) {

  const [showHarvest, setShowHarvest] = useState(false);
  const [actualYield, setActualYield] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [watering, setWatering] = useState(false);
  const [irrigation, setIrrigation] = useState(null);
  const [irrigationLoading, setIrrigationLoading] =
    useState(true);

  const [irrigationError, setIrrigationError] =
    useState("");

  const progress = Math.max(
    0,
    Math.min(100, Number(plant.growth_progress || 0))
  );


  // ==========================================
  // LOAD IRRIGATION INFORMATION
  // ==========================================

  useEffect(() => {

    let cancelled = false;

    async function loadIrrigation() {

      setIrrigationLoading(true);
      setIrrigationError("");

      try {

        const data = await getPlantIrrigationHistory(
          plant.plant_id
        );

        if (!cancelled) {
          setIrrigation(data);
        }

      } catch (err) {

        console.error(
          "Unable to load irrigation information:",
          err
        );

        if (!cancelled) {

          setIrrigation(null);

          setIrrigationError(
            "Unable to load irrigation details."
          );

        }

      } finally {

        if (!cancelled) {
          setIrrigationLoading(false);
        }

      }

    }

    loadIrrigation();

    return () => {
      cancelled = true;
    };

  }, [
    plant.plant_id,
    plant.last_watered_at,
    plant.watering_count,
    plant.watered_today,
    plant.timezone
  ]);


  // ==========================================
  // IRRIGATION STATUS
  // ==========================================

  const wateredToday =
    irrigation?.watered_today ??
    plant.watered_today ??
    false;

  const lastWatered =
    irrigation?.last_watered_at ??
    plant.last_watered_at;

  const wateringCount =
    irrigation?.watering_count ??
    plant.watering_count ??
    0;

  const timezoneName = irrigation?.timezone || plant.timezone;

  const lastNotification = irrigation
    ? irrigation.last_notification_at
    : plant.last_notification_at;

  const nextReminder = irrigation
    ? irrigation.scheduled_notification_at
    : plant.scheduled_notification_at;

  const actionBusy = busy || watering;


  // ==========================================
  // MARK AS WATERED
  // ==========================================

  async function handleWater() {

    if (
      actionBusy ||
      wateredToday ||
      irrigationLoading ||
      !onWater
    ) return;

    setWatering(true);
    setIrrigationError("");

    try {

      const updatedPlant = await onWater(
        plant.plant_id
      );

      if (updatedPlant) {

        setIrrigation(previous => ({
          ...previous,

          timezone: updatedPlant.timezone ?? previous?.timezone ?? plant.timezone,

          last_notification_at: updatedPlant.last_notification_at,

          watered_today: updatedPlant.watered_today,

          last_watered_at: updatedPlant.last_watered_at,

          watering_count: updatedPlant.watering_count,

          scheduled_notification_at: null,

          scheduled_notification_date: null
        }));

      }

    } catch (err) {

      const detail = err.response?.data?.detail;

      setIrrigationError(
        typeof detail === "string"
          ? detail
          : "Unable to record plant watering."
      );

    } finally {

      setWatering(false);

    }

  }


  // ==========================================
  // HARVEST PLANT
  // ==========================================

  async function handleHarvest(e) {

    e.preventDefault();

    if (actionBusy) return;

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


  // ==========================================
  // REMOVE PLANT
  // ==========================================

  async function handleRemove() {

    if (actionBusy) return;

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


  // ==========================================
  // PLANT CARD UI
  // ==========================================

  return (

    <article className="gn-plant-card gn-compact-plant-card">

      {/* PLANT HEADER */}

      <div className="gn-plant-header">

        <div className="gn-plant-icon">
          <Sprout size={28} />
        </div>

        <div className="gn-plant-identity">

          <h3>{plant.crop_name}</h3>

          <p>{plant.quantity} plant(s)</p>

          <span className="gn-plant-status">

            {progress >= 100
              ? "Harvest date reached"
              : "Growing"}

          </span>

        </div>

      </div>


      {/* GARDEN LOCATION */}

      <div className="gn-garden-detail">

        <MapPin size={15} />

        <span>
          {plant.garden_name} · {plant.garden_type}
        </span>

      </div>


      {/* GROWTH PROGRESS */}

      <div className="gn-compact-growth">

        <div className="gn-progress-label">

          <span>Estimated growth progress</span>

          <strong>{progress}%</strong>

        </div>

        <div className="gn-progress">

          <div style={{ width: `${progress}%` }} />

        </div>

      </div>


      {/* PLANT STATISTICS */}

      <div className="gn-plant-stats">

        <div>
          <strong>{plant.days_completed}</strong>
          <span>Completed</span>
        </div>

        <div>
          <strong>{plant.growing_days}</strong>
          <span>Total days</span>
        </div>

        <div>
          <strong>{plant.days_remaining}</strong>
          <span>Remaining</span>
        </div>

      </div>


      {/* IMPORTANT DATES */}

      <div className="gn-plant-dates">

        <div className="gn-garden-detail">

          <CalendarDays size={15} />

          <span>Planted: {plant.planted_at}</span>

        </div>

        <div className="gn-garden-detail">

          <Clock size={15} />

          <span>
            Expected harvest: {plant.expected_harvest_at}
          </span>

        </div>

      </div>


      {/* ==================================
          IRRIGATION MANAGEMENT
      ================================== */}

      <div className="gn-irrigation-panel">

        <div className="gn-irrigation-heading">

          <Droplets size={19} />

          <h4>Irrigation Management</h4>

        </div>


        {/* TODAY'S WATERING */}

        <div className="gn-irrigation-row">

          <span>Today's watering</span>

          <span
            className={`gn-irrigation-status ${
              wateredToday ? "watered" : "pending"
            }`}
          >

            {irrigationLoading
              ? "Checking..."
              : irrigationError && !irrigation
                ? "Unavailable"
                : wateredToday
                  ? "Watered"
                  : "Not recorded"}

          </span>

        </div>


        {/* LAST WATERED */}

        <div className="gn-irrigation-row">

          <span>Last watered</span>

          <strong>{formatDateTime(lastWatered, timezoneName)}</strong>

        </div>


        <div className="gn-irrigation-row">
          <span>Last notification</span>
          <strong>{formatDateTime(lastNotification, timezoneName)}</strong>
        </div>

        <div className="gn-irrigation-row">
          <span>Garden timezone</span>
          <strong>{timezoneName || "Unavailable"}</strong>
        </div>

        {/* WATERING COUNT */}

        <div className="gn-irrigation-row">

          <span>Total watering count</span>

          <strong>{wateringCount} times</strong>

        </div>


        {/* NEXT REMINDER */}

        <div className="gn-irrigation-reminder">

          <Bell size={16} />

          <div>

            <span>Next irrigation reminder</span>

            <strong>

              {irrigationLoading
                ? "Checking schedule..."
                : irrigationError && !irrigation
                  ? "Schedule unavailable"
                  : wateredToday
                    ? "Completed for today"
                    : nextReminder
                      ? formatDateTime(nextReminder, timezoneName)
                      : "Not scheduled yet"}

            </strong>

          </div>

        </div>


        {/* WATERING BUTTON */}

        <button

          type="button"

          className={`gn-water-btn ${
            wateredToday ? "completed" : ""
          }`}

          disabled={
            actionBusy ||
            wateredToday ||
            irrigationLoading ||
            !onWater
          }

          onClick={handleWater}

        >

          {wateredToday
            ? <CheckCircle2 size={17} />
            : <Droplets size={17} />}

          {watering
            ? "Recording watering..."
            : wateredToday
              ? "Watered Today"
              : "Mark as Watered"}

        </button>


        {irrigationError && (

          <p className="gn-error" role="alert">

            {irrigationError}

          </p>

        )}

      </div>


      {/* ==================================
          EXPANDABLE GROWING INFORMATION
      ================================== */}

      {plant.crop_details && (

        <details className="gn-growing-details">

          <summary>

            <span className="gn-growing-title">

              <Sprout size={16} />

              Growing information

            </span>

            <ChevronDown
              size={17}
              className="gn-growing-chevron"
            />

          </summary>

          <div className="gn-growing-content">

            <div>

              <span>Pot diameter</span>

              <strong>
                {plant.crop_details.pot_diameter_cm} cm
              </strong>

            </div>

            <div>

              <span>Plants per pot</span>

              <strong>
                {plant.crop_details.plants_per_pot}
              </strong>

            </div>

            <div>

              <span>Estimated yield per pot</span>

              <strong>
                {plant.crop_details.yield_per_pot_kg} kg
              </strong>

            </div>

          </div>

        </details>

      )}


      {/* HARVEST READY MESSAGE */}

      {progress >= 100 && (

        <p className="gn-success">

          Estimated harvest date reached.
          Check the crop before harvesting.

        </p>

      )}


      {/* ==================================
          HARVEST AND REMOVE ACTIONS
      ================================== */}

      {!showHarvest && (

        <div className="gn-plant-actions">

          <button

            type="button"

            className="gn-harvest-action-btn"

            disabled={actionBusy}

            onClick={() => setShowHarvest(true)}

          >

            <ShoppingBasket size={16} />

            Mark as Harvested

          </button>

          <button

            type="button"

            className="gn-danger-btn"

            disabled={actionBusy}

            onClick={handleRemove}

            title="Remove plant"

            aria-label="Remove plant"

          >

            <Trash2 size={17} />

          </button>

        </div>

      )}


      {/* HARVEST FORM */}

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

            disabled={actionBusy}

          >

            {busy
              ? "Saving..."
              : "Complete Harvest"}

          </button>

          <button

            type="button"

            className="gn-secondary-btn"

            disabled={actionBusy}

            onClick={() => setShowHarvest(false)}

          >

            Cancel

          </button>

        </form>

      )}


      {error && (

        <p className="gn-error" role="alert">

          {error}

        </p>

      )}

    </article>

  );

}
