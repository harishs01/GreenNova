
import {
  Sprout,
  CalendarDays,
  MapPin,
  Maximize,
  ArrowRight,
  Plus,
  Layers,
  Leaf
} from "lucide-react";

import "../../styles/grower/garden-plans.css";


export default function GardenPlans({
  plans = [],
  activePlants = [],
  onOpenPlan,
  onCreatePlan
}) {

  return (

    <section className="gn-panel gn-saved-plans">


      {/* ==================================
          SECTION HEADING
      ================================== */}

      <div className="gn-saved-plans-heading">

        <div>

          <p className="gn-eyebrow">

            YOUR GARDEN COLLECTION

          </p>

          <h2>Saved Garden Plans</h2>

          <p className="gn-muted">

            Manage all your personalized farming plans.

          </p>

        </div>

        <button

          type="button"

          className="gn-primary-btn gn-new-plan-btn"

          onClick={onCreatePlan}

        >

          <Plus size={18} />

          New Garden Plan

        </button>

      </div>


      {/* ==================================
          EMPTY STATE
      ================================== */}

      {!plans.length && (

        <div className="gn-saved-plans-empty">

          <div className="gn-saved-empty-icon">

            <Layers size={36} />

          </div>

          <h3>No garden plans yet</h3>

          <p>Create your first AI garden plan.</p>

          <button

            type="button"

            className="gn-primary-btn"

            onClick={onCreatePlan}

          >

            <Plus size={17} />

            Create Garden Plan

          </button>

        </div>

      )}


      {/* ==================================
          SAVED GARDEN PLANS GRID
      ================================== */}

      {plans.length > 0 && (

        <div className="gn-saved-plans-grid">

          {plans.map(plan => {


            // Find plants belonging to this garden

            const plants = activePlants.filter(

              plant =>
                plant.plan_id === plan.firebase_plan_id

            );


            // Calculate total growing plants

            const growingPlants = plants.reduce(

              (sum, plant) =>
                sum + Number(plant.quantity || 0),

              0

            );


            // Calculate recommended crops

            const recommendedCrops =
              plan.crop_recommendations?.length || 0;


            // Format garden location

            const gardenLocation = [

              plan.inputs?.location ||
              plan.weather_analysis?.city ||
              "Unknown location",

              plan.inputs?.state,

              plan.inputs?.country

            ]
              .filter(Boolean)
              .join(", ");


            // Format garden area

            const gardenArea = Number(

              plan.space_analysis
                ?.usable_farming_area_sqft ?? 0

            ).toLocaleString("en-IN", {

              maximumFractionDigits: 2

            });


            // Format creation date

            const createdDate = plan.created_at

              ? new Date(
                  plan.created_at
                ).toLocaleDateString("en-IN", {

                  day: "numeric",

                  month: "short",

                  year: "numeric"

                })

              : "Date unavailable";


            return (

              <article

                className="gn-saved-plan-card"

                key={plan.firebase_plan_id}

              >


                {/* ==========================
                    CARD HEADER
                ========================== */}

                <div className="gn-saved-plan-header">

                  <div className="gn-saved-plan-icon">

                    <Sprout size={27} />

                  </div>

                  <span className="gn-saved-plan-type">

                    {plan.garden_type || "Garden"}

                  </span>

                </div>


                {/* ==========================
                    GARDEN NAME
                ========================== */}

                <h3 className="gn-saved-plan-name">

                  {plan.garden_name || "My Garden"}

                </h3>


                {/* ==========================
                    GARDEN INFORMATION
                ========================== */}

                <div className="gn-saved-plan-details">


                  <div className="gn-saved-plan-detail">

                    <MapPin size={17} />

                    <span>{gardenLocation}</span>

                  </div>


                  <div className="gn-saved-plan-detail">

                    <Maximize size={17} />

                    <span>{gardenArea} sq.ft</span>

                  </div>


                  <div className="gn-saved-plan-detail">

                    <CalendarDays size={17} />

                    <span>{createdDate}</span>

                  </div>

                </div>


                {/* ==========================
                    DIVIDER
                ========================== */}

                <div className="gn-saved-plan-divider" />


                {/* ==========================
                    GARDEN STATISTICS
                ========================== */}

                <div className="gn-saved-plan-stats">


                  <div className="gn-saved-plan-stat">

                    <Leaf size={19} />

                    <strong>

                      {recommendedCrops}

                    </strong>

                    <span>Recommended crops</span>

                  </div>


                  <div className="gn-saved-plan-stat">

                    <Sprout size={19} />

                    <strong>

                      {growingPlants}

                    </strong>

                    <span>Growing plants</span>

                  </div>

                </div>


                {/* ==========================
                    OPEN GARDEN PLAN
                ========================== */}

                <button

                  type="button"

                  className="gn-saved-plan-view-btn"

                  onClick={() =>
                    onOpenPlan(plan.firebase_plan_id)
                  }

                >

                  <span>View Garden Plan</span>

                  <ArrowRight size={17} />

                </button>

              </article>

            );

          })}

        </div>

      )}

    </section>

  );

}
