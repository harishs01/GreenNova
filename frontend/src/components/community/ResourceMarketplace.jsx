import { useState, useEffect, useCallback } from "react";
import { getAuth } from "firebase/auth";

import ResourceCard from "./ResourceCard";
import ResourceRequests from "./ResourceRequests";
import CreateResourceModal from "./CreateResourceModal";
import RequestResourceModal from "./RequestResourceModal";

import {
  getResources,
  getMyResources,
  getResourceRequests,
  getResourceError,
} from "../../services/resourceService";

import "../../styles/community/resources.css";

const categories = [
  "all",
  "seeds",
  "containers",
  "soil",
  "fertilizers",
  "accessories",
];

const money = (value) =>
  `₹${Number(value ?? 0).toLocaleString("en-IN")}`;

export default function ResourceMarketplace({
  communityId,
}) {
  const [tab, setTab] = useState("explore");

  const [resources, setResources] = useState([]);
  const [personal, setPersonal] = useState(null);

  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [unit, setUnit] = useState("all");
  const [sort, setSort] = useState("recommended");

  const [showCreate, setShowCreate] = useState(false);
  const [selectedResource, setSelectedResource] =
    useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const currentUserId = getAuth().currentUser?.uid;

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [marketData, myData, requestData] =
        await Promise.all([
          getResources(communityId),
          getMyResources(communityId),
          getResourceRequests(communityId),
        ]);

      setResources(marketData.resources || []);
      setPersonal(myData);

      setIncoming(
        requestData.incoming_requests || []
      );

      setOutgoing(
        requestData.outgoing_requests || []
      );
    } catch (err) {
      setError(getResourceError(err));
    } finally {
      setLoading(false);
    }
  }, [communityId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSuccess = async (successMessage) => {
    setShowCreate(false);
    setSelectedResource(null);
    setMessage(successMessage);

    await fetchData();
  };

  const filteredResources = resources
    .filter((resource) => {
      const query = search.trim().toLowerCase();

      const matchesSearch =
        resource.name.toLowerCase().includes(query) ||
        (resource.description || "")
          .toLowerCase()
          .includes(query);

      const matchesCategory =
        category === "all" ||
        resource.category === category;

      const matchesUnit =
        unit === "all" || resource.unit === unit;

      return (
        matchesSearch &&
        matchesCategory &&
        matchesUnit
      );
    })
    .sort((a, b) => {
      if (sort === "low") {
        return a.price_per_unit - b.price_per_unit;
      }

      if (sort === "high") {
        return b.price_per_unit - a.price_per_unit;
      }

      return (
        a.name.localeCompare(b.name) ||
        a.unit.localeCompare(b.unit) ||
        a.price_per_unit - b.price_per_unit
      );
    });

  const summary = personal?.summary || {};

  const myResources = personal?.my_resources || [];

  const salesHistory = personal?.sales_history || [];

  const pendingCount = incoming.filter(
    (request) => request.status === "pending"
  ).length;

  const stats = [
    {
      icon: "📦",
      label: "Resources posted",
      value: summary.total_resources_posted ?? 0,
    },
    {
      icon: "🌱",
      label: "Available listings",
      value: summary.available_listings ?? 0,
    },
    {
      icon: "🤝",
      label: "Completed sales",
      value: summary.completed_sales ?? 0,
    },
    {
      icon: "💰",
      label: "Total revenue",
      value: money(summary.total_revenue),
    },
    {
      icon: "✓",
      label: "Accepted order value",
      value: money(summary.accepted_order_value),
    },
    {
      icon: "◷",
      label: "Pending order value",
      value: money(summary.pending_order_value),
    },
  ];

  const tabs = [
    { id: "explore", label: "Explore" },
    { id: "personal", label: "My Resources" },
    { id: "incoming", label: "Incoming" },
    { id: "outgoing", label: "Outgoing" },
  ];

  return (
    <div className="rm-page">

      <section className="rm-hero">

        <div>
          <span className="rm-eyebrow">
            THE COMMUNITY MARKETPLACE
          </span>

          <h1>Share more. Grow more.</h1>

          <p>
            Affordable farming essentials,
            shared by the growers around you.
          </p>

          <button
            className="rm-hero-button"
            onClick={() => setShowCreate(true)}
          >
            + Post Resource
          </button>
        </div>

        <div className="rm-hero-art" aria-hidden="true">
          🌿
        </div>

      </section>

      <nav className="rm-tabs">

        {tabs.map((item) => (
          <button
            key={item.id}
            className={tab === item.id ? "active" : ""}
            onClick={() => {
              setTab(item.id);
              setMessage("");
            }}
          >
            {item.label}

            {item.id === "incoming" &&
              pendingCount > 0 && (
                <span className="rm-tab-count">
                  {pendingCount}
                </span>
              )}
          </button>
        ))}

        <button
          className="rm-refresh"
          onClick={fetchData}
          disabled={loading}
        >
          ↻ Refresh
        </button>

      </nav>

      {message && (
        <div className="rm-success" role="status">
          <span>✓ {message}</span>

          <button
            onClick={() => setMessage("")}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="rm-error" role="alert">
          <p>{error}</p>

          <button onClick={fetchData}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="rm-empty">
          <div className="rm-spinner" />
          <h3>Loading resources...</h3>
          <p>Getting the latest community listings.</p>
        </div>
      ) : !error && (
        <>

          {tab === "explore" && (
            <>

              <div className="rm-section-heading">
                <div>
                  <h2>Explore resources</h2>
                  <p>
                    Find affordable essentials for your garden.
                  </p>
                </div>

                <span className="rm-count">
                  {filteredResources.length} listings
                </span>
              </div>

              <div className="rm-toolbar">

                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search farming resources..."
                  aria-label="Search resources"
                />

                <select
                  value={unit}
                  onChange={(e) => {
                    setUnit(e.target.value);
                    setSort("recommended");
                  }}
                  aria-label="Filter by unit"
                >
                  <option value="all">All units</option>
                  <option value="piece">Piece</option>
                  <option value="packet">Packet</option>
                  <option value="kg">Kilogram</option>
                  <option value="litre">Litre</option>
                </select>

                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="Sort resources"
                >
                  <option value="recommended">
                    Name & comparable price
                  </option>

                  <option
                    value="low"
                    disabled={unit === "all"}
                  >
                    Price: Low to High
                  </option>

                  <option
                    value="high"
                    disabled={unit === "all"}
                  >
                    Price: High to Low
                  </option>
                </select>

              </div>

              <div className="rm-filters">

                {categories.map((item) => (
                  <button
                    key={item}
                    className={
                      category === item ? "active" : ""
                    }
                    onClick={() => setCategory(item)}
                  >
                    {item === "all" ? "All resources" : item}
                  </button>
                ))}

              </div>

              {filteredResources.length === 0 ? (
                <div className="rm-empty">
                  <span>🪴</span>
                  <h3>No resources found</h3>
                  <p>
                    Try another filter or post your first resource.
                  </p>

                  <button
                    className="rm-primary"
                    onClick={() => setShowCreate(true)}
                  >
                    + Post Resource
                  </button>
                </div>
              ) : (
                <div className="rm-grid">

                  {filteredResources.map((resource) => (
                    <ResourceCard
                      key={resource.resource_id}
                      resource={resource}
                      currentUserId={currentUserId}
                      onRequest={setSelectedResource}
                    />
                  ))}

                </div>
              )}

            </>
          )}

          {tab === "personal" && (
            <>

              <div className="rm-section-heading">
                <div>
                  <h2>My resources</h2>
                  <p>
                    Track your listings, sales and earnings.
                  </p>
                </div>
              </div>

              <div className="rm-stats-grid">

                {stats.map((stat) => (
                  <div
                    className="rm-stat-card"
                    key={stat.label}
                  >
                    <span>{stat.icon}</span>
                    <small>{stat.label}</small>
                    <strong>{stat.value}</strong>
                  </div>
                ))}

              </div>

              <h2 className="rm-subheading">
                Your listings
              </h2>

              {myResources.length === 0 ? (
                <div className="rm-empty">
                  <span>🌱</span>
                  <h3>You haven't posted any resources</h3>

                  <button
                    className="rm-primary"
                    onClick={() => setShowCreate(true)}
                  >
                    Create your first listing
                  </button>
                </div>
              ) : (
                <div className="rm-grid">

                  {myResources.map((resource) => (
                    <ResourceCard
                      key={resource.resource_id}
                      resource={resource}
                      currentUserId={currentUserId}
                      personal
                    />
                  ))}

                </div>
              )}

              <h2 className="rm-subheading">
                Sales history
              </h2>

              {salesHistory.length === 0 ? (
                <div className="rm-empty">
                  <span>📋</span>
                  <h3>No completed sales yet</h3>
                  <p>
                    Completed exchanges will appear here.
                  </p>
                </div>
              ) : (
                <div className="rm-table-wrap">

                  <table className="rm-table">
                    <thead>
                      <tr>
                        <th>Resource</th>
                        <th>Buyer</th>
                        <th>Quantity</th>
                        <th>Revenue</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {salesHistory.map((sale) => (
                        <tr key={sale.request_id}>
                          <td>{sale.resource_name}</td>
                          <td>{sale.buyer_name}</td>
                          <td>
                            {sale.quantity} {sale.unit}
                          </td>
                          <td>{money(sale.total_price)}</td>
                          <td>
                            <span className="rm-status rm-status-completed">
                              Completed
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>

                  </table>

                </div>
              )}

            </>
          )}

          {tab === "incoming" && (
            <ResourceRequests
              communityId={communityId}
              requests={incoming}
              type="incoming"
              onUpdated={handleSuccess}
            />
          )}

          {tab === "outgoing" && (
            <ResourceRequests
              communityId={communityId}
              requests={outgoing.map((request) => ({
                ...request,
                owner_name:
                  resources.find(
                    (resource) =>
                      resource.resource_id === request.resource_id
                  )?.owner_name || "Resource owner",
              }))}
              type="outgoing"
              onUpdated={handleSuccess}
            />
          )}

        </>
      )}

      {showCreate && (
        <CreateResourceModal
          communityId={communityId}
          onClose={() => setShowCreate(false)}
          onSuccess={handleSuccess}
        />
      )}

      {selectedResource && (
        <RequestResourceModal
          communityId={communityId}
          resource={selectedResource}
          onClose={() => setSelectedResource(null)}
          onSuccess={handleSuccess}
        />
      )}

    </div>
  );
}