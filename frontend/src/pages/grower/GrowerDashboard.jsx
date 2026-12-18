import { useState, useEffect } from "react";
import {
  useNavigate,
  useLocation
} from "react-router-dom";
import {
  Sprout,
  Layers,
  ShoppingBasket,
  Flower2
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import toast from "react-hot-toast";
import {
  logoutUser as logout
} from "../../services/authService";
import {
  analyzeFarmingSpace,
  getAllFarmingPlans,
  getFarmingPlanById
} from "../../services/farmingService";
import {
  addPlantToGarden,
  getGardenPlants,
  harvestPlant,
  removePlant,
  markPlantAsWatered,
} from "../../services/gardenService";
// ==========================================
// COMPONENT IMPORTS
// ==========================================
import GrowerSidebar from "../../components/grower/GrowerSidebar";
import GrowerHeader from "../../components/grower/GrowerHeader";
import NotificationTest from "../../components/grower/NotificationTest.jsx";
import GardenBanner from "../../components/grower/GardenBanner";
import FarmingForm from "../../components/grower/FarmingForm";
import SpaceAnalysis from "../../components/grower/SpaceAnalysis";
import WeatherCard from "../../components/grower/WeatherCard";
import LiveWeather from "../../components/LiveWeather";
import CropRecommendations from "../../components/grower/CropRecommendations";
import SmartLayout from "../../components/grower/SmartLayout";
import MaterialsList from "../../components/grower/MaterialsList";
import BudgetAnalysis from "../../components/grower/BudgetAnalysis";
import YieldEstimation from "../../components/grower/YieldEstimation";
import CultivationGuide from "../../components/grower/CultivationGuide";
import LoadingState from "../../components/grower/LoadingState";
import GardenPlans from "../../components/grower/GardenPlans";
import MyGarden from "../../components/grower/MyGarden";
import HarvestHistory from "../../components/grower/HarvestHistory";
// ==========================================
// PLANT HEALTH SCANNER
// ==========================================
import DiseaseDetection from "../../components/grower/DiseaseDetection";
// ==========================================
// CSS IMPORTS
// ==========================================
import "../../styles/grower/dashboard.css";
import "../../styles/grower/sidebar.css";
import "../../styles/grower/farming-form.css";
import "../../styles/grower/farming-results.css";
import "../../styles/grower/my-garden.css";
// ==========================================
// RESET DASHBOARD WHEN USER CHANGES
// ==========================================

export default function GrowerDashboard() {
  const { user, profile } = useAuth();
  return (
    <GrowerDashboardContent
      key={user?.uid || "guest"}
      user={user}
      profile={profile}
    />
  );
}
// ==========================================
// MAIN DASHBOARD
// ==========================================
function GrowerDashboardContent({ user, profile }) {
  const navigate = useNavigate();
  const location = useLocation();

  // ==========================================
  // NOTIFICATION URL PARAMETERS
  // ==========================================
  const notificationParams = new URLSearchParams(
    location.search
  );
  const targetSection = notificationParams.get(
    "section"
  );
  const focusPlantId = notificationParams.get(
    "focus_plant"
  );
  const forecastCity = notificationParams.get(
    "city"
  );
  const refreshGarden = notificationParams.get(
    "refresh_garden"
  );

  // ==========================================
  // DASHBOARD STATES
  // ==========================================
  const [active, setActive] = useState("overview");
  const [plan, setPlan] = useState(null);
  const [plans, setPlans] = useState([]);
  const [activePlants, setActivePlants] = useState([]);
  const [harvestedPlants, setHarvestedPlants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [openingPlan, setOpeningPlan] = useState(false);
  const [error, setError] = useState("");
  const uid = user?.uid;

  // ==========================================
  // HANDLE NOTIFICATION NAVIGATION
  // ==========================================

  useEffect(() => {
    const allowedSections = [
      "overview",
      "garden",
      "weather"
    ];
    if (allowedSections.includes(targetSection)) {
      setActive(targetSection);
      window.scrollTo({
        top: 0,
        behavior: "smooth"
      });
    }
  }, [targetSection, location.key]);

  // ==========================================
  // RESTORE SAVED FIREBASE DATA
  // ==========================================

  useEffect(() => {
    let cancelled = false;
    if (!uid) {
      setRestoring(false);
      return;
    }

    async function restoreDashboard() {
      setRestoring(true);
      setError("");
      try {
        const [savedPlans, gardenData] =
          await Promise.allSettled([
            getAllFarmingPlans(),
            getGardenPlants()
          ]);
        if (cancelled) return;
        // RESTORE SAVED GARDEN PLANS
        if (savedPlans.status === "fulfilled") {
          const allPlans = savedPlans.value || [];
          setPlans(allPlans);
          setPlan(allPlans[0] || null);
        } else {
          setError(
            "Unable to load saved garden plans."
          );
        }
        // RESTORE ACTIVE AND HARVESTED PLANTS
        if (gardenData.status === "fulfilled") {
          setActivePlants(
            gardenData.value.active_plants || []
          );
          setHarvestedPlants(
            gardenData.value.harvested_plants || []
          );
        } else {
          setError(
            "Unable to load your garden plants."
          );
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError("Unable to restore dashboard.");
        }
      } finally {
        if (!cancelled) {
          setRestoring(false);
        }
      }
    }
    restoreDashboard();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  // ==========================================
  // REFRESH GARDEN AFTER NOTIFICATION WATERING
  // ==========================================

  useEffect(() => {
    if (!uid || !refreshGarden) return;
    let cancelled = false;

    async function refreshGardenData() {
      try {
        const gardenData = await getGardenPlants();
        if (cancelled) return;
        setActivePlants(
          gardenData.active_plants || []
        );
        setHarvestedPlants(
          gardenData.harvested_plants || []
        );
      } catch (err) {
        console.error(
          "Unable to refresh garden:",
          err
        );
        if (!cancelled) {
          setError(
            "Unable to refresh your garden data."
          );
        }
      }
    }
    refreshGardenData();
    return () => {
      cancelled = true;
    };
  }, [uid, refreshGarden]);

  // ==========================================
  // GENERATE NEW GARDEN PLAN
  // ==========================================

  async function generatePlan(values) {
    if (loading || restoring || !uid) return;
    setLoading(true);
    setError("");
    try {
      const result = await analyzeFarmingSpace(values);
      setPlan(result);
      setPlans(previous => [
        result,
        ...previous.filter(
          item =>
            item.firebase_plan_id !==
            result.firebase_plan_id
        )
      ]);
      changePage("results");
    } catch (err) {
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
            ? detail.map(item => item.msg).join(", ")
            : "Unable to generate farming plan."
      );
    } finally {
      setLoading(false);
    }
  }

  // ==========================================
  // OPEN EXISTING GARDEN PLAN
  // ==========================================

  async function openPlan(planId) {
    if (openingPlan) return;
    setOpeningPlan(true);
    setError("");
    try {
      const result = await getFarmingPlanById(planId);
      setPlan(result);
      changePage("results");
    } catch (err) {
      console.error(err);
      setError("Unable to open garden plan.");
    } finally {
      setOpeningPlan(false);
    }
  }

  // ==========================================
  // ADD SELECTED PLANT
  // ==========================================

  async function handleAddPlant(values) {
    setError("");
    try {
      const newPlant = await addPlantToGarden(values);
      setActivePlants(previous => [
        newPlant,
        ...previous.filter(
          plant => plant.plant_id !== newPlant.plant_id
        )
      ]);
      return newPlant;
    } catch (err) {
      console.error(err);
      throw err;
    }
  }

  // ==========================================
  // MARK PLANT AS WATERED
  // ==========================================

  async function handleWater(plantId) {
    setError("");
    try {
      const result = await markPlantAsWatered(
        plantId,
        uid
      );
      const updatedPlant = result.plant;
      if (!updatedPlant) {
        throw new Error(
          "Updated plant information is missing."
        );
      }
      // Update corresponding plant in React state
      setActivePlants(previous =>
        previous.map(plant =>
          plant.plant_id === plantId
            ? {
                ...plant,
                ...updatedPlant
              }
            : plant
        )
      );
      toast.success(
        result.message ||
        "Plant watering recorded successfully."
      );
      return updatedPlant;
    } catch (err) {
      console.error(
        "Unable to record watering:",
        err
      );
      throw err;
    }
  }

  // ==========================================
  // COMPLETE HARVEST
  // ==========================================

  async function handleHarvest(plantId, actualYield) {
    setError("");
    try {
      const harvested = await harvestPlant(
        plantId,
        actualYield
      );
      // REMOVE FROM ACTIVE GARDEN
      setActivePlants(previous =>
        previous.filter(
          plant => plant.plant_id !== plantId
        )
      );
      // ADD TO HARVEST HISTORY
      setHarvestedPlants(previous => [
        harvested,
        ...previous.filter(
          plant => plant.plant_id !== plantId
        )
      ]);
      return harvested;
    } catch (err) {
      console.error(err);
      setError("Unable to complete harvest.");
      throw err;
    }
  }

  // ==========================================
  // REMOVE PLANT
  // ==========================================

  async function handleRemove(plantId) {
    setError("");
    try {
      await removePlant(plantId);
      setActivePlants(previous =>
        previous.filter(
          plant => plant.plant_id !== plantId
        )
      );
      setHarvestedPlants(previous =>
        previous.filter(
          plant => plant.plant_id !== plantId
        )
      );
    } catch (err) {
      console.error(err);
      setError("Unable to remove plant.");
      throw err;
    }
  }

  // ==========================================
  // LOGOUT
  // ==========================================

  async function handleLogout() {
    try {
      await logout();
      setPlan(null);
      setPlans([]);
      setActivePlants([]);
      setHarvestedPlants([]);
      navigate("/");
    } catch {
      setError("Unable to sign out.");
    }
  }

  // ==========================================
  // NAVIGATION
  // ==========================================

  function changePage(page) {
    setActive(page);
    // CLEAR NOTIFICATION NAVIGATION PARAMETERS
    if (location.search) {
      navigate("/grower/dashboard", {
        replace: true
      });
    }
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================
  const totalGrowingPlants = activePlants.reduce(
    (sum, plant) =>
      sum + Number(plant.quantity || 0),
    0
  );
  const totalHarvestedYield = harvestedPlants.reduce(
    (sum, plant) =>
      sum + Number(plant.actual_yield_kg || 0),
    0
  );

  // ==========================================
  // EMPTY STATE
  // ==========================================
  function emptyState() {
    return (
      <section className="gn-panel gn-empty">
        <Sprout size={48} />
        <h2>Your garden starts here.</h2>
        <p>
          Generate your first AI farming plan.
        </p>
        <button
          className="gn-primary-btn"
          onClick={() => changePage("planner")}
        >
          Create My Farming Plan
        </button>
      </section>
    );
  }

  // ==========================================
  // DASHBOARD UI
  // ==========================================
  return (
    <div className="gn-dashboard">
      {/* SIDEBAR */}
      <GrowerSidebar
        active={active}
        onNavigate={changePage}
        onLogout={handleLogout}
      />
      {/* MAIN CONTENT */}
      <main className="gn-main">
        {/* HEADER */}
        <GrowerHeader
          name={
            profile?.name ||
            user?.displayName ||
            "Grower"
          }
        />
        {/* Grower notification setup after authentication */}
        {uid && <NotificationTest />}
        {/* ERROR MESSAGE */}
        {error && (
          <div className="gn-error-box" role="alert">
            {error}
            <button onClick={() => setError("")}>
              Dismiss
            </button>
          </div>
        )}
        {/* LOADING STATES */}
        {restoring ? (
          <section className="gn-panel gn-empty">
            <Sprout size={48} />
            <h2>Restoring your garden...</h2>
            <p>Loading your saved garden data.</p>
          </section>
        ) : loading ? (
          <LoadingState />
        ) : openingPlan ? (
          <section className="gn-panel gn-empty">
            <Sprout size={48} />
            <h2>Opening garden plan...</h2>
          </section>
        ) : (
          <>

            {/* ==================================
                OVERVIEW
            ================================== */}
            {active === "overview" && (
              <>
                <GardenBanner
                  onStart={() => changePage("planner")}
                />
                {/* OVERVIEW STATISTICS */}
                <div className="gn-stat-grid gn-overview-stats">
                  {/* SAVED PLANS */}
                  <div className="gn-stat-card">
                    <Layers size={24} />
                    <span>Saved garden plans</span>
                    <strong>{plans.length}</strong>
                  </div>
                  {/* GROWING PLANTS */}
                  <div className="gn-stat-card">
                    <Sprout size={24} />
                    <span>Growing plants</span>
                    <strong>{totalGrowingPlants}</strong>
                  </div>
                  {/* ACTIVE CROP BATCHES */}
                  <div className="gn-stat-card">
                    <Flower2 size={24} />
                    <span>Active crop batches</span>
                    <strong>{activePlants.length}</strong>
                  </div>
                  {/* TOTAL HARVESTED YIELD */}
                  <div className="gn-stat-card">
                    <ShoppingBasket size={24} />
                    <span>Total harvested yield</span>
                    <strong>
                      {totalHarvestedYield.toFixed(2)} kg
                    </strong>
                  </div>
                </div>
                {/* ACTIVE GARDEN */}
                <MyGarden
                  plants={activePlants}
                  onHarvest={handleHarvest}
                  onRemove={handleRemove}
                  onWater={handleWater}
                  onBrowsePlans={() => changePage("plans")}
                />
                {/* SAVED GARDEN PLANS */}
                <GardenPlans
                  plans={plans}
                  activePlants={activePlants}
                  onOpenPlan={openPlan}
                  onCreatePlan={() => changePage("planner")}
                />
                {/* WEATHER INFORMATION */}
                {plan?.weather_analysis && (
                  <WeatherCard
                    data={plan.weather_analysis}
                  />
                )}
              </>
            )}

            {/* ==================================
                AI GARDEN PLANNER
            ================================== */}
            {active === "planner" && (
              <FarmingForm
                onSubmit={generatePlan}
                loading={loading}
              />
            )}

            {/* ==================================
                ALL SAVED GARDEN PLANS
            ================================== */}
            {active === "plans" && (
              <GardenPlans
                plans={plans}
                activePlants={activePlants}
                onOpenPlan={openPlan}
                onCreatePlan={() => changePage("planner")}
              />
            )}

            {/* ==================================
                ACTIVE GARDEN
            ================================== */}
            {active === "garden" && (
              <MyGarden
                plants={activePlants}
                onHarvest={handleHarvest}
                onRemove={handleRemove}
                onWater={handleWater}
                onBrowsePlans={() => changePage("plans")}
                focusPlantId={focusPlantId}
              />
            )}

            {/* ==================================
                WEATHER INFORMATION
            ================================== */}
            {active === "weather" && (
              <LiveWeather
                key={location.key}
                plans={plans}
                preferredCity={forecastCity || ""}
              />
            )}

            {/* ==================================
                AI PLANT HEALTH SCANNER
            ================================== */}
            {active === "disease" && (
              <DiseaseDetection />
            )}

            {/* ==================================
                SELECTED GARDEN PLAN
            ================================== */}
            {active === "results" && (
              plan ? (
                <>
                  <div className="gn-section-heading">
                    <div>
                      <p className="gn-eyebrow">
                        YOUR PERSONALIZED PLAN
                      </p>
                      <h2>
                        {plan.garden_name || "My Garden"}
                      </h2>
                      <p className="gn-muted">
                        {plan.garden_type || "Garden"}
                      </p>
                    </div>
                    <button
                      className="gn-primary-btn"
                      onClick={() => changePage("planner")}
                    >
                      New Analysis
                    </button>
                  </div>
                  {/* SPACE ANALYSIS */}
                  <SpaceAnalysis
                    data={plan.space_analysis}
                  />
                  {/* WEATHER ANALYSIS */}
                  <WeatherCard
                    data={plan.weather_analysis}
                  />
                  {/* CROP RECOMMENDATIONS */}
                  <CropRecommendations
                    crops={plan.crop_recommendations}
                    planId={plan.firebase_plan_id}
                    onAddPlant={handleAddPlant}
                    activePlants={activePlants}
                    timezoneName={
                      plan.weather_analysis?.timezone ||
                      plan.inputs?.timezone
                    }
                  />
                  {/* SMART GARDEN LAYOUT */}
                  <SmartLayout
                    layout={plan.smart_layout}
                  />
                  {/* BUDGET ANALYSIS */}
                  <BudgetAnalysis
                    data={plan.cost_estimation}
                  />
                  {/* YIELD ESTIMATION */}
                  <YieldEstimation
                    data={plan.yield_estimation}
                  />
                  {/* DISCLAIMER */}
                  <p className="gn-muted">
                    {plan.disclaimer}
                  </p>
                </>
              ) : emptyState()
            )}

            {/* ==================================
                MATERIALS AND BUDGET
            ================================== */}
            {active === "materials" && (
              plan ? (
                <>
                  <section className="gn-panel">
                    <h2>
                      {plan.garden_name || "My Garden"}
                    </h2>
                    <p className="gn-muted">
                      Materials and budget for the selected plan.
                    </p>
                  </section>
                  <BudgetAnalysis
                    data={plan.cost_estimation}
                  />
                  <MaterialsList
                    materials={plan.materials_recommendation}
                  />
                </>
              ) : emptyState()
            )}

            {/* ==================================
                GROWING GUIDE
            ================================== */}
            {active === "guide" && (
              plan ? (
                <>
                  <section className="gn-panel">
                    <h2>
                      {plan.garden_name || "My Garden"}
                    </h2>
                    <p className="gn-muted">
                      Cultivation guide for the selected plan.
                    </p>
                  </section>
                  <CultivationGuide
                    guides={plan.cultivation_and_organic_guidance}
                    planId={plan.firebase_plan_id}
                    activePlants={activePlants}
                  />
                </>
              ) : emptyState()
            )}

            {/* ==================================
                HARVEST HISTORY
            ================================== */}
            {active === "harvest" && (
              <HarvestHistory
                plants={harvestedPlants}
              />
            )}
          </>
        )}
        {/* FOOTER */}
        <footer className="gn-footer">
          <Sprout size={17} />
          GreenNova · Small Spaces. Greener Living.
        </footer>
      </main>
    </div>
  );
}
