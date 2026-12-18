import { useState } from "react";
import { updateProject } from "../../services/projectService";

export default function ContributionModal({
  communityId,
  project,
  crop,
  onClose,
  onSuccess,
}) {
  const personal = project.my_contribution?.contributions?.find(
    (item) => item.crop_name === crop.crop_name
  );

  const committed = Number(personal?.committed_kg || 0);
  const remaining = Number(crop.remaining_commitment_kg || 0);
  const round = project.contribution_round;

  const min = round === 2 ? committed : 0;

  const max =
    round === 1
      ? Math.min(
          Number(crop.individual_limit_kg),
          committed + remaining
        )
      : committed + remaining;

  const [quantity, setQuantity] = useState(String(committed));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const value = Number(quantity);

    if (
      quantity.trim() === "" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max + 0.000001
    ) {
      setError(`Enter a quantity between ${min} and ${max} kg.`);
      return;
    }

    try {
      setLoading(true);

      const result = await updateProject(
        communityId,
        project.project_id,
        {
          action: "set_contribution",
          crop_name: crop.crop_name,
          quantity_kg: value,
        }
      );

      await onSuccess(result);
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : "Unable to update contribution."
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
              CONTRIBUTION ROUND {round}
            </span>

            <h2>Contribute to {crop.crop_name}</h2>

            <p>
              Your garden contributes to a collective goal.
            </p>
          </div>

          <button
            className="jf-close"
            onClick={onClose}
            disabled={loading}
          >
            ×
          </button>
        </div>

        <div className="jf-project-metrics">
          <div>
            <small>Community target</small>
            <strong>{crop.target_kg} kg</strong>
          </div>

          <div>
            <small>Remaining target</small>
            <strong>{remaining} kg</strong>
          </div>

          <div>
            <small>Your current commitment</small>
            <strong>{committed} kg</strong>
          </div>

          <div>
            <small>Maximum allowed total</small>
            <strong>{Number(max.toFixed(3))} kg</strong>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <label>
            Your total contribution (kg)

            <input
              type="number"
              min={min}
              max={Number(max.toFixed(3))}
              step="0.001"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={loading}
              required
            />
          </label>

          <div className="jf-allocation">
            Enter your total commitment, including any
            quantity you previously committed.
          </div>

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
              disabled={loading}
            >
              {loading
                ? "Saving..."
                : "Confirm Contribution"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}