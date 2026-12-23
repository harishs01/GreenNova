import { useState, useRef, useEffect } from "react";
import GrowerAddresses from "./GrowerAddresses";
import { X, PackagePlus } from "lucide-react";

import {
  allocateSellerHarvest,

  sellerError,
} from "../../services/sellerService";

import {
  getHarvestBalance,
  toGrams,
} from "../../services/harvestAllocationUtils";

export default function HarvestAllocationModal({
  plant,
  pickup,

  onClose,
  onSuccess,
}) {
  const balance = getHarvestBalance(plant);

  const [quantity, setQuantity] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);

  const busy = useRef(false);
  const dialog = useRef(null);
  const requestId = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();

    return () => element?.close();
  }, []);


  const [pointId, setPointId] = useState(pickup?.address_id || "");
  const [radius, setRadius] = useState(String(pickup?.delivery_radius_km ?? ""));
  const grams = toGrams(quantity);

  const valid =
    Boolean(pointId) && Number.isFinite(Number(radius)) && Number(radius) > 0 &&
    balance.valid &&
    grams > 0 &&
    grams <= balance.remaining;

  async function handleSubmit(event) {
    event.preventDefault();

    if (!valid || busy.current) return;

    busy.current = true;
    setLoading(true);
    setError("");

    requestId.current ||= crypto.randomUUID();

    try {
      const result = await allocateSellerHarvest(
        plant.plant_id,
        grams,
        requestId.current, pointId, Number(radius)
      );

      onSuccess(result);
    } catch (err) {
      const status = err.response?.status;

      const ambiguous =
        !status || status >= 500 || status === 408;

      setUncertain(ambiguous);

      setError(
        ambiguous
          ? "Result could not be confirmed. Retry the same request."
          : sellerError(err)
      );
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="ss-modal" style={{ maxHeight: "90vh", overflowY: "auto" }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy.current && !uncertain) onClose();
      }}
    >
      <form onSubmit={handleSubmit}>
        <div className="ss-modal-header">
          <PackagePlus size={26} />

          <h2>Allocate Harvest</h2>

          <button
            type="button"
            className="ss-icon-button"
            disabled={loading || uncertain}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={22} />
          </button>
        </div>

        <h3>{plant.crop_name}</h3>

        <p>Total harvested: {balance.total / 1000} kg</p>

        <div className="ss-allocation-summary">
          <div>
            <span>Individual allocated</span>
            <strong>{balance.individual / 1000} kg</strong>
          </div>

          <div>
            <span>Community allocated</span>
            <strong>{balance.community / 1000} kg</strong>
          </div>
        </div>

        <p>
          Available to allocate:{" "}
          <strong>{balance.remaining / 1000} kg</strong>
        </p>

        {pickup ? (
          <p>Batch pickup · {pickup.formatted_address} · {pickup.delivery_radius_km} km
            <br/>Additional stock stays at this pickup point.</p>
        ) : <>
          <GrowerAddresses batch selectedId={pointId} disabled={loading || uncertain}
            onPick={point => {
              setPointId(point?.id || "");
              if (!point) setRadius("");
              else if (!radius) setRadius(String(point.delivery_radius_km));
              requestId.current = null;
              setError("");
            }} />
          <label htmlFor="batch-radius">Batch delivery radius (km)</label>
          <input id="batch-radius" type="number" min="0" step="any" required
            value={radius} disabled={loading || uncertain || !pointId}
            onChange={e => { setRadius(e.target.value); requestId.current = null; }}/>
          <p className="ss-muted">The address and radius stay fixed for this harvest batch.</p>
        </>}

        <label htmlFor="ss-quantity">
          Quantity to allocate (kg)
        </label>

        <input
          id="ss-quantity"
          type="number"
          min="0.001"
          max={balance.remaining / 1000}
          step="0.001"
          value={quantity}
          disabled={loading || uncertain}
          onChange={(event) => {
            setQuantity(event.target.value);
            requestId.current = null;
            setError("");
          }}
          required
          autoFocus
        />

        <div className="ss-allocation-summary">
          <div>
            <span>New allocation</span>
            <strong>{valid ? grams / 1000 : 0} kg</strong>
          </div>

          <div>
            <span>Remaining harvest</span>
            <strong>
              {(balance.remaining - (grams <= balance.remaining ? grams : 0)) / 1000} kg
            </strong>
          </div>
        </div>

        <p className="ss-muted">
          You can allocate the remaining harvest later.
          This does not publish a marketplace listing.
        </p>

        {!balance.valid && (
          <div className="ss-error">
            Harvest balance is inconsistent. Refresh your workspace.
          </div>
        )}

        {error && (
          <div className="ss-error" role="alert">
            {error}
          </div>
        )}

        <button
          className="ss-primary"
          type="submit"
          disabled={!valid || loading}
        >
          {loading
            ? "Allocating..."
            : uncertain
              ? "Retry Same Allocation"
              : "Add to Seller Inventory"}
        </button>
      </form>
    </dialog>
  );
}



