import { useState } from "react";

import {
  updateProject,
} from "../../services/projectService";

import "../../styles/community/joint-farming.css";

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

export default function HarvestModal({
  communityId,
  project,
  crop,
  onClose,
  onSuccess,
}) {
  const personal =
    project.my_contribution?.contributions?.find(
      (item) =>
        item.crop_name === crop.crop_name
    );

  const committed = Number(
    personal?.committed_kg || 0
  );

  const harvested = Number(
    personal?.harvested_kg || 0
  );

  const delivered = Number(
    personal?.delivered_kg || 0
  );

  const [quantity, setQuantity] =
    useState(String(harvested));

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const canUpdate =
    project.is_participant &&
    project.status === "cultivating" &&
    committed > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!canUpdate) {
      setError(
        "Harvest updates are not available for this crop."
      );
      return;
    }

    const value = Number(quantity);

    if (
      quantity.trim() === "" ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 100000
    ) {
      setError(
        "Enter a valid harvested quantity."
      );
      return;
    }

    if (value < delivered) {
      setError(
        `Harvest cannot be less than the already delivered quantity of ${formatKg(delivered)} kg.`
      );
      return;
    }

    try {
      setLoading(true);

      const result = await updateProject(
        communityId,
        project.project_id,
        {
          action: "update_harvest",
          crop_name: crop.crop_name,
          quantity_kg: value,
        }
      );

      await onSuccess(result);

    } catch (err) {
      const detail =
        err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail
                .map((item) => item.msg)
                .join(", ")
            : "Unable to update harvest."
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
              YOUR HARVEST
            </span>

            <h2>
              🌱 Update {crop.crop_name} Harvest
            </h2>

            <p>
              Record the total quantity harvested
              from your garden.
            </p>

          </div>

          <button
            type="button"
            className="jf-close"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            ×
          </button>

        </div>

        <div className="jf-project-metrics">

          <div>
            <small>My commitment</small>

            <strong>
              {formatKg(committed)} kg
            </strong>
          </div>

          <div>
            <small>Current harvest</small>

            <strong>
              {formatKg(harvested)} kg
            </strong>
          </div>

          <div>
            <small>Already delivered</small>

            <strong>
              {formatKg(delivered)} kg
            </strong>
          </div>

          <div>
            <small>Community harvest</small>

            <strong>
              {formatKg(crop.harvested_kg)} kg
            </strong>
          </div>

        </div>

        <form onSubmit={handleSubmit}>

          <label>
            Total harvested quantity (kg)

            <input
              type="number"
              min={delivered}
              max="100000"
              step="0.001"
              value={quantity}
              onChange={(e) =>
                setQuantity(e.target.value)
              }
              disabled={loading || !canUpdate}
              placeholder="Enter total harvest"
              required
            />
          </label>

          <div className="jf-allocation">

            Enter your cumulative harvest,
            not just today's harvest.

            <br />

            Example: If you previously harvested
            5 kg and today harvested another
            3 kg, enter 8 kg.

          </div>

          {Number(quantity) > committed && (

            <div className="jf-allocation">

              Your harvest exceeds your
              original commitment. Additional
              harvest is allowed.

            </div>

          )}

          {!canUpdate && (

            <div className="jf-error">
              Harvest updates are available only
              during cultivation for growers
              with a positive commitment.
            </div>

          )}

          {error && (

            <div className="jf-error">
              {error}
            </div>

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
              disabled={loading || !canUpdate}
            >
              {loading
                ? "Updating..."
                : "Save Harvest"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}