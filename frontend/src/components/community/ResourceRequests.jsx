import { useState } from "react";

import {
  updateResourceRequest,
  getResourceError,
} from "../../services/resourceService";

export default function ResourceRequests({
  communityId,
  requests = [],
  type = "incoming",
  onUpdated,
}) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const incoming = type === "incoming";

  const handleUpdate = async (requestId, status) => {
    if (busy) return;

    if (
      status === "completed" &&
      !window.confirm(
        "Confirm that the resource exchange is completed?"
      )
    ) {
      return;
    }

    setError("");
    setBusy(requestId);

    try {
      await updateResourceRequest(
        communityId,
        requestId,
        status
      );

      await onUpdated(
        `Request ${status} successfully.`
      );
    } catch (err) {
      setError(getResourceError(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rm-requests">

      <div className="rm-section-heading">
        <div>
          <h2>
            {incoming
              ? "Incoming requests"
              : "Outgoing requests"}
          </h2>

          <p>
            {incoming
              ? "Manage requests from fellow growers."
              : "Track your resource requests."}
          </p>
        </div>

        <span className="rm-count">
          {requests.length} requests
        </span>
      </div>

      {error && (
        <div className="rm-error" role="alert">
          {error}
        </div>
      )}

      {requests.length === 0 ? (
        <div className="rm-empty">
          <span>📬</span>
          <h3>No requests yet</h3>
          <p>
            {incoming
              ? "Requests for your resources will appear here."
              : "Explore the marketplace to request resources."}
          </p>
        </div>
      ) : (
        <div className="rm-request-list">

          {requests.map((request) => (
            <article
              className="rm-request-card"
              key={request.request_id}
            >

              <div className="rm-request-top">

                <div>
                  <small>RESOURCE REQUEST</small>
                  <h3>{request.resource_name}</h3>
                </div>

                <span
                  className={`rm-status rm-status-${request.status}`}
                >
                  {request.status}
                </span>

              </div>

              <div className="rm-request-info">

                <div>
                  <small>
                    {incoming ? "Requested by" : "Seller"}
                  </small>

                  <strong>
                    {incoming
                      ? request.buyer_name || "Grower"
                      : request.owner_name || "Resource owner"}
                  </strong>
                </div>

                <div>
                  <small>Quantity</small>
                  <strong>
                    {request.quantity} {request.unit}
                  </strong>
                </div>

                <div>
                  <small>Price per unit</small>
                  <strong>
                    ₹{request.price_per_unit}
                  </strong>
                </div>

                <div>
                  <small>Total amount</small>
                  <strong>
                    ₹{request.total_price.toLocaleString("en-IN")}
                  </strong>
                </div>

              </div>

              {incoming && request.status === "pending" && (
                <div className="rm-request-actions">

                  <button
                    className="rm-reject"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      handleUpdate(
                        request.request_id,
                        "rejected"
                      )
                    }
                  >
                    Reject
                  </button>

                  <button
                    className="rm-primary"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      handleUpdate(
                        request.request_id,
                        "accepted"
                      )
                    }
                  >
                    {busy === request.request_id
                      ? "Updating..."
                      : "Accept Request"}
                  </button>

                </div>
              )}

              {incoming && request.status === "accepted" && (
                <div className="rm-request-actions">

                  <button
                    className="rm-primary"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      handleUpdate(
                        request.request_id,
                        "completed"
                      )
                    }
                  >
                    {busy === request.request_id
                      ? "Updating..."
                      : "Mark as Completed"}
                  </button>

                </div>
              )}

              {!incoming && (
                <p className="rm-request-note">
                  {request.status === "pending" &&
                    "Waiting for the resource owner's approval."}

                  {request.status === "accepted" &&
                    "Your request is accepted. Coordinate with the seller."}

                  {request.status === "rejected" &&
                    "The resource owner declined this request."}

                  {request.status === "completed" &&
                    "Resource exchange completed successfully."}
                </p>
              )}

            </article>
          ))}

        </div>
      )}

    </section>
  );
}
