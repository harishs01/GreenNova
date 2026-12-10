import { useState } from "react";


// ==========================================
// GET DISPLAY PREDICTION
// ==========================================

function getPrediction(scan) {

    if (scan.status === "unsupported_crop") {

        return {

            type: "unsupported",

            label: "Unsupported Crop",

            condition: "Disease model not supported",

            color: "warning"

        };
    }


    if (scan.status === "disease_analysis_failed") {

        return {

            type: "unavailable",

            label: "Analysis Unavailable",

            condition: "Prediction unavailable",

            color: "warning"

        };
    }


    const condition = String(

        scan.disease ||

        scan.candidate_disease ||

        scan.disease_analysis?.candidate_disease ||

        ""

    ).trim();


    if (!condition) {

        return {

            type: "unavailable",

            label: "Analysis Unavailable",

            condition: "No prediction available",

            color: "warning"

        };
    }


    if (condition.toLowerCase() === "healthy") {

        return {

            type: "healthy",

            label: "Predicted Healthy",

            condition: "Healthy",

            color: "healthy"

        };
    }


    return {

        type: "disease",

        label: "Disease Prediction",

        condition: condition,

        color: "danger"

    };
}


// ==========================================
// FORMAT DATE
// ==========================================

const formatDate = (value) => {

    if (!value) return "Date unavailable";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {

        return "Date unavailable";

    }

    return date.toLocaleString("en-IN", {

        day: "numeric",

        month: "short",

        year: "numeric",

        hour: "2-digit",

        minute: "2-digit"

    });
};


// ==========================================
// MAIN COMPONENT
// ==========================================

export default function DiseaseHistory({

    history = [],

    loading,

    error,

    deletingId,

    onView,

    onDelete,

    onRefresh,

    busy = false

}) {

    const [search, setSearch] = useState("");

    const [filter, setFilter] = useState("all");


    // ==========================================
    // SEARCH AND FILTER
    // ==========================================

    const filteredHistory = history.filter(scan => {

        const prediction = getPrediction(scan);

        const text = [

            scan.plant_name,

            scan.scientific_name,

            prediction.condition,

            prediction.label

        ].filter(Boolean).join(" ").toLowerCase();


        const matchesSearch = text.includes(

            search.toLowerCase().trim()

        );


        const matchesFilter =

            filter === "all" ||

            prediction.type === filter;


        return matchesSearch && matchesFilter;

    });


    return (

        <section className="ph-panel">

            {/* HEADER */}

            <div className="ph-history-heading">

                <div className="ph-section-heading">

                    <h2>Plant Health History</h2>

                    <p>

                        View and manage your previous AI predictions.

                    </p>

                </div>

                <button
                    className="ph-button ph-outline-button"
                    onClick={onRefresh}
                    disabled={loading || busy}
                >

                    ↻ Refresh

                </button>

            </div>


            {/* SEARCH AND FILTER */}

            <div className="ph-history-filters">

                <input
                    type="search"
                    placeholder="Search plant or disease..."
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    aria-label="Search plant health reports"
                />

                <select
                    value={filter}
                    onChange={event => setFilter(event.target.value)}
                    aria-label="Filter plant health reports"
                >

                    <option value="all">

                        All Reports

                    </option>

                    <option value="healthy">

                        Healthy Predictions

                    </option>

                    <option value="disease">

                        Disease Predictions

                    </option>

                    <option value="unsupported">

                        Unsupported Crops

                    </option>

                    <option value="unavailable">

                        Analysis Unavailable

                    </option>

                </select>

            </div>


            {/* ERROR */}

            {error && (

                <div className="ph-error" role="alert">

                    {error}

                </div>

            )}


            {/* LOADING */}

            {loading ? (

                <div className="ph-empty-state">

                    <span className="ph-spinner ph-green-spinner" />

                    <p>Loading scan history...</p>

                </div>

            ) : filteredHistory.length === 0 ? (

                <div className="ph-empty-state">

                    <span className="ph-empty-icon">

                        🌱

                    </span>

                    <h3>No Reports Found</h3>

                    <p>

                        {history.length === 0

                            ? "Your plant health scans will appear here."

                            : "No reports match your search."

                        }

                    </p>

                </div>

            ) : (

                <div className="ph-history-list">

                    {filteredHistory.map(scan => {

                        const prediction = getPrediction(scan);

                        const confidence = scan.disease_confidence;


                        return (

                            <article
                                className="ph-history-card"
                                key={scan.scan_id}
                            >

                                {/* PLANT ICON */}

                                <div className="ph-history-plant-icon">

                                    {prediction.type === "disease"

                                        ? "🦠"

                                        : "🌿"

                                    }

                                </div>


                                {/* PLANT DETAILS */}

                                <div className="ph-history-details">

                                    <h3>

                                        {scan.plant_name ||
                                            "Unknown Plant"}

                                    </h3>

                                    <p
                                        style={{
                                            textTransform: "capitalize"
                                        }}
                                    >

                                        {prediction.condition}

                                    </p>

                                    <small>

                                        {formatDate(scan.created_at)}

                                    </small>

                                </div>


                                {/* PREDICTION STATUS */}

                                <div className="ph-history-status">

                                    <span
                                        className={`ph-status-pill ph-status-${prediction.color}`}
                                    >

                                        {prediction.label}

                                    </span>


                                    {confidence != null &&

                                        (
                                            prediction.type === "healthy" ||
                                            prediction.type === "disease"
                                        ) && (

                                            <small>

                                                Model confidence: {

                                                    Number(confidence).toFixed(2)

                                                }%

                                            </small>

                                        )

                                    }

                                </div>


                                {/* ACTION BUTTONS */}

                                <div className="ph-history-actions">

                                    <button
                                        className="ph-view-button"
                                        disabled={busy}
                                        onClick={() => onView(scan)}
                                    >

                                        View

                                    </button>

                                    <button
                                        className="ph-delete-button"
                                        disabled={busy || deletingId !== null}
                                        onClick={() => onDelete(scan.scan_id)}
                                    >

                                        {deletingId === scan.scan_id

                                            ? "Deleting..."

                                            : "Delete"

                                        }

                                    </button>

                                </div>

                            </article>

                        );

                    })}

                </div>

            )}

            <p className="ph-disclaimer">

                All reports represent AI model predictions,
                not confirmed diagnoses.

            </p>

        </section>

    );
}