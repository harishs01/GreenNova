import {
  Sprout,
  CalendarDays,
  MapPin,
  Maximize,
  ArrowRight,
  Plus,
  Layers
} from "lucide-react";


export default function GardenPlans({
  plans = [],
  activePlants = [],
  onOpenPlan,
  onCreatePlan
}) {

  return (
    <section className="gn-panel">

      <div className="gn-section-heading">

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
          className="gn-primary-btn"
          onClick={onCreatePlan}
        >
          <Plus size={18} />
          New Garden Plan
        </button>

      </div>

      {!plans.length && (

        <div className="gn-empty">

          <Layers size={48} />

          <h3>No garden plans yet</h3>

          <p>Create your first AI garden plan.</p>

        </div>

      )}

      <div className="gn-garden-grid">

        {plans.map(plan => {

          const plants = activePlants.filter(
            plant =>
              plant.plan_id === plan.firebase_plan_id
          );

          return (

            <article
              className="gn-garden-plan-card"
              key={plan.firebase_plan_id}
            >

              <div className="gn-garden-card-icon">
                <Sprout size={32} />
              </div>

              <span className="gn-tag">
                {plan.garden_type || "Garden"}
              </span>

              <h3>
                {plan.garden_name || "My Garden"}
              </h3>

              <div className="gn-garden-detail">

                <MapPin size={17} />

                {plan.inputs?.location || "Unknown location"}

              </div>

              <div className="gn-garden-detail">

                <Maximize size={17} />

                {plan.space_analysis
                  ?.usable_farming_area_sqft ?? 0} sq.ft

              </div>

              <div className="gn-garden-detail">

                <CalendarDays size={17} />

                {plan.created_at
                  ? new Date(
                      plan.created_at
                    ).toLocaleDateString("en-IN")
                  : "Date unavailable"}

              </div>

              <div className="gn-garden-mini-stats">

                <div>

                  <strong>
                    {plan.crop_recommendations?.length || 0}
                  </strong>

                  <span>Recommended crops</span>

                </div>

                <div>

                  <strong>
                    {plants.reduce(
                      (sum, plant) =>
                        sum + Number(plant.quantity || 0),
                      0
                    )}
                  </strong>

                  <span>Growing plants</span>

                </div>

              </div>

              <button
                className="gn-primary-btn"
                onClick={() =>
                  onOpenPlan(plan.firebase_plan_id)
                }
              >

                View Garden Plan

                <ArrowRight size={17} />

              </button>

            </article>

          );

        })}

      </div>

    </section>
  );
}