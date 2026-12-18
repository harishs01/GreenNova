
import {
  useState,
  useEffect,
  useRef
} from "react";

import {
  Sprout,
  Layers,
  CalendarDays
} from "lucide-react";

import PlantCard from "./PlantCard";


export default function MyGarden({
  plants = [],
  onHarvest,
  onRemove,
  onBrowsePlans,
  onWater,
  focusPlantId = null
}) {

  // ==========================================
  // STATES
  // ==========================================

  const [filter, setFilter] = useState("All");

  const [highlightedPlant, setHighlightedPlant] =
    useState(null);

  const focusedPlantRef = useRef(null);

  const focusedPlantExists = plants.some(
    plant => plant.plant_id === focusPlantId
  );


  // ==========================================
  // HANDLE NOTIFICATION PLANT SELECTION
  // ==========================================

  useEffect(() => {

    if (!focusPlantId) {

      setHighlightedPlant(null);

      return;

    }

    // Reset filter to display the selected plant

    setFilter("All");

  }, [focusPlantId]);


  // ==========================================
  // SCROLL TO SELECTED PLANT
  // ==========================================

  useEffect(() => {

    if (!focusPlantId) return;

    if (!focusedPlantExists) return;

    if (filter !== "All") return;

    setHighlightedPlant(focusPlantId);

    const scrollTimer = setTimeout(() => {

      focusedPlantRef.current?.scrollIntoView({

        behavior: "smooth",

        block: "center"

      });

    }, 300);

    const highlightTimer = setTimeout(() => {

      setHighlightedPlant(null);

    }, 5000);

    return () => {

      clearTimeout(scrollTimer);

      clearTimeout(highlightTimer);

    };

  }, [
    focusPlantId,
    focusedPlantExists,
    filter
  ]);


  // ==========================================
  // FILTER GARDEN PLANTS
  // ==========================================

  const filteredPlants =
    filter === "All"

      ? plants

      : plants.filter(
          plant => plant.garden_type === filter
        );


  // ==========================================
  // GARDEN STATISTICS
  // ==========================================

  const totalPlants = plants.reduce(

    (sum, plant) =>
      sum + Number(plant.quantity || 0),

    0

  );


  const totalGardens = new Set(

    plants.map(plant => plant.plan_id)

  ).size;


  const readyPlants = plants.filter(

    plant => plant.days_remaining === 0

  ).length;


  // ==========================================
  // GARDEN UI
  // ==========================================

  return (

    <section className="gn-panel">

      <p className="gn-eyebrow">

        YOUR LIVING GARDEN

      </p>

      <h2>My Active Garden</h2>

      <p className="gn-muted">

        Track all your growing plants across
        multiple gardens.

      </p>


      {/* ==================================
          GARDEN STATISTICS
      ================================== */}

      <div className="gn-stat-grid">


        {/* TOTAL PLANTS */}

        <div className="gn-stat-card">

          <Sprout size={24} />

          <span>Total growing plants</span>

          <strong>{totalPlants}</strong>

        </div>


        {/* ACTIVE GARDENS */}

        <div className="gn-stat-card">

          <Layers size={24} />

          <span>Active garden plans</span>

          <strong>{totalGardens}</strong>

        </div>


        {/* HARVEST READY */}

        <div className="gn-stat-card">

          <CalendarDays size={24} />

          <span>Harvest date reached</span>

          <strong>{readyPlants}</strong>

        </div>

      </div>


      {/* ==================================
          SELECTED PLANT NOT FOUND
      ================================== */}

      {focusPlantId &&
        !focusedPlantExists && (

          <div className="gn-notification-plant-missing">

            The selected plant is no longer
            in your active garden.

          </div>

      )}


      {/* ==================================
          GARDEN FILTERS
      ================================== */}

      <div className="gn-garden-filters">

        {[
          "All",
          "Balcony",
          "Terrace",
          "Backyard",
          "Other",
          "Unspecified"
        ].map(type => (

          <button

            key={type}

            className={`gn-filter-btn ${
              filter === type ? "active" : ""
            }`}

            onClick={() => setFilter(type)}

          >

            {type}

          </button>

        ))}

      </div>


      {/* ==================================
          EMPTY GARDEN
      ================================== */}

      {!plants.length && (

        <div className="gn-empty">

          <Sprout size={48} />

          <h3>Your garden is waiting to grow.</h3>

          <p>

            Select crops from your AI garden plans
            to start growing.

          </p>

          <button

            className="gn-primary-btn"

            onClick={onBrowsePlans}

          >

            Browse Garden Plans

          </button>

        </div>

      )}


      {/* ==================================
          NO FILTERED PLANTS
      ================================== */}

      {plants.length > 0 &&
        filteredPlants.length === 0 && (

          <p className="gn-muted">

            No growing plants in this garden type.

          </p>

      )}


      {/* ==================================
          PLANT CARDS
      ================================== */}

      <div className="gn-garden-grid">

        {filteredPlants.map(plant => (

          <div

            key={plant.plant_id}

            ref={
              plant.plant_id === focusPlantId

                ? focusedPlantRef

                : null
            }

            className={`gn-plant-card-wrapper ${
              highlightedPlant === plant.plant_id

                ? "gn-notification-plant-focus"

                : ""
            }`}

          >

            <PlantCard

              plant={plant}

              onHarvest={onHarvest}

              onRemove={onRemove}

              onWater={onWater}

            />

          </div>

        ))}

      </div>

    </section>

  );

}