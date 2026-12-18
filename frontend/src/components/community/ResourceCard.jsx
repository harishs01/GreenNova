const categoryIcons = {
  seeds: "🌱",
  containers: "🪴",
  soil: "🌿",
  fertilizers: "🍂",
  accessories: "🧤",
};

export default function ResourceCard({
  resource,
  currentUserId,
  onRequest,
  personal = false,
}) {
  const isOwner = resource.owner_id === currentUserId;

  const quantity =
    resource.available_quantity ?? resource.quantity;

  const available = quantity > 0;

  return (
    <article className="rm-card">

      <div className={`rm-card-cover rm-${resource.category}`}>
        <span className="rm-card-icon">
          {categoryIcons[resource.category] || "🌿"}
        </span>

        <span className="rm-category">
          {resource.category}
        </span>
      </div>

      <div className="rm-card-body">

        <div className="rm-card-heading">
          <h3>{resource.name}</h3>

          {isOwner && (
            <span className="rm-own-badge">
              Your listing
            </span>
          )}
        </div>

        <p className="rm-description">
          {resource.description || "No description provided."}
        </p>

        <div className="rm-price">
          ₹{resource.price_per_unit.toLocaleString("en-IN")}
          <small> / {resource.unit}</small>
        </div>

        <div className="rm-stock">
          <span
            className={`rm-stock-dot ${
              available ? "" : "rm-out-of-stock"
            }`}
          />

          {available
            ? `${quantity} ${resource.unit} available`
            : "Out of stock"}
        </div>

        <div className="rm-seller">
          <span className="rm-avatar">
            {(resource.owner_name || "G")[0].toUpperCase()}
          </span>

          <div>
            <small>Listed by</small>
            <strong>
              {resource.owner_name || "Community grower"}
            </strong>
          </div>
        </div>

        {personal ? (
          <div className="rm-personal-stats">

            <div>
              <small>Quantity sold</small>
              <strong>
                {resource.quantity_sold ?? 0}
              </strong>
            </div>

            <div>
              <small>Revenue earned</small>
              <strong>
                ₹{(resource.revenue_earned ?? 0)
                  .toLocaleString("en-IN")}
              </strong>
            </div>

          </div>
        ) : (
          <button
            className="rm-primary"
            disabled={isOwner || !available}
            onClick={() => onRequest(resource)}
          >
            {isOwner
              ? "Your resource"
              : available
                ? "Request Resource ↗"
                : "Unavailable"}
          </button>
        )}

      </div>

    </article>
  );
}