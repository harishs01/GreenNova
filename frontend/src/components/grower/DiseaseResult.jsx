import TreatmentPlan from "./TreatmentPlan";


// ==========================================
// CONFIDENCE BAR
// ==========================================

function ConfidenceBar({ label, value }) {

    const valid =
        value !== null &&
        value !== undefined &&
        Number.isFinite(Number(value));

    const score = valid
        ? Math.max(0, Math.min(100, Number(value)))
        : 0;

    const color =
        score >= 85
            ? "healthy"
            : score >= 60
                ? "warning"
                : "danger";

    return (

        <div className="ph-confidence">

            <div className="ph-confidence-label">

                <span>{label}</span>

                <strong>
                    {valid
                        ? `${score.toFixed(2)}%`
                        : "Unavailable"
                    }
                </strong>

            </div>

            <div
                className="ph-confidence-track"
                role="progressbar"
                aria-label={label}
                aria-valuenow={valid ? score : undefined}
                aria-valuemin={0}
                aria-valuemax={100}
            >

                <div
                    className={`ph-confidence-fill ph-fill-${color}`}
                    style={{ width: `${score}%` }}
                />

            </div>

        </div>

    );
}


// ==========================================
// DISEASE RESULT COMPONENT
// ==========================================

export default function DiseaseResult({
    result,
    imagePreview
}) {

    if (!result) return null;


    const identification = result.identification || {};

    const diseaseAnalysis = result.disease_analysis || {};

    const predictions = diseaseAnalysis.top_predictions || [];


    // ==========================================
    // GET MODEL PREDICTION
    // ==========================================

    const unsupported =
        result.status === "unsupported_crop";

    const failed =
        result.status === "disease_analysis_failed";


    const condition = String(

        result.disease ||

        result.candidate_disease ||

        diseaseAnalysis.candidate_disease ||

        ""

    ).trim();


    const hasPrediction =

        !unsupported &&
        !failed &&
        condition !== "";


    const isHealthy =

        hasPrediction &&
        condition.toLowerCase() === "healthy";


    // ==========================================
    // TREATMENT AVAILABILITY
    // ==========================================

    const canGenerateTreatment =

        hasPrediction &&
        Boolean(result.scan_id) &&
        result.saved !== false;


    // ==========================================
    // DISPLAY STATUS
    // ==========================================

    let statusLabel = "Analysis Unavailable";

    let statusColor = "warning";

    let statusIcon = "🌱";

    let description =
        "No plant health prediction is available.";


    if (unsupported) {

        statusLabel = "Disease Model Not Supported";

        statusColor = "warning";

        statusIcon = "ℹ️";

        description =
            "Plant identification is available, but this crop is not supported by the disease model.";

    } else if (failed) {

        statusLabel = "Analysis Unavailable";

        statusIcon = "⚠️";

        description =
            "The disease model could not complete the analysis.";

    } else if (isHealthy) {

        statusLabel = "Predicted Healthy";

        statusColor = "healthy";

        statusIcon = "🌿";

        description =
            "The AI model predicts a healthy plant condition.";

    } else if (hasPrediction) {

        statusLabel = "Disease Prediction";

        statusColor = "danger";

        statusIcon = "🦠";

        description =
            "The AI model predicts a possible plant disease.";

    }


    // ==========================================
    // MODELS USED
    // ==========================================

    const modelsUsed = Array.isArray(result.models_used)

        ? result.models_used

        : [];


    // ==========================================
    // MODEL LIMITATIONS
    // ==========================================

    const modelLimitations = [];


    if (hasPrediction && result.crop_match === false) {

        modelLimitations.push(
            "The plant identification and disease model predicted different crops."
        );

    }


    if (hasPrediction && result.leaf_detected === false) {

        modelLimitations.push(
            "A leaf was not reliably detected in this image."
        );

    }


    if (
        hasPrediction &&
        result.scientific_name?.toLowerCase() === "capsicum annuum"
    ) {

        modelLimitations.push(
            "The disease model is trained on bell pepper. Other pepper varieties are not validated."
        );

    }


    // ==========================================
    // FRONTEND UI
    // ==========================================

    return (

        <>

            <section className="ph-panel ph-result-panel">

                {/* REPORT HEADER */}

                <div className="ph-section-heading">

                    <h2>AI Plant Health Report</h2>

                    <p>
                        Automatic plant identification and
                        disease prediction results.
                    </p>

                </div>


                {/* PREDICTION STATUS */}

                <div
                    className={`ph-health-banner ph-status-${statusColor}`}
                >

                    <span className="ph-health-icon">

                        {statusIcon}

                    </span>

                    <div>

                        <h3>{statusLabel}</h3>

                        <p>{description}</p>

                    </div>

                </div>


                {/* PLANT INFORMATION */}

                <div className="ph-result-overview">

                    {imagePreview && (

                        <img
                            src={imagePreview}
                            alt="Analyzed plant"
                            className="ph-result-image"
                        />

                    )}

                    <div className="ph-plant-details">

                        <span className="ph-eyebrow">

                            IDENTIFIED PLANT

                        </span>

                        <h2>

                            {result.plant_name || "Unknown Plant"}

                        </h2>

                        <i>

                            {result.scientific_name ||
                                "Species unavailable"}

                        </i>

                        <p>

                            Family: {identification.family || "Unknown"}

                        </p>

                        <p>

                            Model predicted crop: {

                                result.predicted_crop || "Unavailable"

                            }

                        </p>

                    </div>

                </div>


                {/* PREDICTED CONDITION */}

                <div className="ph-disease-box">

                    <span>

                        AI Predicted Plant Condition

                    </span>

                    <h2
                        style={{

                            color: isHealthy

                                ? "#26733b"

                                : hasPrediction

                                    ? "#ad4338"

                                    : "#91671c"

                        }}
                    >

                        {hasPrediction

                            ? condition

                            : unsupported

                                ? "Unsupported Crop"

                                : "Prediction Unavailable"

                        }

                    </h2>

                    {hasPrediction && (

                        <p>

                            {isHealthy

                                ? "Healthy is the model's predicted condition."

                                : "This is the most likely disease class according to the model."

                            }

                        </p>

                    )}

                </div>


                {/* CONFIDENCE SCORES */}

                <div className="ph-confidence-grid">

                    <ConfidenceBar
                        label="Plant Identification Score"
                        value={result.identification_confidence}
                    />

                    {hasPrediction && (

                        <ConfidenceBar
                            label="Disease Model Confidence"
                            value={
                                result.disease_confidence ??
                                diseaseAnalysis.confidence
                            }
                        />

                    )}

                </div>


                {/* TOP MODEL PREDICTIONS */}

                {hasPrediction && predictions.length > 0 && (

                    <div className="ph-predictions">

                        <h3>Top AI Predictions</h3>

                        <p className="ph-muted">

                            Alternative predictions generated by
                            the disease detection model.

                        </p>

                        {predictions.map((item, index) => (

                            <div
                                className="ph-prediction-row"
                                key={`${item.class_name || "prediction"}-${index}`}
                            >

                                <div className="ph-prediction-rank">

                                    {index + 1}

                                </div>

                                <div className="ph-prediction-name">

                                    <strong>

                                        {item.disease ||
                                            item.class_name ||
                                            "Unknown"}

                                    </strong>

                                    <small>

                                        {item.crop || ""}

                                    </small>

                                </div>

                                <span className="ph-prediction-score">

                                    {item.confidence != null

                                        ? `${item.confidence}%`

                                        : "Unavailable"

                                    }

                                </span>

                            </div>

                        ))}

                    </div>

                )}


                {/* MODEL LIMITATIONS */}

                {modelLimitations.length > 0 && (

                    <div className="ph-warning-box">

                        <h3>Model Limitations</h3>

                        <ul>

                            {modelLimitations.map((item, index) => (

                                <li key={index}>

                                    {item}

                                </li>

                            ))}

                        </ul>

                    </div>

                )}


                {/* MODELS USED */}

                <div className="ph-model-info">

                    <h3>AI Models Used</h3>

                    <div className="ph-tech-tags">

                        {modelsUsed.map((model, index) => (

                            <span key={index}>

                                {model}

                            </span>

                        ))}

                    </div>

                </div>


                {/* FIREBASE STORAGE STATUS */}

                {result.saved === false ? (

                    <div className="ph-warning-box">

                        {result.storage_warning ||
                            "Report could not be saved."}

                    </div>

                ) : result.scan_id && (

                    <div className="ph-saved-message">

                        ✓ Report saved to your scan history

                    </div>

                )}


                {/* DISCLAIMER */}

                <p className="ph-disclaimer">

                    AI-generated prediction, not a confirmed diagnosis.
                    Model confidence does not guarantee accuracy.

                </p>

            </section>


            {/* ========================================== */}
            {/* AUTOMATIC AI TREATMENT INTEGRATION         */}
            {/* ========================================== */}

            {canGenerateTreatment && (

                <TreatmentPlan
                    key={result.scan_id}
                    scanId={result.scan_id}
                />

            )}


            {/* TREATMENT UNAVAILABLE - SCAN NOT SAVED */}

            {hasPrediction && !canGenerateTreatment && (

                <section className="ph-panel">

                    <div className="ph-section-heading">

                        <h2>AI Plant Treatment Plan</h2>

                    </div>

                    <div className="ph-warning-box">

                        Treatment generation requires a saved
                        plant health report. Please scan the
                        plant again if the report was not saved.

                    </div>

                </section>

            )}

        </>

    );
}