import { useState } from "react";

import {
  requestResource,
  getResourceError,
} from "../../services/resourceService";

export default function RequestResourceModal({
  communityId,
  resource,
  onClose,
  onSuccess,
}) {
  const [quantity, setQuantity] = useState("1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const resourceId =
    resource.resource_id || resource.id;

  const available = Number(
    resource.available_quantity ?? resource.quantity
  );

  const price = Number(resource.price_per_unit);

  const total = Number(quantity) * price;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setError("");

    const requestedQuantity = Number(quantity);

    if (!resourceId) {
      setError("Resource ID is unavailable.");
      return;
    }

    if (
      !Number.isInteger(requestedQuantity) ||
      requestedQuantity <= 0
    ) {
      setError("Enter a valid quantity.");
      return;
    }

    if (
      !Number.isFinite(available) ||
      requestedQuantity > available
    ) {
      setError("Requested quantity exceeds available stock.");
      return;
    }

    setLoading(true);

    try {
      await requestResource(
        communityId,
        resourceId,
        requestedQuantity
      );
    } catch (err) {
      setError(getResourceError(err));
      setLoading(false);
      return;
    }

    setLoading(false);
    onSuccess("Resource request submitted successfully.");
  };

  return (
    <div className="cd-modal-overlay">

      <div
        className="cd-modal rm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rm-request-title"
      >

        <button
          className="cd-modal-close"
          onClick={onClose}
          disabled={loading}
          aria-label="Close"
        >
          ×
        </button>

        <div className="cd-modal-icon">🪴</div>

        <span className="cd-eyebrow">
          GROW WITH YOUR COMMUNITY
        </span>

        <h2 id="rm-request-title">
          Request resource.
        </h2>

        <div className="rm-resource-summary">

          <h3>{resource.name}</h3>

          <p>
            ₹{price.toLocaleString("en-IN")} / {resource.unit}
          </p>

          <small>
            {Number.isFinite(available)
              ? available
              : "Unknown"}{" "}
            {resource.unit} available
          </small>

        </div>

        <form onSubmit={handleSubmit}>

          <div className="rm-form-field">

            <label htmlFor="rm-request-quantity">
              Required quantity
            </label>

            <input
              id="rm-request-quantity"
              type="number"
              min="1"
              max={
                Number.isFinite(available)
                  ? available
                  : undefined
              }
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={loading}
              required
            />

          </div>

          <div className="rm-total">

            <span>Estimated total price</span>

            <strong>
              ₹{total.toLocaleString("en-IN")}
            </strong>

          </div>

          <p className="rm-request-note">
            Your request will be sent to the resource
            owner for approval. No online payment is
            collected here.
          </p>

          {error && (
            <div className="cd-modal-error" role="alert">
              {error}
            </div>
          )}

          <div className="cd-modal-actions">

            <button
              type="button"
              className="cd-secondary-btn"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="cd-primary-btn"
              disabled={
                loading ||
                !Number.isFinite(available) ||
                available <= 0
              }
            >
              {loading
                ? "Sending..."
                : "Send Request"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}