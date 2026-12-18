import { useState } from "react";
import { recordProjectSale } from "../../services/financeService";
import "../../styles/community/finance.css";

const formatMoney = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

export default function RecordSaleModal({
  communityId,
  projectId,
  finance,
  onClose,
  onSuccess,
}) {
  const availableCrops = (finance.crop_finance || []).filter(
    (crop) => Number(crop.unsold_kg) > 0
  );

  const firstCrop = availableCrops[0];

  const [cropName, setCropName] = useState(
    firstCrop?.crop_name || ""
  );

  const [quantity, setQuantity] = useState(
    String(firstCrop?.unsold_kg || "")
  );

  const [price, setPrice] = useState(
    String(firstCrop?.expected_price_per_kg || "")
  );

  const [buyerName, setBuyerName] = useState("");

  const [referenceId, setReferenceId] = useState(
    () => `sale_${crypto.randomUUID()}`
  );

  const [loading, setLoading] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState("");

  const selectedCrop = availableCrops.find(
    (crop) => crop.crop_name === cropName
  );

  const availableQuantity = Number(
    selectedCrop?.unsold_kg || 0
  );

  const quantityValue = Number(quantity);
  const priceValue = Number(price);

  const estimatedRevenue =
    Math.round(
      Math.round(quantityValue * 1000) *
      Math.round(priceValue * 100) / 1000
    ) / 100;

  const canRecord =
    finance.is_creator &&
    finance.status === "fulfilled" &&
    !finance.finance_finalized &&
    availableCrops.length > 0;

  const handleCropChange = (event) => {
    const name = event.target.value;

    const crop = availableCrops.find(
      (item) => item.crop_name === name
    );

    setCropName(name);
    setQuantity(String(crop?.unsold_kg || ""));
    setPrice(String(crop?.expected_price_per_kg || ""));
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (loading) return;

    setError("");

    if (!canRecord) {
      setError("Sales cannot be recorded for this project.");
      return;
    }

    if (!selectedCrop) {
      setError("Please select a crop.");
      return;
    }

    if (
      !quantity.trim() ||
      !Number.isFinite(quantityValue) ||
      quantityValue < 0.001 ||
      quantityValue > availableQuantity ||
      quantityValue > 100000
    ) {
      setError(
        `Enter a quantity between 0.001 and ${availableQuantity} kg.`
      );
      return;
    }

    if (
      !price.trim() ||
      !Number.isFinite(priceValue) ||
      priceValue < 0.01 ||
      priceValue > 100000
    ) {
      setError("Enter a valid selling price.");
      return;
    }

    if (
      Math.abs(quantityValue * 1000 -
        Math.round(quantityValue * 1000)) > 0.000001 ||
      Math.abs(priceValue * 100 -
        Math.round(priceValue * 100)) > 0.000001
    ) {
      setError("Use up to 3 decimals for kg and 2 for price.");
      return;
    }

    if (estimatedRevenue < 0.01) {
      setError("Sale revenue must be at least ₹0.01.");
      return;
    }

    if (buyerName.trim().length > 150) {
      setError("Buyer name must not exceed 150 characters.");
      return;
    }

    setLoading(true);
    setAttempted(true);

    try {
      const result = await recordProjectSale(
        communityId,
        projectId,
        {
          crop_name: cropName,
          quantity_kg: quantityValue,
          price_per_kg: priceValue,
          buyer_name: buyerName.trim(),
          reference_id: referenceId,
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
            : "Unable to confirm sale. Retry with the same details."
      );

      // Unlock editing only after a definite validation
      // or permission rejection.
      if ([400, 403, 404, 422].includes(err.response?.status)) {
        setAttempted(false);
        setReferenceId(`sale_${crypto.randomUUID()}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="jf-modal-overlay">
      <div
        className="jf-modal pf-sale-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-modal-title"
      >
        <div className="jf-modal-header">
          <div>
            <span className="jf-eyebrow">
              COLLECTIVE FARMING REVENUE
            </span>

            <h2 id="sale-modal-title">
              Record Project Sale
            </h2>

            <p>
              Record the actual quantity sold and
              the agreed selling price.
            </p>
          </div>

          <button
            type="button"
            className="jf-close"
            onClick={onClose}
            disabled={loading || attempted}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {!canRecord && (
          <div className="jf-error">
            No eligible crops are available for sale.
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <fieldset
            className="jf-fieldset"
            disabled={loading || attempted || !canRecord}
          >
            <label>
              Select Crop

              <select
                value={cropName}
                onChange={handleCropChange}
                required
              >
                {availableCrops.map((crop) => (
                  <option
                    key={crop.crop_name}
                    value={crop.crop_name}
                  >
                    {crop.crop_name} (
                    {formatKg(crop.unsold_kg)} kg available)
                  </option>
                ))}
              </select>
            </label>

            <div className="pf-sale-stock">
              <div>
                <small>Confirmed Delivery</small>
                <strong>
                  {formatKg(selectedCrop?.delivered_kg)} kg
                </strong>
              </div>

              <div>
                <small>Already Sold</small>
                <strong>
                  {formatKg(selectedCrop?.sold_kg)} kg
                </strong>
              </div>

              <div>
                <small>Available for Sale</small>
                <strong>
                  {formatKg(availableQuantity)} kg
                </strong>
              </div>
            </div>

            <div className="jf-form-grid">
              <label>
                Quantity Sold (kg)

                <input
                  type="number"
                  min="0.001"
                  max={availableQuantity}
                  step="0.001"
                  value={quantity}
                  onChange={(event) =>
                    setQuantity(event.target.value)
                  }
                  required
                />
              </label>

              <label>
                Selling Price (₹/kg)

                <input
                  type="number"
                  min="0.01"
                  max="100000"
                  step="0.01"
                  value={price}
                  onChange={(event) =>
                    setPrice(event.target.value)
                  }
                  required
                />
              </label>
            </div>

            <label>
              Buyer Name (Optional)

              <input
                type="text"
                maxLength={150}
                placeholder="Defaults to project buyer"
                value={buyerName}
                onChange={(event) =>
                  setBuyerName(event.target.value)
                }
              />
            </label>
          </fieldset>

          <div className="pf-revenue-preview">
            <span>Estimated Sale Revenue</span>

            <h2>
              {formatMoney(estimatedRevenue)}
            </h2>

            <p>
              {formatKg(quantityValue)} kg ×{" "}
              {formatMoney(priceValue)} per kg
            </p>
          </div>

          <div className="jf-allocation">
            Revenue will be distributed according
            to each grower's confirmed delivery.
            This records a sale, not an online payment.
          </div>

          {error && (
            <div className="jf-error">
              {error}
            </div>
          )}

          {attempted && !loading && error && (
            <p>
              Retry with the same sale reference to
              avoid duplicate transactions.
            </p>
          )}

          <div className="jf-modal-actions">
            <button
              type="button"
              className="jf-secondary"
              onClick={onClose}
              disabled={loading || attempted}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="jf-primary"
              disabled={loading || !canRecord}
            >
              {loading
                ? "Recording Sale..."
                : attempted
                  ? "Retry Sale"
                  : "Confirm Sale"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}