import { useState } from "react";
import { updateProject } from "../../services/projectService";
import "../../styles/community/joint-farming.css";

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

export default function DeliveryModal({
  communityId,
  project,
  participant,
  crop,
  onClose,
  onSuccess,
}) {
  const personal = participant.contributions?.find(
    (item) => item.crop_name === crop.crop_name
  );

  const committed = Number(personal?.committed_kg || 0);
  const harvested = Number(personal?.harvested_kg || 0);
  const delivered = Number(personal?.delivered_kg || 0);
  const sold = Number(personal?.sold_kg || 0);

  const remaining = Math.max(
    0,
    Number(crop.target_kg || 0) -
      Number(crop.delivered_kg || 0)
  );

  const minQuantity = sold;

  const maxQuantity =
    Math.round(
      Math.min(harvested, delivered + remaining) * 1000
    ) / 1000;

  const [quantity, setQuantity] = useState(
    String(delivered)
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const canConfirm =
    project.is_creator &&
    project.status === "cultivating" &&
    Boolean(participant.uid) &&
    Boolean(personal);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!canConfirm) {
      setError("You cannot confirm this delivery.");
      return;
    }

    const value = Number(quantity);

    if (
      quantity.trim() === "" ||
      !Number.isFinite(value) ||
      value < minQuantity ||
      value > maxQuantity
    ) {
      setError(
        `Enter a quantity between ${formatKg(
          minQuantity
        )} and ${formatKg(maxQuantity)} kg.`
      );
      return;
    }

    if (
      Math.abs(value * 1000 - Math.round(value * 1000)) >
      0.000001
    ) {
      setError("Use a maximum of 3 decimal places.");
      return;
    }

    setLoading(true);

    try {
      const result = await updateProject(
        communityId,
        project.project_id,
        {
          action: "confirm_delivery",
          crop_name: crop.crop_name,
          member_uid: participant.uid,
          quantity_kg: value,
        }
      );

      await onSuccess(result);
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
          ? detail.map((item) => item.msg).join(", ")
          : "Unable to confirm delivery. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="jf-modal-overlay">
      <div className="jf-modal">
        <div className="jf-modal-header">
          <div>
            <span className="jf-eyebrow">
              DELIVERY MANAGEMENT
            </span>

            <h2>Confirm Delivery</h2>

            <p>
              {participant.name || "Grower"} ·{" "}
              {crop.crop_name}
            </p>
          </div>

          <button
            type="button"
            className="jf-close"
            onClick={onClose}
            disabled={loading}
          >
            ×
          </button>
        </div>

        <div className="jf-project-metrics">
          <div>
            <small>Committed</small>
            <strong>{formatKg(committed)} kg</strong>
          </div>

          <div>
            <small>Harvested</small>
            <strong>{formatKg(harvested)} kg</strong>
          </div>

          <div>
            <small>Already Delivered</small>
            <strong>{formatKg(delivered)} kg</strong>
          </div>

          <div>
            <small>Available for Delivery</small>
            <strong>
              {formatKg(
                Math.max(0, harvested - delivered)
              )}{" "}
              kg
            </strong>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="jf-form-section">
            <label>
              Total Delivered Quantity (kg)

              <input
                type="number"
                min={minQuantity}
                max={maxQuantity}
                step="0.001"
                value={quantity}
                onChange={(event) =>
                  setQuantity(event.target.value)
                }
                required
                disabled={loading || !canConfirm}
              />
            </label>
          </div>

          <div className="jf-allocation">
            <p>
              Community delivery remaining:{" "}
              <strong>{formatKg(remaining)} kg</strong>
            </p>

            <p>
              Maximum allowed total delivery:{" "}
              <strong>
                {formatKg(maxQuantity)} kg
              </strong>
            </p>

            <p>
              Enter the cumulative delivered quantity.
              If the grower already delivered 5 kg and
              delivers another 15 kg, enter 20 kg.
            </p>
          </div>

          {!canConfirm && (
            <div className="jf-error">
              Delivery confirmation is currently
              unavailable.
            </div>
          )}

          {error && (
            <div className="jf-error">{error}</div>
          )}

          <div className="jf-modal-actions">
            <button
              type="button"
              className="jf-secondary"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="jf-primary"
              disabled={loading || !canConfirm}
            >
              {loading
                ? "Confirming..."
                : "Confirm Delivery"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}