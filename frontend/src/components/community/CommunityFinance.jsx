import { useState, useEffect, useCallback } from "react";
import { getCommunityFinance } from "../../services/communityFinanceService";
import "../../styles/community/community-finance.css";

// ==========================================
// FORMAT UTILITIES
// ==========================================

const formatMoney = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatKg = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 3,
  });

const formatStatus = (value) =>
  String(value || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatDate = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
};

const percentage = (value, total) =>
  Number(total) > 0
    ? Math.min(
        100,
        Math.max(0, (Number(value) / Number(total)) * 100)
      )
    : 0;

// ==========================================
// REUSABLE STAT CARD
// ==========================================

function FinanceStat({
  icon,
  label,
  value,
  description,
}) {
  return (
    <article className="cf-stat">
      <span className="cf-stat-icon">{icon}</span>

      <small>{label}</small>

      <strong>{value}</strong>

      {description && <p>{description}</p>}
    </article>
  );
}

// ==========================================
// REUSABLE PROGRESS BAR
// ==========================================

function FinanceProgress({
  label,
  value,
  total,
  formatter,
}) {
  const progress = percentage(value, total);

  return (
    <article className="cf-progress-card">
      <div className="cf-progress-heading">
        <h3>{label}</h3>

        <strong>{progress.toFixed(1)}%</strong>
      </div>

      <div
        className="cf-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Number(progress.toFixed(1))}
      >
        <div
          className="cf-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>

      <p>
        {formatter(value)} / {formatter(total)}
      </p>
    </article>
  );
}

// ==========================================
// EMPTY STATE
// ==========================================

function EmptyState({ icon, title, description }) {
  return (
    <div className="cf-empty">
      <span>{icon}</span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

// ==========================================
// SECTION HEADING
// ==========================================

function SectionHeading({
  eyebrow,
  title,
  description,
}) {
  return (
    <div className="cf-section-heading">
      <span className="cf-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}

// ==========================================
// MAIN COMMUNITY FINANCE COMPONENT
// ==========================================

export default function CommunityFinance({
  communityId,
  communityName,
}) {
  const [finance, setFinance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] =
    useState("overview");

  const [search, setSearch] = useState("");

  const [projectFilter, setProjectFilter] =
    useState("all");

  const [settlementFilter, setSettlementFilter] =
    useState("all");

  const [refreshKey, setRefreshKey] = useState(0);

  // ==========================================
  // REFRESH DASHBOARD
  // ==========================================

  const refreshFinance = useCallback(() => {
    setRefreshKey((previous) => previous + 1);
  }, []);

  // ==========================================
  // FETCH FINANCE DATA
  // ==========================================

  useEffect(() => {
    let cancelled = false;

    const fetchFinance = async () => {
      setLoading(true);
      setError("");
      setFinance(null);

      try {
        const data = await getCommunityFinance(
          communityId
        );

        if (!cancelled) {
          setFinance(data);
        }
      } catch (err) {
        if (cancelled) return;

        const detail = err.response?.data?.detail;

        setError(
          typeof detail === "string"
            ? detail
            : Array.isArray(detail)
              ? detail.map((item) => item.msg).join(", ")
              : err.message ||
                "Unable to load community finance."
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchFinance();

    return () => {
      cancelled = true;
    };
  }, [communityId, refreshKey]);

  // ==========================================
  // RESET FILTERS WHEN COMMUNITY CHANGES
  // ==========================================

  useEffect(() => {
    setActiveTab("overview");
    setSearch("");
    setProjectFilter("all");
    setSettlementFilter("all");
  }, [communityId]);

  // ==========================================
  // LOADING STATE
  // ==========================================

  if (loading) {
    return (
      <div className="cf-page">
        <div className="cf-loading">
          <div className="cf-spinner" />

          <h2>Preparing your finance dashboard...</h2>

          <p>
            Collecting project revenue and
            grower settlement records.
          </p>
        </div>
      </div>
    );
  }

  // ==========================================
  // ERROR STATE
  // ==========================================

  if (error || !finance) {
    return (
      <div className="cf-page">
        <div className="cf-error">
          <span>₹</span>

          <h2>Unable to load finance</h2>

          <p>
            {error || "Finance data is unavailable."}
          </p>

          <button
            className="cf-primary"
            onClick={refreshFinance}
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // FINANCE DATA
  // ==========================================

  const projects = finance.projects || [];
  const sales = finance.sales_history || [];
  const settlements = finance.settlements || [];
  const personal = finance.my_finance || {};

  const totalRevenue = Number(
    finance.total_revenue || 0
  );

  const totalPaid = Number(
    finance.total_paid || 0
  );

  const totalUnpaid = Number(
    finance.total_unpaid_revenue || 0
  );

  const totalDelivered = Number(
    finance.total_delivered_kg || 0
  );

  const totalSold = Number(
    finance.total_sold_kg || 0
  );

  const totalUnsold = Number(
    finance.total_unsold_kg || 0
  );

  const failedProjects =
    finance.failed_projects || [];

  const allFinanceRequestsFailed =
    finance.accessible_projects > 0 &&
    finance.loaded_projects === 0 &&
    failedProjects.length > 0;

  // ==========================================
  // SEARCH AND FILTERS
  // ==========================================

  const query = search.trim().toLowerCase();

  const filteredProjects = projects.filter(
    (project) => {
      const matchesSearch = String(
        project.project_name || ""
      )
        .toLowerCase()
        .includes(query);

      const matchesStatus =
        projectFilter === "all" ||
        project.status === projectFilter;

      return matchesSearch && matchesStatus;
    }
  );

  const filteredSales = sales.filter((sale) => {
    return [
      sale.project_name,
      sale.crop_name,
      sale.buyer_name,
      sale.transaction_id,
    ]
      .map((value) => String(value || ""))
      .join(" ")
      .toLowerCase()
      .includes(query);
  });

  const filteredSettlements = settlements.filter(
    (settlement) => {
      const matchesSearch = [
        settlement.name,
        settlement.project_name,
      ]
        .map((value) => String(value || ""))
        .join(" ")
        .toLowerCase()
        .includes(query);

      const matchesStatus =
        settlementFilter === "all" ||
        settlement.settlement_status ===
          settlementFilter;

      return matchesSearch && matchesStatus;
    }
  );

  const revenueProjects = [...projects]
    .filter(
      (project) =>
        Number(project.total_revenue || 0) > 0
    )
    .sort(
      (first, second) =>
        Number(second.total_revenue || 0) -
        Number(first.total_revenue || 0)
    );

  const tabs = [
    {
      id: "overview",
      label: "Overview",
    },
    {
      id: "projects",
      label: "Project Revenue",
    },
    {
      id: "earnings",
      label: "My Earnings",
    },
    {
      id: "sales",
      label: "Sales History",
    },
    {
      id: "settlements",
      label: "Settlements",
    },
  ];

  const changeTab = (tabId) => {
    setActiveTab(tabId);
    setSearch("");
  };

  // ==========================================
  // MAIN DASHBOARD
  // ==========================================

  return (
    <div className="cf-page">

      {/* FINANCE HERO */}

      <section className="cf-hero">

        <div className="cf-hero-content">

          <span className="cf-eyebrow">
            THE GREENHOUSE ECONOMY
          </span>

          <h1>Growing prosperity, together.</h1>

          <p>
            Explore collective farming revenue,
            individual earnings and grower settlements
            across {communityName || "your community"}.
          </p>

          <div className="cf-hero-tags">

            <span>
              🌱 {finance.loaded_projects} loaded projects
            </span>

            <span>
              ✓ {finance.completed_projects} completed
            </span>

            <span>
              ₹ {finance.pending_settlements} pending payments
            </span>

          </div>

        </div>

        <div className="cf-hero-revenue">

          <small>
            {finance.is_partial
              ? "Revenue from loaded projects"
              : "Accessible project revenue"}
          </small>

          <strong>
            {allFinanceRequestsFailed
              ? "Unavailable"
              : formatMoney(totalRevenue)}
          </strong>

          <p>Collective farming sales</p>

        </div>

      </section>

      {/* DASHBOARD SCOPE */}

      <div className="cf-scope">

        <div>
          <strong>Finance coverage</strong>

          <p>
            Showing {finance.loaded_projects} of{" "}
            {finance.total_projects} community projects.
            Only projects you participate in are accessible.
          </p>
        </div>

        <button
          className="cf-secondary"
          onClick={refreshFinance}
        >
          ↻ Refresh
        </button>

      </div>

      {/* PARTIAL DATA WARNING */}

      {finance.is_partial && (

        <div className="cf-warning" role="alert">

          <strong>
            Some project finance records could not be loaded.
          </strong>

          <p>
            {allFinanceRequestsFailed
              ? "Financial totals are unavailable."
              : "Displayed totals include successfully loaded projects only."}
          </p>

          <ul>
            {failedProjects.map((project) => (
              <li key={project.project_id}>
                {project.project_name}: {project.error}
              </li>
            ))}
          </ul>

          <button
            className="cf-secondary"
            onClick={refreshFinance}
          >
            Retry
          </button>

        </div>

      )}

      {/* RESTRICTED PROJECT INFORMATION */}

      {finance.restricted_projects > 0 && (

        <div className="cf-info">

          <strong>Project access permissions</strong>

          <p>
            {finance.restricted_projects} project(s)
            are excluded because you are not a participant.
            Community administrator access does not override
            project finance permissions.
          </p>

        </div>

      )}

      {/* EMPTY PROJECT STATE */}

      {finance.accessible_projects === 0 ? (

        <EmptyState
          icon="🌱"
          title="No accessible farming projects"
          description="Your finance records will appear here when you participate in a community farming project."
        />

      ) : allFinanceRequestsFailed ? (

        <EmptyState
          icon="₹"
          title="Finance records unavailable"
          description="Refresh the dashboard to retry loading your project finance records."
        />

      ) : (

        <>

          {/* SUMMARY STATISTICS */}

          <div className="cf-stats-grid">

            <FinanceStat
              icon="₹"
              label="Project revenue"
              value={formatMoney(totalRevenue)}
              description="Recorded collective sales"
            />

            <FinanceStat
              icon="✓"
              label="Total paid"
              value={formatMoney(totalPaid)}
              description="Confirmed grower payments"
            />

            <FinanceStat
              icon="◷"
              label="Unpaid revenue"
              value={formatMoney(totalUnpaid)}
              description="Includes unfinalized revenue"
            />

            <FinanceStat
              icon="🌿"
              label="Completed projects"
              value={finance.completed_projects}
              description="Completed accessible projects"
            />

          </div>

          {/* FINANCE NAVIGATION */}

          <nav
            className="cf-tabs"
            aria-label="Community finance navigation"
          >

            {tabs.map((tab) => (

              <button
                key={tab.id}
                className={
                  activeTab === tab.id
                    ? "active"
                    : ""
                }
                aria-pressed={activeTab === tab.id}
                onClick={() => changeTab(tab.id)}
              >
                {tab.label}
              </button>

            ))}

          </nav>

          {/* ======================================
              OVERVIEW TAB
          ====================================== */}

          {activeTab === "overview" && (

            <>

              <section className="cf-section">

                <SectionHeading
                  eyebrow="COLLECTIVE PERFORMANCE"
                  title="Community sales performance"
                  description="Track delivered produce, collective sales and revenue distribution."
                />

                <div className="cf-stats-grid cf-three-columns">

                  <FinanceStat
                    icon="📦"
                    label="Delivered produce"
                    value={`${formatKg(totalDelivered)} kg`}
                  />

                  <FinanceStat
                    icon="🧺"
                    label="Sold produce"
                    value={`${formatKg(totalSold)} kg`}
                  />

                  <FinanceStat
                    icon="🌱"
                    label="Unsold stock"
                    value={`${formatKg(totalUnsold)} kg`}
                  />

                </div>

                <div className="cf-progress-grid">

                  <FinanceProgress
                    label="Collective sales progress"
                    value={totalSold}
                    total={totalDelivered}
                    formatter={(value) =>
                      `${formatKg(value)} kg`
                    }
                  />

                  <FinanceProgress
                    label="Revenue payment progress"
                    value={totalPaid}
                    total={totalRevenue}
                    formatter={formatMoney}
                  />

                </div>

              </section>

              {/* PROJECT REVENUE BREAKDOWN */}

              <section className="cf-section">

                <SectionHeading
                  eyebrow="PROJECT PERFORMANCE"
                  title="Revenue by farming project"
                  description="Contribution of each loaded project to collective farming revenue."
                />

                {revenueProjects.length === 0 ? (

                  <EmptyState
                    icon="₹"
                    title="No recorded sales"
                    description="Project revenue will appear after collective produce is sold."
                  />

                ) : (

                  <div className="cf-revenue-chart">

                    {revenueProjects.map((project) => {

                      const share = percentage(
                        project.total_revenue,
                        totalRevenue
                      );

                      return (

                        <div
                          className="cf-chart-row"
                          key={project.project_id}
                        >

                          <div className="cf-chart-heading">

                            <strong>
                              {project.project_name}
                            </strong>

                            <span>
                              {formatMoney(
                                project.total_revenue
                              )}
                            </span>

                          </div>

                          <div className="cf-progress-track">

                            <div
                              className="cf-progress-fill"
                              style={{
                                width: `${share}%`,
                              }}
                            />

                          </div>

                          <small>
                            {share.toFixed(1)}% of loaded
                            project revenue
                          </small>

                        </div>

                      );
                    })}

                  </div>

                )}

              </section>

              {/* PERSONAL EARNINGS PREVIEW */}

              <section className="cf-personal-banner">

                <div>

                  <span className="cf-eyebrow">
                    YOUR FARMING REWARDS
                  </span>

                  <h2>My Community Earnings</h2>

                  <p>
                    Combined revenue share from
                    your accessible farming projects.
                  </p>

                  <button
                    className="cf-primary"
                    onClick={() => changeTab("earnings")}
                  >
                    View My Earnings →
                  </button>

                </div>

                <div className="cf-personal-amount">

                  <small>My total revenue share</small>

                  <strong>
                    {formatMoney(personal.total_revenue)}
                  </strong>

                  <span>
                    Received:{" "}
                    {formatMoney(personal.received_revenue)}
                  </span>

                </div>

              </section>

            </>

          )}

          {/* ======================================
              PROJECT REVENUE TAB
          ====================================== */}

          {activeTab === "projects" && (

            <section className="cf-section">

              <SectionHeading
                eyebrow="COLLECTIVE PROJECTS"
                title="Project revenue"
                description="Explore sales and payment performance for individual farming projects."
              />

              <div className="cf-toolbar">

                <input
                  type="search"
                  placeholder="Search farming projects..."
                  aria-label="Search farming projects"
                  value={search}
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                />

                <select
                  value={projectFilter}
                  aria-label="Filter project status"
                  onChange={(event) =>
                    setProjectFilter(event.target.value)
                  }
                >
                  <option value="all">
                    All statuses
                  </option>

                  <option value="planning">
                    Planning
                  </option>

                  <option value="cultivating">
                    Cultivating
                  </option>

                  <option value="fulfilled">
                    Fulfilled
                  </option>

                  <option value="completed">
                    Completed
                  </option>
                </select>

              </div>

              {filteredProjects.length === 0 ? (

                <EmptyState
                  icon="🌱"
                  title="No matching projects"
                  description="Try changing your search or status filter."
                />

              ) : (

                <div className="cf-project-grid">

                  {filteredProjects.map((project) => (

                    <article
                      className="cf-project-card"
                      key={project.project_id}
                    >

                      <div className="cf-project-header">

                        <span className="cf-project-icon">
                          🌱
                        </span>

                        <span
                          className={`cf-status ${project.status}`}
                        >
                          {formatStatus(project.status)}
                        </span>

                      </div>

                      <h3>{project.project_name}</h3>

                      <div className="cf-project-revenue">

                        <small>Total project revenue</small>

                        <strong>
                          {formatMoney(
                            project.total_revenue
                          )}
                        </strong>

                      </div>

                      <div className="cf-metrics">

                        <div>
                          <small>Delivered</small>
                          <strong>
                            {formatKg(
                              project.total_delivered_kg
                            )} kg
                          </strong>
                        </div>

                        <div>
                          <small>Sold</small>
                          <strong>
                            {formatKg(
                              project.total_sold_kg
                            )} kg
                          </strong>
                        </div>

                        <div>
                          <small>Unsold</small>
                          <strong>
                            {formatKg(
                              project.total_unsold_kg
                            )} kg
                          </strong>
                        </div>

                        <div>
                          <small>Total paid</small>
                          <strong>
                            {formatMoney(
                              project.total_paid
                            )}
                          </strong>
                        </div>

                      </div>

                      <FinanceProgress
                        label="Revenue payment"
                        value={project.total_paid}
                        total={project.total_revenue}
                        formatter={formatMoney}
                      />

                      <div className="cf-project-footer">

                        <span>
                          {project.finance_finalized
                            ? "✓ Revenue finalized"
                            : "Revenue not finalized"}
                        </span>

                        <span>
                          {project.is_creator
                            ? "Project Creator"
                            : "Participant"}
                        </span>

                      </div>

                    </article>

                  ))}

                </div>

              )}

            </section>

          )}

          {/* ======================================
              MY EARNINGS TAB
          ====================================== */}

          {activeTab === "earnings" && (

            <>

              <section className="cf-personal-banner">

                <div>

                  <span className="cf-eyebrow">
                    YOUR GARDEN, YOUR REWARDS
                  </span>

                  <h2>My Farming Earnings</h2>

                  <p>
                    Your revenue share is calculated
                    from confirmed produce contributions
                    by the backend.
                  </p>

                </div>

                <div className="cf-personal-amount">

                  <small>Total revenue share</small>

                  <strong>
                    {formatMoney(personal.total_revenue)}
                  </strong>

                </div>

              </section>

              <div className="cf-stats-grid cf-three-columns">

                <FinanceStat
                  icon="₹"
                  label="Finalized earnings"
                  value={formatMoney(
                    personal.finalized_revenue
                  )}
                />

                <FinanceStat
                  icon="✓"
                  label="Received payments"
                  value={formatMoney(
                    personal.received_revenue
                  )}
                />

                <FinanceStat
                  icon="◷"
                  label="Pending settlements"
                  value={formatMoney(
                    personal.pending_revenue
                  )}
                />

              </div>

              <section className="cf-section">

                <SectionHeading
                  eyebrow="PERSONAL CONTRIBUTIONS"
                  title="My earnings by project"
                  description="Review your delivered produce, revenue share and settlement status."
                />

                {projects.filter(
                  (project) => project.my_finance
                ).length === 0 ? (

                  <EmptyState
                    icon="🌿"
                    title="No personal earnings records"
                    description="Your individual finance records will appear here when available."
                  />

                ) : (

                  <div className="cf-project-grid">

                    {projects
                      .filter(
                        (project) => project.my_finance
                      )
                      .map((project) => {

                        const member = project.my_finance;

                        return (

                          <article
                            className="cf-project-card"
                            key={project.project_id}
                          >

                            <div className="cf-project-header">

                              <span className="cf-project-icon">
                                🌿
                              </span>

                              <span
                                className={`cf-status ${member.settlement_status}`}
                              >
                                {formatStatus(
                                  member.settlement_status
                                )}
                              </span>

                            </div>

                            <h3>{project.project_name}</h3>

                            <div className="cf-project-revenue">

                              <small>My revenue share</small>

                              <strong>
                                {formatMoney(
                                  member.total_revenue
                                )}
                              </strong>

                            </div>

                            <div className="cf-metrics">

                              <div>
                                <small>My delivery</small>
                                <strong>
                                  {formatKg(
                                    member.total_delivered_kg
                                  )} kg
                                </strong>
                              </div>

                              <div>
                                <small>Finalized revenue</small>
                                <strong>
                                  {formatMoney(
                                    member.finalized_revenue
                                  )}
                                </strong>
                              </div>

                              <div>
                                <small>Received</small>
                                <strong>
                                  {formatMoney(
                                    member.received_revenue
                                  )}
                                </strong>
                              </div>

                              <div>
                                <small>Pending settlement</small>
                                <strong>
                                  {formatMoney(
                                    Math.max(
                                      0,
                                      Number(
                                        member.finalized_revenue || 0
                                      ) -
                                      Number(
                                        member.received_revenue || 0
                                      )
                                    )
                                  )}
                                </strong>
                              </div>

                            </div>

                            <div className="cf-crop-breakdown">

                              <h4>Crop-wise earnings</h4>

                              {(member.crops || []).map(
                                (crop) => (

                                  <div
                                    className="cf-breakdown-row"
                                    key={crop.crop_name}
                                  >

                                    <div>
                                      <strong>
                                        {crop.crop_name}
                                      </strong>

                                      <small>
                                        {formatKg(
                                          crop.delivered_kg
                                        )} kg delivered
                                      </small>
                                    </div>

                                    <strong>
                                      {formatMoney(
                                        crop.revenue
                                      )}
                                    </strong>

                                  </div>

                                )
                              )}

                            </div>

                          </article>

                        );
                      })}

                  </div>

                )}

              </section>

            </>

          )}

          {/* ======================================
              SALES HISTORY TAB
          ====================================== */}

          {activeTab === "sales" && (

            <section className="cf-section">

              <SectionHeading
                eyebrow="FROM HARVEST TO MARKET"
                title="Community sales history"
                description="Recorded sales transactions from your accessible farming projects."
              />

              <div className="cf-toolbar">

                <input
                  type="search"
                  value={search}
                  placeholder="Search project, crop or buyer..."
                  aria-label="Search sales history"
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                />

                <span className="cf-result-count">
                  {filteredSales.length} transactions
                </span>

              </div>

              {filteredSales.length === 0 ? (

                <EmptyState
                  icon="🧺"
                  title="No sales found"
                  description="Recorded sales will appear here. Try clearing your search."
                />

              ) : (

                <div className="cf-table-wrapper">

                  <table className="cf-table">

                    <thead>
                      <tr>
                        <th>Project</th>
                        <th>Crop</th>
                        <th>Quantity</th>
                        <th>Price / kg</th>
                        <th>Revenue</th>
                        <th>Buyer</th>
                        <th>Date</th>
                      </tr>
                    </thead>

                    <tbody>

                      {filteredSales.map((sale) => (

                        <tr key={sale.record_key}>

                          <td>
                            <strong>
                              {sale.project_name}
                            </strong>
                          </td>

                          <td>{sale.crop_name}</td>

                          <td>
                            {formatKg(sale.quantity_kg)} kg
                          </td>

                          <td>
                            {formatMoney(sale.price_per_kg)}
                          </td>

                          <td>
                            <strong>
                              {formatMoney(sale.revenue)}
                            </strong>
                          </td>

                          <td>
                            {sale.buyer_name || "Not specified"}
                          </td>

                          <td>
                            {formatDate(sale.created_at)}
                          </td>

                        </tr>

                      ))}

                    </tbody>

                  </table>

                </div>

              )}

            </section>

          )}

          {/* ======================================
              SETTLEMENTS TAB
          ====================================== */}

          {activeTab === "settlements" && (

            <>

              <div className="cf-stats-grid cf-three-columns">

                <FinanceStat
                  icon="✓"
                  label="Paid settlements"
                  value={finance.paid_settlements}
                />

                <FinanceStat
                  icon="◷"
                  label="Pending settlements"
                  value={finance.pending_settlements}
                />

                <FinanceStat
                  icon="₹"
                  label="Finalized projects"
                  value={finance.finalized_projects}
                />

              </div>

              <section className="cf-section">

                <SectionHeading
                  eyebrow="TRANSPARENT REVENUE SHARING"
                  title="Grower settlement records"
                  description="Review finalized grower payments across your accessible farming projects."
                />

                <div className="cf-info">

                  <strong>Payment management</strong>

                  <p>
                    This dashboard is read-only.
                    Project creators can confirm payments
                    from the individual project's Finance tab.
                    GreenNova records external payments
                    and does not transfer money.
                  </p>

                </div>

                <div className="cf-toolbar">

                  <input
                    type="search"
                    placeholder="Search grower or project..."
                    aria-label="Search settlements"
                    value={search}
                    onChange={(event) =>
                      setSearch(event.target.value)
                    }
                  />

                  <select
                    value={settlementFilter}
                    aria-label="Filter settlement status"
                    onChange={(event) =>
                      setSettlementFilter(
                        event.target.value
                      )
                    }
                  >

                    <option value="all">
                      All settlements
                    </option>

                    <option value="pending">
                      Pending
                    </option>

                    <option value="paid">
                      Paid
                    </option>

                    <option value="not_required">
                      Not required
                    </option>

                  </select>

                </div>

                {filteredSettlements.length === 0 ? (

                  <EmptyState
                    icon="₹"
                    title="No settlement records found"
                    description="Settlements appear after project revenue is finalized."
                  />

                ) : (

                  <div className="cf-settlement-grid">

                    {filteredSettlements.map(
                      (settlement) => (

                        <article
                          className="cf-settlement-card"
                          key={settlement.record_key}
                        >

                          <div className="cf-member-header">

                            <div className="cf-avatar">
                              {(settlement.name || "G")
                                .charAt(0)
                                .toUpperCase()}
                            </div>

                            <div className="cf-member-info">

                              <h3>
                                {settlement.name ||
                                  "Community grower"}
                              </h3>

                              <small>
                                {settlement.project_name}
                              </small>

                            </div>

                            <span
                              className={`cf-status ${settlement.settlement_status}`}
                            >
                              {formatStatus(
                                settlement.settlement_status
                              )}
                            </span>

                          </div>

                          <div className="cf-project-revenue">

                            <small>
                              Finalized revenue share
                            </small>

                            <strong>
                              {formatMoney(
                                settlement.finalized_revenue
                              )}
                            </strong>

                          </div>

                          <div className="cf-metrics">

                            <div>
                              <small>Delivered</small>

                              <strong>
                                {formatKg(
                                  settlement.total_delivered_kg
                                )} kg
                              </strong>
                            </div>

                            <div>
                              <small>Received</small>

                              <strong>
                                {formatMoney(
                                  settlement.received_revenue
                                )}
                              </strong>
                            </div>

                            <div>
                              <small>Outstanding</small>

                              <strong>
                                {formatMoney(
                                  settlement.outstanding_revenue
                                )}
                              </strong>
                            </div>

                          </div>

                          {settlement.settlement_status ===
                            "paid" && (

                            <div className="cf-paid-message">
                              ✓ Payment confirmed
                            </div>

                          )}

                          {settlement.settlement_status ===
                            "pending" && (

                            <div className="cf-pending-message">
                              Awaiting payment confirmation
                            </div>

                          )}

                          {settlement.settlement_status ===
                            "not_required" && (

                            <div className="cf-info">
                              No payment required
                            </div>

                          )}

                        </article>

                      )
                    )}

                  </div>

                )}

              </section>

            </>

          )}

        </>

      )}

      {/* DASHBOARD FOOTER */}

      <footer className="cf-footer">

        <span>🌿 GreenNova Community Finance</span>

        <p>
          Financial information is based on
          accessible project records.
        </p>

      </footer>

    </div>
  );
}
