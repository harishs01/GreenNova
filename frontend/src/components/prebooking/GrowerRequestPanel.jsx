import { useEffect, useRef, useState } from "react";

import {
  CalendarDays,
  MapPin
} from "lucide-react";

import {
  formatKg,
  formatPaise,
  toMinorUnits,
  potentialValue
} from "../../services/marketplaceService";

import {
  getSellerInventory,
  sellerError
} from "../../services/sellerService";

import {
  incomingProduceRequests,
  actOnProduceRequest
} from "../../services/prebookingService";

import "../../styles/prebooking.css";

const statusText = {
  pending: "New request",
  quoted: "Awaiting confirmation",
  accepted: "Awaiting harvest",
  ready: "Ready for checkout",
  converted: "Order placed",
  rejected: "Rejected",
  cancelled: "Cancelled"
};

function matchesCrop(requested, actual) {

  const r = String(requested || "").trim().toLowerCase();
  const a = String(actual || "").trim().toLowerCase();

  return Boolean(r) && (
    a === r ||
    a.startsWith(r + " - ") ||
    (
      !r.includes(" - ") &&
      !r.includes("(") &&
      a.startsWith(r + " (")
    )
  );
}

export default function GrowerRequestPanel({
  uid,
  refresh,
  onChange
}) {

  const [requests, setRequests] = useState([]);
  const [stock, setStock] = useState([]);
  const [selected, setSelected] = useState({});
  const [quotePrices, setQuotePrices] = useState({});
  const [filter, setFilter] = useState("active");

  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");
  const [stockError, setStockError] = useState("");
  const [notice, setNotice] = useState("");

  const lock = useRef(false);

  const reload = () => setVersion(v => v + 1);

  useEffect(() => {

    let live = true;

    setLoading(true);
    setError("");
    setStockError("");

    Promise.allSettled([
      incomingProduceRequests(uid),
      getSellerInventory()
    ])
      .then(([a, b]) => {

        if (!live) return;

        setRequests(
          a.status === "fulfilled"
            ? a.value.bookings || []
            : []
        );

        setStock(
          b.status === "fulfilled"
            ? b.value.inventory || []
            : []
        );

        if (a.status === "rejected") {
          setError("Unable to load requests. Please refresh.");
        }

        if (b.status === "rejected") {
          setStockError("Inventory unavailable. Please refresh.");
        }

      })
      .finally(() => {

        if (live) setLoading(false);

      });

    return () => {
      live = false;
    };

  }, [uid, refresh, version]);

  async function perform(callback, message) {

    if (lock.current) return;

    lock.current = true;

    setBusy(true);
    setError("");
    setNotice("");

    try {

      await callback();

      setNotice(message);

      if (onChange) {
        onChange();
      } else {
        reload();
      }

    } catch (err) {

      setError(sellerError(err));

    } finally {

      lock.current = false;
      setBusy(false);

    }
  }

  const visible = requests.filter(b =>
    filter === "all" ||
    (
      filter === "active"
        ? ["pending", "quoted", "accepted", "ready"].includes(b.status)
        : b.status === filter
    )
  );

  return (

    <section className="pb-workspace">

      <div className="pb-heading">

        <h2>Incoming Requests</h2>

        <select
          value={filter}
          onChange={e => setFilter(e.target.value)}
          aria-label="Filter requests"
        >
          <option value="active">Active requests</option>
          <option value="pending">New requests</option>
          <option value="quoted">Awaiting confirmation</option>
          <option value="accepted">Awaiting harvest</option>
          <option value="ready">Ready</option>
          <option value="all">All requests</option>
        </select>

      </div>

      {error && (
        <p className="pb-error" role="alert">{error}</p>
      )}

      {notice && (
        <p className="pb-notice" role="status">{notice}</p>
      )}

      {stockError && (
        <p className="pb-error" role="alert">{stockError}</p>
      )}

      {loading ? (

        <p role="status">Loading requests...</p>

      ) : (

        <div className="pb-grid">

          {visible.map(b => {

            const quotePrice = toMinorUnits(
              quotePrices[b.booking_id] || "",
              2,
              10000000
            );

            const quoteTotal = quotePrice
              ? potentialValue(b.quantity_g, quotePrice)
              : 0;

            const candidates = stock.filter(s =>
              s.owner_type === "individual" &&
              s.plant_id &&
              matchesCrop(b.crop_name, s.crop_name) &&
              s.available_quantity_g >= b.quantity_g
            );

            const selectedPlant = candidates.find(s =>
              s.plant_id === selected[b.booking_id]
            );

            const act = (action, extra = {}) => {

              const message =
                action === "quote"
                  ? "Price sent for consumer confirmation."
                  : action === "ready"
                    ? "Stock reserved. Consumer can place the order."
                    : "Request updated.";

              perform(
                () => actOnProduceRequest(
                  uid,
                  b.booking_id,
                  { action, ...extra }
                ),
                message
              );

            };

            return (

              <article
                className="pb-card"
                key={b.booking_id}
              >

                <div className="pb-heading">
                  <strong>{b.crop_name}</strong>

                  <span className="pb-status">
                    {statusText[b.status] || b.status}
                  </span>
                </div>

                <p>Requested by: {b.consumer_name || "Consumer"}</p>

                <p>
                  <MapPin size={15} />{" "}
                  {b.distance_km == null
                    ? "Distance unavailable"
                    : `Approx. ${b.distance_km} km`}
                </p>

                <p>
                  <CalendarDays size={15} />{" "}
                  Required by: {b.required_date}
                </p>

                <p>
                  Quantity: <strong>{formatKg(b.quantity_g)}</strong>
                </p>

                {b.notes && <p>Notes: {b.notes}</p>}

                {b.within_delivery_radius === false && (
                  <p className="pb-notice">
                    Outside current delivery coverage.
                    Confirm feasible delivery before marking ready.
                  </p>
                )}

                {b.status !== "pending" &&
                  b.price_per_kg_paise != null && (

                    <div className="pb-metrics">
                      <strong>
                        {formatPaise(b.price_per_kg_paise)}/kg
                        {" · "}
                        {formatPaise(b.amount_paise)} total
                      </strong>
                    </div>

                )}

                {b.status === "pending" && (

                  <>

                    <label>
                      Selling price (₹/kg)

                      <input
                        type="number"
                        min="0.01"
                        max="100000"
                        step="0.01"
                        value={quotePrices[b.booking_id] || ""}
                        disabled={busy}
                        onChange={e =>
                          setQuotePrices(previous => ({
                            ...previous,
                            [b.booking_id]: e.target.value
                          }))
                        }
                      />

                    </label>

                    <p>
                      Total: {quoteTotal > 0
                        ? formatPaise(quoteTotal)
                        : "—"}
                    </p>

                    <button
                      className="pb-primary"
                      disabled={busy || !quotePrice || quoteTotal <= 0}
                      onClick={() =>
                        act("quote", {
                          price_per_kg_paise: quotePrice
                        })
                      }
                    >
                      Accept &amp; Send Price
                    </button>

                  </>

                )}

                {b.status === "quoted" && (

                  <p className="pb-notice">
                    Waiting for consumer confirmation.
                  </p>

                )}

                {b.status === "accepted" && (

                  <>

                    <label>

                      Select harvested stock

                      <select
                        disabled={busy || !candidates.length}
                        value={selectedPlant?.plant_id || ""}
                        onChange={e =>
                          setSelected(previous => ({
                            ...previous,
                            [b.booking_id]: e.target.value
                          }))
                        }
                      >

                        <option value="">
                          Choose inventory
                        </option>

                        {candidates.map(s => (

                          <option
                            key={s.plant_id}
                            value={s.plant_id}
                          >
                            {s.crop_name} · {s.garden_name || "My garden"}
                            {" · "}
                            {formatKg(s.available_quantity_g)} available
                          </option>

                        ))}

                      </select>

                    </label>

                    {!candidates.length && (

                      <p>
                        Harvest the requested crop and add enough stock
                        to Inventory first.
                      </p>

                    )}

                    <button
                      className="pb-primary"
                      disabled={busy || !selectedPlant || Boolean(stockError)}
                      onClick={() => {

                        if (window.confirm(
                          `Reserve ${formatKg(b.quantity_g)}?`
                        )) {

                          act("ready", {
                            plant_id: selectedPlant.plant_id
                          });

                        }

                      }}
                    >
                      Reserve stock &amp; mark ready
                    </button>

                  </>

                )}

                {b.status === "ready" && (

                  <p className="pb-notice">
                    {formatKg(b.confirmed_quantity_g)} reserved.
                    Waiting for consumer checkout.
                  </p>

                )}

                {b.status === "converted" && (

                  <p>Track this order in Orders.</p>

                )}

                {["pending", "quoted", "accepted", "ready"]
                  .includes(b.status) && (

                    <button
                      className="pb-secondary"
                      disabled={busy}
                      onClick={() => {

                        if (window.confirm(
                          "Reject this request and release any reserved stock?"
                        )) {

                          act("reject");

                        }

                      }}
                    >
                      Reject request
                    </button>

                )}

              </article>

            );

          })}

          {!visible.length && !error && (

            <p className="pb-card">
              No requests found.
            </p>

          )}

        </div>

      )}

    </section>

  );

}