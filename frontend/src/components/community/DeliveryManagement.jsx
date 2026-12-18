import { useState } from "react";
import DeliveryModal from "./DeliveryModal";
import "../../styles/community/joint-farming.css";

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

export default function DeliveryManagement({
  communityId,
  project,
  onSuccess,
}) {
  const [selectedDelivery, setSelectedDelivery] =
    useState(null);

  const crops = project.crops || [];
  const participants = project.participants || [];

  const isCreator = Boolean(project.is_creator);

  const canConfirm =
    isCreator && project.status === "cultivating";

  const totalTarget = crops.reduce(
    (sum, crop) => sum + Number(crop.target_kg || 0),
    0
  );

  const totalHarvested = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.harvested_kg || 0),
    0
  );

  const totalDelivered = crops.reduce(
    (sum, crop) =>
      sum + Number(crop.delivered_kg || 0),
    0
  );

  const remaining = Math.max(
    0,
    totalTarget - totalDelivered
  );

  const progress =
    totalTarget > 0
      ? Math.min(
          100,
          (totalDelivered / totalTarget) * 100
        )
      : 0;

  const handleSuccess = async (result) => {
    setSelectedDelivery(null);
    await onSuccess(result);
  };

  if (!isCreator) {
    return (
      <div className="jf-empty">
        <h3>Creator Access Only</h3>
        <p>
          Only the project creator can confirm
          grower deliveries.
        </p>
      </div>
    );
  }

  return (
    <div className="jf-delivery">

      {/* Delivery Hero */}

      <div className="jf-delivery-hero">
        <span className="jf-eyebrow">
          CREATOR WORKSPACE
        </span>

        <h2>Delivery Management</h2>

        <p>
          Track harvested crops, confirm individual
          deliveries and fulfill the collective
          farming target.
        </p>
      </div>

      {/* Delivery Summary */}

      <div className="jf-dashboard-stats">

        <div>
          <small>Total Target</small>
          <strong>{formatKg(totalTarget)} kg</strong>
        </div>

        <div>
          <small>Total Harvested</small>
          <strong>
            {formatKg(totalHarvested)} kg
          </strong>
        </div>

        <div>
          <small>Total Delivered</small>
          <strong>
            {formatKg(totalDelivered)} kg
          </strong>
        </div>

        <div>
          <small>Remaining Delivery</small>
          <strong>{formatKg(remaining)} kg</strong>
        </div>

      </div>

      {/* Collective Progress */}

      <div className="jf-delivery-progress">

        <div className="jf-delivery-progress-heading">
          <div>
            <span className="jf-eyebrow">
              COLLECTIVE PROGRESS
            </span>

            <h3>Delivery Target</h3>
          </div>

          <strong>{progress.toFixed(1)}%</strong>
        </div>

        <div
          className="jf-delivery-track"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Collective delivery progress"
        >
          <div
            className="jf-delivery-fill"
            style={{ width: `${progress}%` }}
          />
        </div>

        <p>
          {formatKg(totalDelivered)} kg delivered
          out of {formatKg(totalTarget)} kg
        </p>

      </div>

      {/* Project Status */}

      {project.status === "planning" && (
        <div className="jf-allocation">
          Delivery confirmation will become
          available after cultivation starts.
        </div>
      )}

      {["fulfilled", "completed"].includes(
        project.status
      ) && (
        <div className="jf-success">
          🎉 The collective delivery target has
          been fulfilled successfully!
        </div>
      )}

      {/* Participant Deliveries */}

      <div className="jf-dashboard-heading">
        <div>
          <span className="jf-eyebrow">
            INDIVIDUAL CONTRIBUTIONS
          </span>

          <h2>Grower Deliveries</h2>

          <p>
            Confirm the actual quantity delivered
            by each participant.
          </p>
        </div>
      </div>

      <div className="jf-delivery-grid">

        {participants.map((participant) => (
          <article
            className="jf-delivery-card"
            key={participant.uid}
          >

            <div className="jf-delivery-card-header">

              <div className="jf-delivery-avatar">
                🌱
              </div>

              <div>
                <h3>
                  {participant.name || "Grower"}
                </h3>

                <small>
                  {participant.is_creator
                    ? "Project Creator"
                    : "Community Grower"}
                </small>
              </div>

            </div>

            {(participant.contributions || []).map(
              (personal) => {
                const crop = crops.find(
                  (item) =>
                    item.crop_name ===
                    personal.crop_name
                );

                if (!crop) return null;

                const committed = Number(
                  personal.committed_kg || 0
                );

                const harvested = Number(
                  personal.harvested_kg || 0
                );

                const delivered = Number(
                  personal.delivered_kg || 0
                );

                const available = Math.max(
                  0,
                  harvested - delivered
                );

                const cropRemaining = Math.max(
                  0,
                  Number(crop.target_kg || 0) -
                    Number(crop.delivered_kg || 0)
                );

                const additionalAllowed = Math.min(
                  available,
                  cropRemaining
                );

                const deliveryProgress =
                  committed > 0
                    ? Math.min(
                        100,
                        (delivered / committed) * 100
                      )
                    : 0;

                const goalReached =
                  committed > 0 &&
                  delivered >= committed;

                const canEdit =
                  canConfirm &&
                  (additionalAllowed > 0 ||
                    delivered >
                      Number(personal.sold_kg || 0));

                return (
                  <div
                    className="jf-delivery-crop"
                    key={personal.crop_name}
                  >

                    <div className="jf-delivery-crop-heading">

                      <h4>
                        {personal.crop_name}
                      </h4>

                      <span
                        className={
                          goalReached
                            ? "jf-delivery-badge completed"
                            : "jf-delivery-badge"
                        }
                      >
                        {goalReached
                          ? "Commitment Delivered"
                          : delivered > 0
                          ? "Partially Delivered"
                          : harvested > 0
                          ? "Ready for Delivery"
                          : "Awaiting Harvest"}
                      </span>

                    </div>

                    <div className="jf-delivery-metrics">

                      <div>
                        <small>Committed</small>
                        <strong>
                          {formatKg(committed)} kg
                        </strong>
                      </div>

                      <div>
                        <small>Harvested</small>
                        <strong>
                          {formatKg(harvested)} kg
                        </strong>
                      </div>

                      <div>
                        <small>Delivered</small>
                        <strong>
                          {formatKg(delivered)} kg
                        </strong>
                      </div>

                      <div>
                        <small>Available</small>
                        <strong>
                          {formatKg(available)} kg
                        </strong>
                      </div>

                    </div>

                    <div className="jf-delivery-track">
                      <div
                        className="jf-delivery-fill"
                        style={{
                          width: `${deliveryProgress}%`,
                        }}
                      />
                    </div>

                    <p className="jf-delivery-note">
                      {formatKg(delivered)} /{" "}
                      {formatKg(committed)} kg
                      commitment delivered
                    </p>

                    {canConfirm && (
                      <button
                        type="button"
                        className="jf-primary jf-delivery-button"
                        disabled={!canEdit}
                        onClick={() =>
                          setSelectedDelivery({
                            participant,
                            crop,
                          })
                        }
                      >
                        {delivered > 0
                          ? "Update Delivery"
                          : "Confirm Delivery"}
                      </button>
                    )}

                  </div>
                );
              }
            )}

          </article>
        ))}

      </div>

      {participants.length === 0 && (
        <div className="jf-empty">
          <h3>No participants found</h3>
        </div>
      )}

      {/* Confirmation Modal */}

      {selectedDelivery && canConfirm && (
        <DeliveryModal
          communityId={communityId}
          project={project}
          participant={selectedDelivery.participant}
          crop={selectedDelivery.crop}
          onClose={() => setSelectedDelivery(null)}
          onSuccess={handleSuccess}
        />
      )}

    </div>
  );
}