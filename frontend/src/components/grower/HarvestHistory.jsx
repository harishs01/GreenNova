import {
  ShoppingBasket,
  CheckCircle,
  CalendarDays,
  Sprout
} from "lucide-react";


export default function HarvestHistory({
  plants = []
}) {

  const totalYield = plants.reduce(
    (sum, plant) =>
      sum + Number(plant.actual_yield_kg || 0),
    0
  );

  const totalPlants = plants.reduce(
    (sum, plant) =>
      sum + Number(plant.quantity || 0),
    0
  );


  return (

    <section className="gn-panel">

      <p className="gn-eyebrow">
        CELEBRATE YOUR HARVEST
      </p>

      <h2>Harvest History</h2>

      <p className="gn-muted">
        Explore your completed growing journeys.
      </p>

      <div className="gn-stat-grid">

        <div className="gn-stat-card">

          <CheckCircle size={24} />

          <span>Completed harvests</span>

          <strong>{plants.length}</strong>

        </div>

        <div className="gn-stat-card">

          <Sprout size={24} />

          <span>Harvested plants</span>

          <strong>{totalPlants}</strong>

        </div>

        <div className="gn-stat-card">

          <ShoppingBasket size={24} />

          <span>Total harvested yield</span>

          <strong>{totalYield.toFixed(2)} kg</strong>

        </div>

      </div>

      {!plants.length && (

        <div className="gn-empty">

          <ShoppingBasket size={48} />

          <h3>No harvests yet</h3>

          <p>
            Your completed harvests will appear here.
          </p>

        </div>

      )}

      <div className="gn-garden-grid">

        {plants.map(plant => (

          <article
            className="gn-harvest-card"
            key={plant.plant_id}
          >

            <CheckCircle size={30} />

            <span className="gn-tag">
              Harvested
            </span>

            <h3>{plant.crop_name}</h3>

            <p>
              {plant.garden_name} · {plant.garden_type}
            </p>

            <p>
              Quantity: {plant.quantity} plants
            </p>

            <div className="gn-garden-detail">

              <CalendarDays size={17} />

              Planted: {plant.planted_at}

            </div>

            <div className="gn-garden-detail">

              <CalendarDays size={17} />

              Harvested:{" "}

              {plant.harvested_at
                ? new Date(
                    plant.harvested_at
                  ).toLocaleDateString("en-IN")
                : "Unknown"}

            </div>

            <div className="gn-harvest-yield">

              <ShoppingBasket size={24} />

              <strong>
                {Number(
                  plant.actual_yield_kg || 0
                ).toFixed(2)} kg
              </strong>

              <span>Actual yield</span>

            </div>

          </article>

        ))}

      </div>

    </section>

  );
}