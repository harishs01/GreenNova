import { useState } from "react";

import {
  updateProject,
  deleteProject,
} from "../../services/projectService";

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

const todayIST = () => {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
};

export default function ProjectManagement({
  communityId,
  project,
  onSuccess,
  onDeleted,
}) {
  const crops = project.crops || [];

  const [action, setAction] = useState(null);
  const [cropName, setCropName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [deadline, setDeadline] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const today = todayIST();

  const isPlanning = project.status === "planning";
  const isCultivating = project.status === "cultivating";
  const round = Number(project.contribution_round);

  const allCommitted =
    crops.length > 0 &&
    crops.every(
      (crop) =>
        Number(crop.committed_kg) >=
        Number(crop.target_kg)
    );

  const validDeliveryDates = crops.every(
    (crop) => crop.delivery_deadline > today
  );

  const contributionExpired =
    today > project.contribution_deadline;

  const canOpenRound2 =
    isPlanning &&
    round === 1 &&
    contributionExpired &&
    !allCommitted;

  const canStartCultivation =
    isPlanning &&
    allCommitted &&
    validDeliveryDates;

  const canReviseTarget =
    (isPlanning && round === 2) ||
    isCultivating;

  const canUpdateDeadline =
    (isPlanning || isCultivating) &&
    crops.some(
      (crop) =>
        Number(crop.delivered_kg || 0) <
        Number(crop.target_kg)
    );

  const canDelete =
    isPlanning &&
    crops.every(
      (crop) =>
        Number(crop.committed_kg || 0) === 0 &&
        Number(crop.harvested_kg || 0) === 0 &&
        Number(crop.delivered_kg || 0) === 0 &&
        Number(crop.sold_kg || 0) === 0
    );

  const selectedCrop = crops.find(
    (crop) => crop.crop_name === cropName
  );

  const minTarget = selectedCrop
    ? Math.max(
        0.001,
        Number(selectedCrop.delivered_kg || 0),
        isPlanning
          ? Number(selectedCrop.committed_kg || 0)
          : 0
      )
    : 0.001;

  const maxTarget = selectedCrop
    ? Math.round(
        Number(selectedCrop.target_kg) * 1000 - 1
      ) / 1000
    : 0;

  const totalTarget = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.target_kg || 0),
    0
  );

  const totalCommitted = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.committed_kg || 0),
    0
  );

  const progress =
    totalTarget > 0
      ? Math.min(
          100,
          (totalCommitted / totalTarget) * 100
        )
      : 0;

  const openAction = (nextAction) => {
    setError("");
    setQuantity("");
    setDeadline("");

    const eligibleCrops =
      nextAction === "update_delivery_deadline"
        ? crops.filter(
            (crop) =>
              Number(crop.delivered_kg || 0) <
              Number(crop.target_kg)
          )
        : crops;

    setCropName(
      eligibleCrops[0]?.crop_name || ""
    );

    setAction(nextAction);
  };

  const closeAction = () => {
    if (loading) return;

    setAction(null);
    setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!project.is_creator) {
      setError("Only the project creator can perform this action.");
      return;
    }

    const payload = { action };

    if (action === "revise_target") {
      const value = Number(quantity);

      if (
        !selectedCrop ||
        quantity.trim() === "" ||
        !Number.isFinite(value) ||
        value < minTarget ||
        value > maxTarget
      ) {
        setError(
          `Enter a reduced target between ${minTarget} and ${maxTarget} kg.`
        );
        return;
      }

      payload.crop_name = cropName;
      payload.quantity_kg = value;
    }

    if (action === "update_delivery_deadline") {
      if (
        !selectedCrop ||
        !deadline ||
        deadline <= today ||
        deadline <= project.contribution_deadline
      ) {
        setError(
          "Delivery deadline must be after today and the contribution deadline."
        );
        return;
      }

      payload.crop_name = cropName;
      payload.delivery_deadline = deadline;
    }

    try {
      setLoading(true);

      if (action === "delete") {
        const result = await deleteProject(
          communityId,
          project.project_id
        );

        setAction(null);

        await onDeleted(result);
        return;
      }

      const result = await updateProject(
        communityId,
        project.project_id,
        payload
      );

      setAction(null);

      await onSuccess(result);
    } catch (err) {
      const detail = err.response?.data?.detail;

      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail.map((item) => item.msg).join(", ")
            : "Unable to complete this action."
      );
    } finally {
      setLoading(false);
    }
  };

  const actions = [
    {
      id: "open_round_2",
      icon: "🤝",
      title: "Open Round 2",
      description:
        "Allow growers to increase their existing commitments.",
      enabled: canOpenRound2,
      reason:
        "Available after the Round 1 deadline if any crop target remains unmet.",
      confirmation:
        "Open Round 2 and allow additional contributions?",
    },
    {
      id: "start_cultivation",
      icon: "🌱",
      title: "Start Cultivation",
      description:
        "Close contribution editing and begin cultivation.",
      enabled: canStartCultivation,
      reason:
        "All crop targets must be fully committed and delivery deadlines must be in the future.",
      confirmation:
        "Start cultivation? Contribution editing will close.",
    },
    {
      id: "revise_target",
      icon: "🎯",
      title: "Revise Crop Target",
      description:
        "Reduce the required quantity for a crop.",
      enabled: canReviseTarget,
      reason:
        "Available during Round 2 planning or cultivation.",
    },
    {
      id: "update_delivery_deadline",
      icon: "📅",
      title: "Update Delivery Deadline",
      description:
        "Change the delivery date for an unfinished crop.",
      enabled: canUpdateDeadline,
      reason:
        "Available for unfinished crops during planning or cultivation.",
    },
    {
      id: "delete",
      icon: "🗑️",
      title: "Delete Project",
      description:
        "Permanently remove an unused farming project.",
      enabled: canDelete,
      reason:
        "Only unused planning projects can be deleted. Backend eligibility checks also apply.",
      confirmation:
        "Permanently delete this project? This cannot be undone.",
    },
  ];

  const currentAction = actions.find(
    (item) => item.id === action
  );

  if (!project.is_creator) {
    return (
      <div className="jf-empty">
        <h3>Creator access only</h3>
        <p>
          Only the project creator can manage
          the farming project.
        </p>
      </div>
    );
  }

  return (
    <div className="jf-management">

      <section className="jf-management-hero">
        <span className="jf-eyebrow">
          CREATOR WORKSPACE
        </span>

        <h2>Project Management</h2>

        <p>
          Manage contributions, cultivation,
          crop targets and delivery schedules.
        </p>
      </section>

      <section className="jf-management-summary">

        <div className="jf-dashboard-heading">
          <div>
            <h2>Contribution status</h2>

            <p>
              Round {round} · {project.status}
            </p>
          </div>

          <strong>
            {Math.round(progress)}%
          </strong>
        </div>

        <div className="jf-progress-track">
          <div
            className="jf-progress-fill"
            style={{
              width: `${progress}%`,
            }}
          />
        </div>

        <div className="jf-project-metrics">

          <div>
            <small>Collective target</small>
            <strong>
              {formatKg(totalTarget)} kg
            </strong>
          </div>

          <div>
            <small>Total committed</small>
            <strong>
              {formatKg(totalCommitted)} kg
            </strong>
          </div>

          <div>
            <small>Contribution deadline</small>
            <strong>
              {project.contribution_deadline}
            </strong>
          </div>

        </div>

        {crops.map((crop) => (
          <div
            className="jf-management-crop"
            key={crop.crop_name}
          >
            <strong>{crop.crop_name}</strong>

            <span>
              {formatKg(crop.committed_kg)}
              {" / "}
              {formatKg(crop.target_kg)} kg
            </span>
          </div>
        ))}

      </section>

      <div className="jf-management-actions">

        {actions.map((item) => (
          <article
            key={item.id}
            className={`jf-management-card ${
              item.id === "delete"
                ? "jf-management-danger"
                : ""
            }`}
          >
            <div className="jf-management-icon">
              {item.icon}
            </div>

            <div className="jf-management-content">
              <h3>{item.title}</h3>

              <p>{item.description}</p>

              {!item.enabled && (
                <small>{item.reason}</small>
              )}
            </div>

            <button
              className={
                item.id === "delete"
                  ? "jf-danger-button"
                  : "jf-primary"
              }
              disabled={!item.enabled || loading}
              onClick={() => openAction(item.id)}
            >
              {item.enabled
                ? item.title
                : "Unavailable"}
            </button>

          </article>
        ))}

      </div>

      {action && currentAction && (
        <div className="jf-modal-overlay">
          <div className="jf-modal">

            <div className="jf-modal-header">
              <div>
                <span className="jf-eyebrow">
                  PROJECT MANAGEMENT
                </span>

                <h2>{currentAction.title}</h2>

                <p>{currentAction.description}</p>
              </div>

              <button
                className="jf-close"
                onClick={closeAction}
                disabled={loading}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit}>

              {currentAction.confirmation && (
                <div className="jf-allocation">
                  {currentAction.confirmation}
                </div>
              )}

              {(action === "revise_target" ||
                action === "update_delivery_deadline") && (
                <label>
                  Select crop

                  <select
                    value={cropName}
                    onChange={(e) => {
                      setCropName(e.target.value);
                      setQuantity("");
                      setDeadline("");
                      setError("");
                    }}
                    disabled={loading}
                    required
                  >
                    {crops
                      .filter(
                        (crop) =>
                          action !==
                            "update_delivery_deadline" ||
                          Number(crop.delivered_kg || 0) <
                            Number(crop.target_kg)
                      )
                      .map((crop) => (
                        <option
                          key={crop.crop_name}
                          value={crop.crop_name}
                        >
                          {crop.crop_name}
                        </option>
                      ))}
                  </select>
                </label>
              )}

              {action === "revise_target" &&
                selectedCrop && (
                  <>
                    <div className="jf-allocation">
                      Current target:{" "}
                      {formatKg(
                        selectedCrop.target_kg
                      )} kg

                      <br />

                      Committed:{" "}
                      {formatKg(
                        selectedCrop.committed_kg
                      )} kg

                      <br />

                      Delivered:{" "}
                      {formatKg(
                        selectedCrop.delivered_kg
                      )} kg
                    </div>

                    {maxTarget < minTarget ? (
                      <div className="jf-error">
                        This crop cannot be reduced
                        further under the current rules.
                      </div>
                    ) : (
                      <label>
                        Revised target (kg)

                        <input
                          type="number"
                          min={minTarget}
                          max={maxTarget}
                          step="0.001"
                          value={quantity}
                          onChange={(e) =>
                            setQuantity(e.target.value)
                          }
                          disabled={loading}
                          required
                        />
                      </label>
                    )}
                  </>
                )}

              {action ===
                "update_delivery_deadline" &&
                selectedCrop && (
                  <>
                    <div className="jf-allocation">
                      Current deadline:{" "}
                      {selectedCrop.delivery_deadline}
                    </div>

                    <label>
                      New delivery deadline

                      <input
                        type="date"
                        value={deadline}
                        onChange={(e) =>
                          setDeadline(e.target.value)
                        }
                        disabled={loading}
                        required
                      />
                    </label>
                  </>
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
                  onClick={closeAction}
                  disabled={loading}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className={
                    action === "delete"
                      ? "jf-danger-button"
                      : "jf-primary"
                  }
                  disabled={
                    loading ||
                    (action === "revise_target" &&
                      maxTarget < minTarget)
                  }
                >
                  {loading
                    ? "Processing..."
                    : currentAction.title}
                </button>

              </div>

            </form>

          </div>
        </div>
      )}

    </div>
  );
}