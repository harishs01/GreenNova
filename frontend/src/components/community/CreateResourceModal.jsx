import { useState } from "react";

import {
  createResource,
  getResourceError,
} from "../../services/resourceService";

const initialForm = {
  name: "",
  category: "seeds",
  description: "",
  quantity: "",
  unit: "piece",
  price_per_unit: "",
};

export default function CreateResourceModal({
  communityId,
  onClose,
  onSuccess,
}) {
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const total =
    Number(form.quantity) *
    Number(form.price_per_unit);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (loading) return;

    setError("");

    const payload = {
      name: form.name.trim(),
      category: form.category,
      description: form.description.trim(),
      quantity: Number(form.quantity),
      unit: form.unit,
      price_per_unit: Number(form.price_per_unit),
    };

    if (payload.name.length < 2) {
      setError("Enter a valid resource name.");
      return;
    }

    if (
      !Number.isInteger(payload.quantity) ||
      payload.quantity <= 0
    ) {
      setError("Quantity must be a positive integer.");
      return;
    }

    if (
      !Number.isInteger(payload.price_per_unit) ||
      payload.price_per_unit <= 0 ||
      payload.price_per_unit > 100000
    ) {
      setError("Enter a valid price between ₹1 and ₹100,000.");
      return;
    }

    setLoading(true);

    try {
      await createResource(communityId, payload);
    } catch (err) {
      setError(getResourceError(err));
      setLoading(false);
      return;
    }

    setLoading(false);
    onSuccess("Resource posted successfully.");
  };

  return (
    <div className="cd-modal-overlay">

      <div
        className="cd-modal rm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rm-create-title"
      >

        <button
          className="cd-modal-close"
          onClick={onClose}
          disabled={loading}
          aria-label="Close"
        >
          ×
        </button>

        <div className="cd-modal-icon">🌱</div>

        <span className="cd-eyebrow">
          SHARE WITH YOUR COMMUNITY
        </span>

        <h2 id="rm-create-title">
          Share your surplus.
        </h2>

        <p>
          Help fellow growers access affordable
          farming essentials.
        </p>

        <form onSubmit={handleSubmit}>

          <div className="rm-form-field">
            <label htmlFor="rm-name">
              Resource name
            </label>

            <input
              id="rm-name"
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="Organic potting soil"
              minLength={2}
              maxLength={100}
              disabled={loading}
              required
            />
          </div>

          <div className="rm-form-field">
            <label htmlFor="rm-category">
              Category
            </label>

            <select
              id="rm-category"
              name="category"
              value={form.category}
              onChange={handleChange}
              disabled={loading}
            >
              <option value="seeds">Seeds</option>
              <option value="containers">Containers</option>
              <option value="soil">Soil</option>
              <option value="fertilizers">Fertilizers</option>
              <option value="accessories">Accessories</option>
            </select>
          </div>

          <div className="rm-form-field">
            <label htmlFor="rm-description">
              Description (optional)
            </label>

            <textarea
              id="rm-description"
              name="description"
              value={form.description}
              onChange={handleChange}
              placeholder="Describe your resource..."
              maxLength={500}
              rows={3}
              disabled={loading}
            />
          </div>

          <div className="rm-form-grid">

            <div className="rm-form-field">
              <label htmlFor="rm-quantity">
                Quantity
              </label>

              <input
                id="rm-quantity"
                name="quantity"
                type="number"
                min="1"
                step="1"
                value={form.quantity}
                onChange={handleChange}
                disabled={loading}
                required
              />
            </div>

            <div className="rm-form-field">
              <label htmlFor="rm-unit">Unit</label>

              <select
                id="rm-unit"
                name="unit"
                value={form.unit}
                onChange={handleChange}
                disabled={loading}
              >
                <option value="piece">Piece</option>
                <option value="packet">Packet</option>
                <option value="kg">Kilogram</option>
                <option value="litre">Litre</option>
              </select>
            </div>

          </div>

          <div className="rm-form-field">
            <label htmlFor="rm-price">
              Price per unit (₹)
            </label>

            <input
              id="rm-price"
              name="price_per_unit"
              type="number"
              min="1"
              max="100000"
              step="1"
              value={form.price_per_unit}
              onChange={handleChange}
              disabled={loading}
              required
            />
          </div>

          <div className="rm-total">
            <span>Total listing value</span>

            <strong>
              ₹{total.toLocaleString("en-IN")}
            </strong>
          </div>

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
              disabled={loading}
            >
              {loading ? "Posting..." : "Post Resource"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}