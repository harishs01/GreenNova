import { useState, useEffect } from "react";

import {
  ShoppingBasket,
  CheckCircle,
  CalendarDays,
  Sprout,
  Users,
  RefreshCw,
  AlertCircle,
  Package,
  Truck,
} from "lucide-react";

import { getCommunityHarvests } from "../../services/communityHarvestService";

import { Link } from "react-router-dom";

import "../../styles/grower/harvest-history.css";

// ==========================================
// HELPERS
// ==========================================

const formatKg = (value) => {
  const number = Number(value || 0);

  return Number.isFinite(number)
    ? number.toFixed(2)
    : "0.00";
};

const formatDate = (value) => {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleDateString("en-IN");
};

// ==========================================
// PERSONAL HARVEST CARD
// ==========================================

function PersonalHarvestCard({ plant }) {
  return (
    <article className="gn-harvest-card uh-card">

      <div className="uh-card-header">

        <div className="uh-card-icon">
          <Sprout size={25} />
        </div>

        <span className="uh-source uh-personal-source">
          Personal farming
        </span>

      </div>

      <span className="gn-tag">
        Harvested
      </span>

      <h3>{plant.crop_name}</h3>

      <p>
        {[
          plant.garden_name,
          plant.garden_type,
        ].filter(Boolean).join(" · ") || "My Garden"}
      </p>

      <p>
        Quantity: {plant.quantity} plants
      </p>

      <div className="gn-garden-detail">

        <CalendarDays size={17} />

        Planted: {plant.planted_at || "Not available"}

      </div>

      <div className="gn-garden-detail">

        <CalendarDays size={17} />

        Harvested: {formatDate(plant.harvested_at)}

      </div>

      <div className="gn-harvest-yield">

        <ShoppingBasket size={24} />

        <strong>
          {formatKg(plant.actual_yield_kg)} kg
        </strong>

        <span>Actual yield</span>

      </div>

      {!plant.community_id &&
        plant.owner_type !== "community" &&
        Number(plant.actual_yield_kg || 0) >= 0.001 && (
          <Link
            to="/seller/dashboard?tab=harvests"
            className="uh-seller-link"
          >
            <Package size={18} />
            Manage Harvest Allocation
          </Link>
        )}

    </article>
  );
}

// ==========================================
// COMMUNITY HARVEST CARD
// ==========================================

function CommunityHarvestCard({ record }) {
  return (
    <article className="gn-harvest-card uh-card uh-community-card">

      <div className="uh-card-header">

        <div className="uh-card-icon">
          <Users size={25} />
        </div>

        <span className="uh-source uh-community-source">
          Community farming
        </span>

      </div>

      <span className="gn-tag">
        {record.harvest_status}
      </span>

      <h3>{record.crop_name}</h3>

      <p className="uh-project-name">
        {record.project_name}
      </p>

      <div className="uh-community-name">

        <Users size={16} />

        {record.community_name}

      </div>

      <div className="uh-project-status">

        Project status:

        <strong>
          {String(
            record.project_status || "Unknown"
          ).replace(/_/g, " ")}
        </strong>

      </div>

      <div className="uh-metrics">

        <div className="uh-metric">

          <span>Committed</span>

          <strong>
            {formatKg(record.committed_kg)} kg
          </strong>

        </div>

        <div className="uh-metric">

          <span>Harvested</span>

          <strong>
            {formatKg(record.harvested_kg)} kg
          </strong>

        </div>

        <div className="uh-metric">

          <span>Delivered</span>

          <strong>
            {formatKg(record.delivered_kg)} kg
          </strong>

        </div>

        <div className="uh-metric">

          <span>Available to deliver</span>

          <strong>
            {formatKg(record.available_kg)} kg
          </strong>

        </div>

      </div>

      <div className="gn-garden-detail">

        <Truck size={17} />

        Sold: {formatKg(record.sold_kg)} kg

      </div>

      <div className="gn-harvest-yield">

        <ShoppingBasket size={24} />

        <strong>
          {formatKg(record.harvested_kg)} kg
        </strong>

        <span>Your community yield</span>

      </div>

    </article>
  );
}

// ==========================================
// MAIN HARVEST HISTORY
// ==========================================

export default function HarvestHistory({
  plants = [],
}) {

  const [communityData, setCommunityData] =
    useState(null);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [filter, setFilter] =
    useState("all");

  const [refreshKey, setRefreshKey] =
    useState(0);

  // ==========================================
  // FETCH COMMUNITY HARVESTS
  // ==========================================

  useEffect(() => {

    let cancelled = false;

    const fetchHarvests = async () => {

      setLoading(true);
      setError("");
      setCommunityData(null);

      try {

        const data = await getCommunityHarvests();

        if (!cancelled) {
          setCommunityData(data);
        }

      } catch (err) {

        console.error(
          "Community harvest error:",
          err
        );

        if (!cancelled) {

          setError(
            "Unable to load community harvests."
          );

        }

      } finally {

        if (!cancelled) {
          setLoading(false);
        }

      }

    };

    fetchHarvests();

    return () => {
      cancelled = true;
    };

  }, [refreshKey]);

  // ==========================================
  // HARVEST STATISTICS
  // ==========================================

  const personalPlants = Array.isArray(plants)
    ? plants.filter((plant) => !plant.community_id && plant.owner_type !== "community")
    : [];

  const communityRecords =
    communityData?.records || [];

  const personalYield = personalPlants.reduce(

    (sum, plant) =>
      sum + Number(plant.actual_yield_kg || 0),

    0

  );

  const communityYield = communityRecords.reduce(

    (sum, record) =>
      sum + Number(record.harvested_kg || 0),

    0

  );

  const totalPlants = personalPlants.reduce(

    (sum, plant) =>
      sum + Number(plant.quantity || 0),

    0

  );

  const totalYield =
    personalYield + communityYield;

  const totalRecords =
    personalPlants.length +
    communityRecords.length;

  const isPartial = Boolean(
    communityData?.is_partial
  );

  const communityUnavailable =
    Boolean(error) || !communityData;

  const formatCombinedValue = (value) => {

    if (loading) return "Loading...";

    if (communityUnavailable) {
      return "Unavailable";
    }

    return `${value}${isPartial ? "+" : ""}`;

  };

  // ==========================================
  // FILTER RECORDS
  // ==========================================

  const showPersonal =
    filter === "all" ||
    filter === "personal";

  const showCommunity =
    filter === "all" ||
    filter === "community";

  const visiblePersonal = showPersonal
    ? personalPlants
    : [];

  const visibleCommunity = showCommunity
    ? communityRecords
    : [];

  const visibleCount =
    visiblePersonal.length +
    visibleCommunity.length;

  const showEmpty =
    visibleCount === 0 &&
    (
      filter === "personal" ||
      (!loading && !error && !isPartial)
    );

  // ==========================================
  // UI
  // ==========================================

  return (

    <section className="gn-panel uh-page">

      {/* HEADER */}

      <div className="uh-header">

        <div>

          <p className="gn-eyebrow">
            CELEBRATE YOUR HARVEST
          </p>

          <h2>Harvest History</h2>

          <p className="gn-muted">

            Explore your personal and community
            growing journeys, all in one place.

          </p>

        </div>

        <button
          type="button"
          className="uh-refresh"
          disabled={loading}
          onClick={() =>
            setRefreshKey(previous => previous + 1)
          }
        >

          <RefreshCw
            size={17}
            className={
              loading ? "uh-spinning" : ""
            }
          />

          {loading ? "Refreshing..." : "Refresh"}

        </button>

      </div>

      {/* STATISTICS */}

      <div className="gn-stat-grid uh-stat-grid">

        <div className="gn-stat-card">

          <ShoppingBasket size={24} />

          <span>Recorded yield (may overlap)</span>

          <strong>

            {formatCombinedValue(
              `${formatKg(totalYield)} kg`
            )}

          </strong>

        </div>

        <div className="gn-stat-card">

          <CheckCircle size={24} />

          <span>Harvest records</span>

          <strong>

            {formatCombinedValue(totalRecords)}

          </strong>

        </div>

        <div className="gn-stat-card">

          <Sprout size={24} />

          <span>Personal harvest</span>

          <strong>
            {formatKg(personalYield)} kg
          </strong>

        </div>

        <div className="gn-stat-card">

          <Users size={24} />

          <span>Community harvest</span>

          <strong>

            {formatCombinedValue(
              `${formatKg(communityYield)} kg`
            )}

          </strong>

        </div>

      </div>

      {/* HARVEST SUMMARY */}

      <div className="uh-summary">

        <div>

          <Sprout size={21} />

          <span>Personal harvested plants</span>

          <strong>{totalPlants}</strong>

        </div>

        <div>

          <Package size={21} />

          <span>Community crop records</span>

          <strong>

            {formatCombinedValue(
              communityRecords.length
            )}

          </strong>

        </div>

        <div>

          <Truck size={21} />

          <span>Community delivered yield</span>

          <strong>

            {formatCombinedValue(
              `${formatKg(
                communityData?.total_delivered_kg
              )} kg`
            )}

          </strong>

        </div>

      </div>

      {/* ERROR MESSAGE */}

      {error && (

        <div className="uh-warning" role="alert">

          <AlertCircle size={21} />

          <div>

            <strong>{error}</strong>

            <p>

              Your personal harvest records are
              still available. Use Refresh to
              try loading community data again.

            </p>

          </div>

        </div>

      )}

      {/* PARTIAL DATA WARNING */}

      {isPartial && (

        <div className="uh-warning" role="status">

          <AlertCircle size={21} />

          <div>

            <strong>
              Some community harvests could not be loaded.
            </strong>

            <p>
              Combined totals include only successfully
              loaded records.
            </p>

            {communityData.errors?.map((item, index) => (

              <p key={index}>
                {item.message}
              </p>

            ))}

          </div>

        </div>

      )}

      {/* FILTERS */}

      <div className="uh-toolbar">

        <div className="uh-filters">

          <button
            type="button"
            className={
              filter === "all" ? "active" : ""
            }
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >

            <ShoppingBasket size={17} />

            All harvests

          </button>

          <button
            type="button"
            className={
              filter === "personal" ? "active" : ""
            }
            aria-pressed={filter === "personal"}
            onClick={() => setFilter("personal")}
          >

            <Sprout size={17} />

            Personal

          </button>

          <button
            type="button"
            className={
              filter === "community" ? "active" : ""
            }
            aria-pressed={filter === "community"}
            onClick={() => setFilter("community")}
          >

            <Users size={17} />

            Community

          </button>

        </div>

        <span className="uh-result-count">

          {visibleCount} visible{" "}
          {visibleCount === 1 ? "record" : "records"}

        </span>

      </div>

      {/* PERSONAL HARVESTS */}

      {visiblePersonal.length > 0 && (

        <div className="uh-section">

          <div className="uh-section-heading">

            <Sprout size={22} />

            <div>

              <h3>Personal harvests</h3>

              <p>
                Harvests from your individual garden.
              </p>

            </div>

          </div>

          <div className="gn-garden-grid uh-grid">

            {visiblePersonal.map(plant => (

              <PersonalHarvestCard
                key={plant.plant_id}
                plant={plant}
              />

            ))}

          </div>

        </div>

      )}

      {/* COMMUNITY LOADING */}

      {showCommunity && loading && (

        <div className="uh-loading" role="status">

          <RefreshCw
            size={25}
            className="uh-spinning"
          />

          <p>Loading your community harvests...</p>

        </div>

      )}

      {/* COMMUNITY HARVESTS */}

      {visibleCommunity.length > 0 && (

        <div className="uh-section">

          <div className="uh-section-heading">

            <Users size={22} />

            <div>

              <h3>Community harvests</h3>

              <p>
                Your individual contributions to
                collective farming projects.
              </p>

            </div>

          </div>

          <div className="gn-garden-grid uh-grid">

            {visibleCommunity.map(record => (

              <CommunityHarvestCard
                key={record.record_id}
                record={record}
              />

            ))}

          </div>

        </div>

      )}

      {/* EMPTY STATE */}

      {showEmpty && (

        <div className="gn-empty uh-empty">

          {filter === "community" ? (

            <Users size={48} />

          ) : (

            <ShoppingBasket size={48} />

          )}

          <h3>

            {filter === "personal"
              ? "No personal harvests yet"
              : filter === "community"
                ? "No community harvests yet"
                : "No harvests yet"}

          </h3>

          <p>

            {filter === "community"
              ? "Your individual joint farming harvests will appear here."
              : "Your completed garden harvests will appear here."}

          </p>

        </div>

      )}

      {/* FOOTNOTE */}

      <div className="uh-footer">

        <Sprout size={17} />

        <p>

          Community records represent your cumulative
          harvest per crop and project, not the
          collective harvest of all members. Personal harvests allocated
          to community projects may appear in both categories. The combined
          recorded yield is not a unique physical harvest total.

        </p>

      </div>

    </section>

  );

}