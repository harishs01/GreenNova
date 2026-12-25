import { Orders } from "../../components/Orders";

import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import CommunityAllocationModal from
  "../../components/seller/CommunityAllocationModal";

import { getHarvestBalance } from
  "../../services/harvestAllocationUtils";
import {
  Leaf,
  LayoutDashboard,
  Sprout,
  Package,
  Users,
  User,
  Wallet,
  ArrowLeft,
  RefreshCw,
  Store,
  ShoppingBasket,
  CalendarDays,
  Truck,
  CheckCircle,
  AlertCircle,
} from "lucide-react";

import { auth } from "../../config/firebase";
import { getGardenPlants } from "../../services/gardenService";

import {
  getSellerInventory,
  getSellerCommunities,
  getCommunityInventory,
  getMemberContributions,
  sellerError,
} from "../../services/sellerService";

import {
  getCommunityFinance,
} from "../../services/communityFinanceService";

import HarvestAllocationModal from
  "../../components/seller/HarvestAllocationModal";

import "../../styles/seller/seller.css";
import "../../styles/seller/marketplace.css";
import CreateListingModal from "../../components/seller/CreateListingModal";
import GrowerAddresses from "../../components/seller/GrowerAddresses";
import DeliverySettings from "../../components/seller/DeliverySettings";
import MarketplaceListings from "../../components/seller/MarketplaceListings";
import SellerPrebooking from "../../components/prebooking/SellerPrebooking";
import { readPendingListing } from "../../services/marketplaceService";

const kg = (grams) =>
  `${(Number(grams || 0) / 1000).toLocaleString(
    "en-IN",
    { maximumFractionDigits: 3 }
  )} kg`;

const rupees = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
  });

const individualMenu = [
  ["overview", "Overview", LayoutDashboard],
  ["harvests", "My Harvests", Sprout],
  ["inventory", "Inventory", Package],
  ["addresses", "My Addresses", Truck],
  ["listings", "Marketplace Listings", Store],
  ["prebooking", "Pre-Bookings", CalendarDays],
  ["orders", "Orders", ShoppingBasket],
];

const communityMenu = [
  ["overview", "Overview", LayoutDashboard],
  ["contributions", "My Contributions", Sprout],
  ["inventory", "Community Stock", Package],
  ["listings", "Marketplace Listings", Store],
  ["prebooking", "Pre-Bookings", CalendarDays],
  ["orders", "Orders", ShoppingBasket],
  ["finance", "Revenue & Settlements", Wallet],
];

function StatCard({ icon: Icon, label, value }) {
  return (
    <div className="ss-stat">
      <div className="ss-stat-icon">
        <Icon size={23} />
      </div>

      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function EmptyState({ message }) {
  return (
    <div className="ss-empty">
      <Package size={42} />
      <h3>{message}</h3>
    </div>
  );
}

export default function SellerDashboard() {
  const [uid, setUid] = useState(
    auth.currentUser?.uid || null
  );

  useEffect(() => {
    return auth.onAuthStateChanged((user) => {
      setUid(user?.uid || null);
    });
  }, []);

  if (!uid) return null;

  return <SellerWorkspace key={uid} uid={uid} />;
}

function SellerWorkspace({ uid }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [mode, setMode] = useState("individual");

  const [page, setPage] = useState(
    params.get("tab") === "harvests"
      ? "harvests"
      : "overview"
  );

  const [plants, setPlants] = useState([]);
  const [inventory, setInventory] = useState(null);

  const [communities, setCommunities] = useState([]);
  const [communityId, setCommunityId] = useState("");

  const [communityStock, setCommunityStock] =
    useState(null);

  const [contributions, setContributions] =
    useState(null);

  const [finance, setFinance] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  const [selectedPlant, setSelectedPlant] =
    useState(null);

  const [allocationType, setAllocationType] = useState("individual");

  const [listingSource, setListingSource] = useState(null);
  const [pendingListing, setPendingListing] = useState(() => readPendingListing(uid));

  const reload = () => setRefresh((value) => value + 1);

  const openListing = (source) => {
    setNotice("");
    setListingSource(pendingListing?.source || source);
  };

  const handleListingPublished = (result) => {
    const source = listingSource;
    setListingSource(null);
    setPendingListing(null);
    setNotice(result.status === "active"
      ? "Marketplace listing published. Stock reserved successfully."
      : `Saved request confirmed. Listing is ${result.status}.`);
    setMode(source.type);
    if (source.type === "community") setCommunityId(source.communityId);
    setPage("listings");
    setLoading(true);
    reload();
  };

  const handleListingChanged = (result) => {
    setNotice(result.status === "cancelled"
      ? "Listing cancelled. Remaining stock returned to inventory."
      : `Listing is now ${result.status}.`);
    setLoading(true);
    reload();
  };

  // ==========================================
  // LOAD INDIVIDUAL DATA
  // ==========================================

  useEffect(() => {
    if (mode !== "individual") return;

    let cancelled = false;

    setLoading(true);
    setError("");
    setInventory(null);
    setPlants([]);

    Promise.all([
      getGardenPlants(),
      getSellerInventory(),
    ])
      .then(([garden, stock]) => {
        if (cancelled || auth.currentUser?.uid !== uid)
          return;

        setPlants(garden.harvested_plants || []);
        setInventory(stock);
      })
      .catch((err) => {
        if (!cancelled) setError(sellerError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, refresh, uid]);

  // ==========================================
  // LOAD COMMUNITY LIST
  // ==========================================

  const [communityLoading, setCommunityLoading] =
    useState(false);

  const [communityError, setCommunityError] =
    useState("");

  useEffect(() => {
    if (mode !== "community") return;

    let cancelled = false;

    setCommunityLoading(true);
    setCommunityError("");

    getSellerCommunities()
      .then((result) => {
        if (cancelled || auth.currentUser?.uid !== uid)
          return;

        const list = result.communities || [];

        setCommunities(list);

        setCommunityId((previous) =>
          list.some((item) => item.community_id === previous)
            ? previous
            : list[0]?.community_id || ""
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setCommunityError(sellerError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setCommunityLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, refresh, uid]);

  // ==========================================
  // LOAD SELECTED COMMUNITY DATA
  // ==========================================

  useEffect(() => {
    if (mode !== "community" || !communityId) return;

    let cancelled = false;

    setLoading(true);
    setError("");
    setCommunityStock(null);
    setContributions(null);
    setFinance(null);

    const requests = [
      getCommunityInventory(communityId),
      getMemberContributions(communityId),
    ];

    if (page === "finance") {
      requests.push(getCommunityFinance(communityId));
    }

    Promise.all(requests)
      .then(([stock, member, financialData]) => {
        if (cancelled || auth.currentUser?.uid !== uid)
          return;

        setCommunityStock(stock);
        setContributions(member);
        setFinance(financialData || null);
      })
      .catch((err) => {
        if (!cancelled) setError(sellerError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, communityId, refresh, page, uid]);

  // ==========================================
  // DERIVED VALUES
  // ==========================================

  const inventoryByPlant = new Map(
    (inventory?.inventory || []).map(item => [item.plant_id, item])
  );

  const personalPlants = plants.filter(
    (plant) =>
      !plant.community_id &&
      plant.owner_type !== "community"
  );

  const totalHarvest = personalPlants.reduce(
    (sum, plant) =>
      sum + Math.floor(
        Number(plant.actual_yield_kg || 0) * 1000
      ),
    0
  );

  const menu =
    mode === "individual"
      ? individualMenu
      : communityMenu;

  const switchMode = (nextMode) => {
    if (mode === nextMode) return;

    setMode(nextMode);
    setCommunityLoading(false);
    setPage("overview");
    setSelectedPlant(null);
    setListingSource(null);
    setNotice("");
    setError("");
    setLoading(true);
    setCommunityStock(null);
    setContributions(null);
    setFinance(null);
  };

  const changeCommunity = (cid) => {
    setListingSource(null);
    setCommunityStock(null);
    setContributions(null);
    setFinance(null);
    setLoading(true);
    setError("");
    setCommunityId(cid);
  };

  const changePage = (nextPage) => {
    if (page === nextPage) return;

    if (mode === "community") {
      setLoading(true);
      setError("");
    }

    setPage(nextPage);
  };

  const handleAllocationSuccess = () => {
    setSelectedPlant(null);
    setNotice(allocationType === "community"
      ? "Harvest contributed to community successfully."
      : "Harvest added to seller inventory.");
    setPage("harvests");
    setLoading(true);
    reload();
  };

  const ready =
    !loading &&
    !error &&
    (mode === "individual"
      ? Boolean(inventory)
      : Boolean(communityStock && contributions &&
          communityStock.community_id === communityId));

  // ==========================================
  // INDIVIDUAL INVENTORY
  // ==========================================

  const renderIndividualInventory = () => (
    <div className="ss-card-grid">
      {(inventory?.inventory || []).map((item) => (
        <article
          className="ss-card"
          key={item.inventory_id}
        >
          <div className="ss-card-top">
            <Package size={25} />
            <span className="ss-badge">
              {item.status}
            </span>
          </div>

          <h3>{item.crop_name}</h3>
          <p>{item.garden_name || "My Garden"}</p>
          <p className="ss-muted">{item.pickup_location
            ? <>Pickup · {item.pickup_location.formatted_address} · {item.pickup_location.delivery_radius_km} km</>
            : "Older batch · uses default pickup until assigned"}</p>

          <div className="ss-stock-value">
            {kg(item.available_quantity_g)}
          </div>

          <span className="ss-muted">
            Available inventory
          </span>

          <div className="ss-details">
            <div>
              <span>Total stock</span>
              <strong>{kg(item.total_quantity_g)}</strong>
            </div>

            <div>
              <span>Reserved</span>
              <strong>{kg(item.reserved_quantity_g)}</strong>
            </div>

            <div>
              <span>Sold</span>
              <strong>{kg(item.sold_quantity_g)}</strong>
            </div>

            <div>
              <span>Damaged</span>
              <strong>{kg(item.damaged_quantity_g)}</strong>
            </div>
            <div>
              <span>Listed (included in reserved)</span>
              <strong>{kg(item.listed_quantity_g)}</strong>
            </div>
          </div>
          <button className="ss-primary" type="button"
            disabled={!Number.isSafeInteger(item.available_quantity_g) || item.available_quantity_g <= 0}
            onClick={() => openListing({
              type: "individual",
              inventoryId: item.inventory_id,
              cropName: item.crop_name,
              label: item.garden_name || "My Garden",
              available: item.available_quantity_g,
            })}>
            <Store size={18}/> Sell Now
          </button>
        </article>
      ))}

      {!inventory?.inventory?.length && (
        <EmptyState message="No seller inventory yet" />
      )}
    </div>
  );

  // ==========================================
  // PERSONAL HARVESTS
  // ==========================================

  const renderHarvests = () => (
    <div className="ss-card-grid">
      {personalPlants.map((plant) => {
        const balance = getHarvestBalance(plant, inventoryByPlant.get(plant.plant_id));
        const normalizedPlant = {
          ...plant,
          seller_quantity_g: balance.individual,
          community_quantity_g: balance.community,
          remaining_harvest_g: balance.remaining,
        };
        const openAllocation = (type) => {
          setAllocationType(type);
          setSelectedPlant(normalizedPlant);
        };
        return (
          <article className="ss-card" key={plant.plant_id}>
            <div className="ss-card-top">
              <Sprout size={25} />
              <span className="ss-badge">
                {!balance.valid ? "Review balance" : balance.remaining === 0
                  ? "Fully allocated" : balance.remaining < balance.total
                  ? "Partially allocated" : "Harvested"}
              </span>
            </div>
            <h3>{plant.crop_name}</h3>
            <p>{plant.garden_name || "My Garden"}</p>
            <div className="ss-stock-value">{kg(balance.total)}</div>
            <span className="ss-muted">Actual harvested yield</span>
            <div className="ss-details">
              <div><span>Individual allocated</span><strong>{kg(balance.individual)}</strong></div>
              <div><span>Community allocated</span><strong>{kg(balance.community)}</strong></div>
              <div><span>Remaining harvest</span><strong>{kg(balance.remaining)}</strong></div>
            </div>
            {balance.valid && balance.total > 0 && (
              <div className="ss-harvest-progress">
                <div className="ss-progress-individual" style={{width: `${balance.individual / balance.total * 100}%`}} />
                <div className="ss-progress-community" style={{width: `${balance.community / balance.total * 100}%`}} />
              </div>
            )}
            {!balance.valid ? (
              <div className="ss-error">Inconsistent harvest balance. Refresh and review.</div>
            ) : balance.remaining > 0 ? (
              <>
                <button className="ss-primary" onClick={() => openAllocation("individual")}>
                  <Package size={18} /> Add to Seller Inventory
                </button>
                <button className="ss-secondary ss-community-action" onClick={() => openAllocation("community")}>
                  <Users size={18} /> Contribute to Community
                </button>
              </>
            ) : (
              <div className="ss-success"><CheckCircle size={17} /> Fully allocated</div>
            )}
          </article>
        );
      })}
      {!personalPlants.length && <EmptyState message="No personal harvests yet" />}
    </div>
  );

  // ==========================================
  // COMMUNITY STOCK
  // ==========================================

  const renderCommunityInventory = () => (
    <div className="ss-card-grid">
      {(communityStock?.inventory || []).map((item) => (
        <article
          className="ss-card"
          key={`${item.project_id}-${item.crop_name}`}
        >
          <div className="ss-card-top">
            <Users size={25} />

            <span className="ss-badge">
              {item.can_manage_sales
                ? "Project creator"
                : "View only"}
            </span>
          </div>

          <h3>{item.crop_name}</h3>
          <p>{item.project_name}</p>

          <div className="ss-stock-value">
            {kg(item.available_g)}
          </div>

          <span className="ss-muted">
            Available community stock
          </span>

          <div className="ss-details">
            <div>
              <span>Target</span>
              <strong>{kg(item.target_g)}</strong>
            </div>

            <div>
              <span>Delivered</span>
              <strong>{kg(item.delivered_g)}</strong>
            </div>

            <div>
              <span>Sold</span>
              <strong>{kg(item.sold_g)}</strong>
            </div>

            <div>
              <span>Marketplace reserved</span>
              <strong>{kg(item.reserved_g)}</strong>
            </div>

            <div>
              <span>Expected price</span>
              <strong>
                {rupees(item.expected_price_paise / 100)}
                /kg
              </strong>
            </div>
          </div>

          <div className="ss-market-stock-actions">
            {item.can_manage_sales && (
              <>
                <button className="ss-primary" type="button"
                  disabled={item.can_publish_listing !== true || !(item.available_g > 0)}
                  onClick={() => openListing({
                    type: "community",
                    communityId,
                    projectId: item.project_id,
                    cropName: item.crop_name,
                    label: item.project_name,
                    available: item.available_g,
                    expectedPrice: item.expected_price_paise,
                  })}>
                  <Store size={18}/> Sell Now
                </button>
                {item.can_publish_listing !== true && <p className="ss-muted">
                  {item.project_status !== "fulfilled" ? "Complete collective delivery before publishing."
                    : "No publishable stock, or project finance is closed."}
                </p>}
              </>
            )}
            <button className="ss-secondary" onClick={() => navigate(
              `/community/${encodeURIComponent(communityId)}`
            )}>Open Community</button>
          </div>
        </article>
      ))}

      {!communityStock?.inventory?.length && (
        <EmptyState message="No community stock records" />
      )}
    </div>
  );

  // ==========================================
  // MEMBER CONTRIBUTIONS
  // ==========================================

  const renderContributions = () => (
    <div className="ss-card-grid">
      {(contributions?.contributions || []).map((item) => (
        <article
          className="ss-card"
          key={`${item.project_id}-${item.crop_name}`}
        >
          <Sprout size={25} />

          <h3>{item.crop_name}</h3>
          <p>{item.project_name}</p>

          <div className="ss-stock-value">
            {kg(item.harvested_g)}
          </div>

          <span className="ss-muted">
            My harvested contribution
          </span>

          <div className="ss-details">
            <div>
              <span>Committed</span>
              <strong>{kg(item.committed_g)}</strong>
            </div>

            <div>
              <span>Delivered</span>
              <strong>{kg(item.delivered_g)}</strong>
            </div>

            <div>
              <span>Undelivered</span>
              <strong>{kg(item.undelivered_g)}</strong>
            </div>
          </div>
        </article>
      ))}

      {!contributions?.contributions?.length && (
        <EmptyState message="No contributions yet" />
      )}
    </div>
  );

  // ==========================================
  // COMMUNITY FINANCE
  // ==========================================

  const renderFinance = () => (
    <>
      {finance?.is_partial && (
        <div className="ss-error" role="status">
          Some project finance records could not be loaded.
          Totals may be incomplete.
        </div>
      )}

      <div className="ss-stat-grid">
        <StatCard
          icon={Wallet}
          label="My total revenue"
          value={rupees(finance?.my_finance?.total_revenue)}
        />

        <StatCard
          icon={CheckCircle}
          label="My received revenue"
          value={rupees(finance?.my_finance?.received_revenue)}
        />

        <StatCard
          icon={Wallet}
          label="My pending revenue"
          value={rupees(finance?.my_finance?.pending_revenue)}
        />

        <StatCard
          icon={Users}
          label="Accessible projects"
          value={finance?.accessible_projects || 0}
        />
      </div>

      <div className="ss-card">
        <h3>Community Finance</h3>

        <p>
          Manage collective sales and settlements using
          the existing community finance workspace.
        </p>

        <button
          className="ss-primary"
          onClick={() =>
            navigate(
              `/community/${encodeURIComponent(communityId)}`
            )
          }
        >
          Open Community Finance Workspace
        </button>
      </div>
    </>
  );

  // ==========================================
  // MAIN UI
  // ==========================================

  return (
    <div className="ss-root">
      <aside className="ss-sidebar">
        <div className="ss-brand">
          <Leaf size={30} />

          <div>
            <strong>GREENNOVA</strong>
            <span>SELLER STUDIO</span>
          </div>
        </div>

        <div className="ss-mode-switch">
          <button
            className={mode === "individual" ? "active" : ""}
            onClick={() => switchMode("individual")}
          >
            <User size={17} />
            Individual
          </button>

          <button
            className={mode === "community" ? "active" : ""}
            onClick={() => switchMode("community")}
          >
            <Users size={17} />
            Community
          </button>
        </div>

        <p className="ss-nav-caption">WORKSPACE</p>

        <nav>
          {menu.map(([id, label, Icon]) => (
            <button
              key={id}
              className={`ss-nav ${
                page === id ? "active" : ""
              }`}
              onClick={() => changePage(id)}
            >
              <Icon size={19} />
              {label}
            </button>
          ))}
        </nav>

        <p className="ss-nav-caption">COMING NEXT</p>

        {[
          ["Pre-Bookings", CalendarDays],

        ].map(([label, Icon]) => (
          <div className="ss-disabled-nav" key={label}>
            <Icon size={18} />
            {label}
            <small>Soon</small>
          </div>
        ))}

        <div className="ss-sidebar-bottom">
          <button
            className="ss-nav"
            onClick={() => navigate("/grower/dashboard")}
          >
            <ArrowLeft size={19} />
            Back to Grower Mode
          </button>
        </div>
      </aside>

      <main className="ss-main">
        <header className="ss-header">
          <div>
            <span className="ss-eyebrow">
              GREENNOVA SELLER WORKSPACE
            </span>

            <h1>
              {menu.find(([id]) => id === page)?.[1]}
            </h1>

            <p>
              {mode === "individual"
                ? "Manage your personal harvest and inventory."
                : "Grow together. Manage collective harvests."}
            </p>
          </div>

          <button
            className="ss-secondary"
            onClick={reload}
            disabled={
              communityLoading ||
              (loading &&
                (mode === "individual" || Boolean(communityId)))
            }
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        </header>

        {mode === "community" && (
          <div className="ss-community-selector">
            <Users size={23} />

            <div>
              <label htmlFor="ss-community">
                Select Community
              </label>

              <select
                id="ss-community"
                value={communityId}
                disabled={communityLoading}
                onChange={(event) =>
                  changeCommunity(event.target.value)
                }
              >
                <option value="" disabled>
                  Select a community
                </option>

                {communities.map((community) => (
                  <option
                    key={community.community_id}
                    value={community.community_id}
                  >
                    {community.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {pendingListing && (
          <div className="ss-market-notice" role="status">
            An earlier listing request needs confirmation.
            <button type="button" className="ss-secondary"
              onClick={() => setListingSource(pendingListing.source)}>
              Resume saved listing
            </button>
          </div>
        )}

        {notice && (
          <div className="ss-success" role="status">
            <CheckCircle size={19} />
            {notice}
          </div>
        )}

        {(error || communityError && mode === "community") && (
          <div className="ss-error" role="alert">
            <AlertCircle size={19} />
            {error || communityError}

            <button
              className="ss-secondary"
              onClick={reload}
            >
              Retry
            </button>
          </div>
        )}

        {mode === "community" &&
          !communityLoading &&
          !communityError &&
          !communities.length && (
            <EmptyState message="Join a community to get started" />
          )}

        {(communityLoading && mode === "community" ||
          loading &&
          (mode === "individual" || Boolean(communityId))) && (
          <div className="ss-empty" role="status">
            Loading seller workspace...
          </div>
        )}

        {page === "prebooking" && (mode === "individual" || communityId) && <SellerPrebooking
          key={JSON.stringify([uid, mode, communityId])} uid={uid} mode={mode}
          communityId={communityId} refresh={refresh} onChange={() => setRefresh(n => n + 1)}/>}
        {page === "orders" && <Orders key={uid + mode + communityId} uid={uid} seller mode={mode}
          communityId={communityId} onChange={() => setRefresh(n => n + 1)}/>}
        {page === "addresses" && mode === "individual" && <GrowerAddresses key={uid} />}
        {page === "listings" && mode === "community" && !communityLoading && !communityError && communityId && (
          <DeliverySettings key={JSON.stringify([uid, mode, communityId])}
            uid={uid} communityId={mode === "community" ? communityId : null} />
        )}

        {page === "listings" && !loading &&
          (mode === "individual" || (!communityLoading && communityId)) && (
            <MarketplaceListings uid={uid} mode={mode} communityId={communityId}
              refresh={refresh} onChanged={handleListingChanged}
              onBrowse={() => changePage("inventory")} />
        )}

        {ready && mode === "individual" && (
          <>
            {page === "overview" && (
              <>
                <section className="ss-hero">
                  <div>
                    <span>FROM GARDEN TO MARKET</span>
                    <h2>Every harvest has value.</h2>
                    <p>
                      Turn your homegrown produce into
                      your next opportunity.
                    </p>

                    <button
                      className="ss-primary"
                      onClick={() => setPage("harvests")}
                    >
                      Manage My Harvests
                    </button>
                  </div>

                  <Sprout size={105} strokeWidth={1} />
                </section>

                <div className="ss-stat-grid">
                  <StatCard
                    icon={Sprout}
                    label="Total harvested"
                    value={kg(totalHarvest)}
                  />

                  <StatCard
                    icon={Package}
                    label="Available inventory"
                    value={kg(inventory.total_available_g)}
                  />

                  <StatCard
                    icon={ShoppingBasket}
                    label="Sold quantity"
                    value={kg(inventory.total_sold_g)}
                  />

                  <StatCard
                    icon={Store}
                    label="Inventory batches"
                    value={inventory.total_batches}
                  />
                </div>

                <h2 className="ss-section-title">
                  My Inventory
                </h2>

                {renderIndividualInventory()}
              </>
            )}

            {page === "harvests" && renderHarvests()}

            {page === "inventory" && (
              renderIndividualInventory()
            )}
          </>
        )}

        {ready &&
          mode === "community" &&
          communityId &&
          !communityLoading &&
          !communityError && (
            <>
              {page === "overview" && (
                <>
                  <section className="ss-hero">
                    <div>
                      <span>COLLECTIVE GROWTH</span>

                      <h2>
                        {communityStock.community_name}
                      </h2>

                      <p>
                        Shared harvests. Shared opportunities.
                      </p>
                    </div>

                    <Users size={100} strokeWidth={1} />
                  </section>

                  <div className="ss-stat-grid">
                    <StatCard
                      icon={Truck}
                      label="Community delivered"
                      value={kg(communityStock.total_delivered_g)}
                    />

                    <StatCard
                      icon={Package}
                      label="Available stock"
                      value={kg(communityStock.total_available_g)}
                    />

                    <StatCard
                      icon={ShoppingBasket}
                      label="Community sold"
                      value={kg(communityStock.total_sold_g)}
                    />

                    <StatCard
                      icon={Sprout}
                      label="My harvested yield"
                      value={kg(contributions.total_harvested_g)}
                    />
                  </div>

                  <h2 className="ss-section-title">
                    Community Stock
                  </h2>

                  {renderCommunityInventory()}
                </>
              )}

              {page === "inventory" &&
                renderCommunityInventory()}

              {page === "contributions" &&
                renderContributions()}

              {page === "finance" &&
                finance &&
                renderFinance()}
            </>
          )}
      </main>

      {listingSource && (
        <CreateListingModal
          key={JSON.stringify([listingSource.type, listingSource.inventoryId, listingSource.communityId, listingSource.projectId, listingSource.cropName])}
          uid={uid} source={listingSource}
          recovery={pendingListing}
          onPending={setPendingListing}
          onClose={() => { setListingSource(null); reload(); }}
          onSuccess={handleListingPublished}
        />
      )}

      {selectedPlant && allocationType === "individual" && (
        <HarvestAllocationModal
          pickup={inventoryByPlant.get(selectedPlant.plant_id)?.pickup_location}

          plant={selectedPlant}
          onClose={() => setSelectedPlant(null)}
          onSuccess={handleAllocationSuccess}
        />
      )}
      {selectedPlant && allocationType === "community" && (
        <CommunityAllocationModal
          plant={selectedPlant}
          onClose={() => setSelectedPlant(null)}
          onSuccess={handleAllocationSuccess}
        />
      )}
    </div>
  );
}


