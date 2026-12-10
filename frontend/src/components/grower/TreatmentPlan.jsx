import { useEffect, useState } from "react";

import {
    Leaf,
    ShieldCheck,
    ClipboardList,
    BookOpen,
    Activity,
    AlertCircle,
    LoaderCircle,
    RefreshCw,
    CalendarDays,
    CheckCircle2,
    Clock,
    Sprout,
    Droplets,
    Info,
    ChevronDown,
    ChevronUp,
    Stethoscope,
    ListChecks
} from "lucide-react";

import {
    generateTreatment,
    regenerateTreatment
} from "../../services/treatmentService";

import "../../styles/grower/treatment-plan.css";


// ==========================================
// PREVENT DUPLICATE API REQUESTS
// ==========================================

const pendingRequests = new Map();

function requestTreatment(scanId, forceRefresh = false) {

    const requestKey = `${scanId}:${forceRefresh}`;

    if (!pendingRequests.has(requestKey)) {

        const request = (

            forceRefresh
                ? regenerateTreatment(scanId)
                : generateTreatment(scanId)

        ).finally(() => {

            pendingRequests.delete(requestKey);

        });

        pendingRequests.set(requestKey, request);

    }

    return pendingRequests.get(requestKey);
}


// ==========================================
// NORMALIZE REPORT ITEMS
// ==========================================

function normalizeItems(items) {

    if (!Array.isArray(items)) {
        return [];
    }

    return items.map(item => {

        if (typeof item === "string") {

            return {
                advice: item,
                source_ids: []
            };

        }

        if (!item || typeof item !== "object") {
            return null;
        }

        return {

            ...item,

            advice:
                item.advice ||
                item.action ||
                item.description ||
                "",

            source_ids: Array.isArray(item.source_ids)
                ? item.source_ids
                : []

        };

    }).filter(item => item && item.advice);
}


// ==========================================
// FORMAT DATE
// ==========================================

function formatDate(value) {

    if (!value) return "Unavailable";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Unavailable";
    }

    return date.toLocaleString("en-IN", {

        dateStyle: "medium",

        timeStyle: "short"

    });
}


// ==========================================
// SOURCE CITATIONS
// ==========================================

function SourceCitations({ sourceIds }) {

    if (!sourceIds?.length) {
        return null;
    }

    return (

        <div className="tp-citations">

            <BookOpen size={13} />

            <span>
                Sources: {sourceIds.join(", ")}
            </span>

        </div>

    );
}


// ==========================================
// REUSABLE CARE SECTION
// ==========================================

function CareSection({

    title,

    description,

    icon,

    items,

    numbered = false,

    variant = ""

}) {

    const adviceItems = normalizeItems(items);

    if (adviceItems.length === 0) {
        return null;
    }

    return (

        <section className={`tp-care-section ${variant}`}>

            <div className="tp-section-heading">

                <div className="tp-section-icon">

                    {icon}

                </div>

                <div>

                    <h3>{title}</h3>

                    {description && (

                        <p>{description}</p>

                    )}

                </div>

            </div>


            <div className="tp-care-list">

                {adviceItems.map((item, index) => (

                    <div
                        className="tp-care-item"
                        key={index}
                    >

                        <div className="tp-care-marker">

                            {numbered

                                ? index + 1

                                : <CheckCircle2 size={19} />

                            }

                        </div>


                        <div className="tp-care-content">

                            <p>{item.advice}</p>

                            <SourceCitations
                                sourceIds={item.source_ids}
                            />

                        </div>

                    </div>

                ))}

            </div>

        </section>

    );
}


// ==========================================
// DAILY CARE SCHEDULE
// ==========================================

function DailyCareSchedule({ items }) {

    const schedule = normalizeItems(items);

    if (!schedule.length) {
        return null;
    }

    return (

        <section className="tp-care-section">

            <div className="tp-section-heading">

                <div className="tp-section-icon">

                    <CalendarDays size={23} />

                </div>

                <div>

                    <h3>Daily Care Schedule</h3>

                    <p>
                        Recommended routine for ongoing plant care.
                    </p>

                </div>

            </div>


            <div className="tp-schedule-grid">

                {schedule.map((item, index) => (

                    <div
                        className="tp-schedule-card"
                        key={index}
                    >

                        <div className="tp-schedule-time">

                            <Clock size={17} />

                            <strong>

                                {item.time || "Routine Care"}

                            </strong>

                        </div>

                        <p>{item.advice}</p>

                        <SourceCitations
                            sourceIds={item.source_ids}
                        />

                    </div>

                ))}

            </div>

        </section>

    );
}


// ==========================================
// EXPANDABLE SECTION
// ==========================================

function ExpandableSection({

    title,

    subtitle,

    icon,

    children,

    defaultOpen = false

}) {

    const [open, setOpen] = useState(defaultOpen);

    return (

        <section className="tp-expandable">

            <button
                type="button"
                className="tp-expandable-button"
                onClick={() => setOpen(previous => !previous)}
                aria-expanded={open}
            >

                <div className="tp-expandable-title">

                    <div className="tp-section-icon">

                        {icon}

                    </div>

                    <div>

                        <h3>{title}</h3>

                        {subtitle && (

                            <p>{subtitle}</p>

                        )}

                    </div>

                </div>


                {open

                    ? <ChevronUp size={21} />

                    : <ChevronDown size={21} />

                }

            </button>


            {open && (

                <div className="tp-expandable-content">

                    {children}

                </div>

            )}

        </section>

    );
}


// ==========================================
// MAIN TREATMENT COMPONENT
// ==========================================

export default function TreatmentPlan({ scanId }) {

    const [report, setReport] = useState(null);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [regenerating, setRegenerating] = useState(false);

    const [requestVersion, setRequestVersion] = useState(0);


    // ======================================
    // LOAD TREATMENT REPORT
    // ======================================

    useEffect(() => {

        if (!scanId) {

            setLoading(false);

            return;

        }

        let active = true;

        setLoading(true);

        setError("");

        setReport(null);


        requestTreatment(scanId)

            .then(data => {

                if (!active) return;

                if (data?.success === false) {

                    throw new Error(
                        data.message ||
                        "Unable to generate treatment."
                    );

                }

                setReport(data);

            })

            .catch(err => {

                if (!active) return;

                const detail = err.response?.data?.detail;

                setError(

                    typeof detail === "string"

                        ? detail

                        : err.message ||
                          "Unable to generate treatment."

                );

            })

            .finally(() => {

                if (active) {

                    setLoading(false);

                }

            });


        return () => {

            active = false;

        };

    }, [scanId, requestVersion]);


    // ======================================
    // REGENERATE TREATMENT REPORT
    // ======================================

    async function handleRegenerate() {

        if (!scanId || regenerating || loading) {
            return;
        }

        setRegenerating(true);

        setError("");

        try {

            const data = await requestTreatment(
                scanId,
                true
            );

            if (data?.success === false) {

                throw new Error(
                    data.message ||
                    "Treatment regeneration failed."
                );

            }

            setReport(data);

        } catch (err) {

            const detail = err.response?.data?.detail;

            setError(

                typeof detail === "string"

                    ? detail

                    : err.message ||
                      "Unable to regenerate treatment."

            );

        } finally {

            setRegenerating(false);

        }

    }


    // ======================================
    // NO SCAN AVAILABLE
    // ======================================

    if (!scanId) {
        return null;
    }


    // ======================================
    // LOADING UI
    // ======================================

    if (loading) {

        return (

            <section className="tp-container">

                <div className="tp-loading">

                    <div className="tp-loading-icon">

                        <LoaderCircle
                            className="tp-spinner"
                            size={42}
                        />

                    </div>

                    <h2>Preparing Your Plant Care Plan</h2>

                    <p>

                        Our AI agent is retrieving agricultural
                        knowledge and generating personalized
                        plant care recommendations.

                    </p>


                    <div className="tp-loading-track">

                        <div />

                    </div>


                    <div className="tp-loading-steps">

                        <span>Knowledge Retrieval</span>

                        <span>AI Reasoning</span>

                        <span>Care Planning</span>

                    </div>

                </div>

            </section>

        );

    }


    // ======================================
    // ERROR UI
    // ======================================

    if (error && !report) {

        return (

            <section className="tp-container">

                <div className="tp-warning">

                    <AlertCircle size={22} />

                    <div>

                        <strong>
                            Treatment generation failed
                        </strong>

                        <p>{error}</p>

                    </div>

                </div>


                <button
                    type="button"
                    className="tp-button"
                    onClick={() =>

                        setRequestVersion(value => value + 1)

                    }
                >

                    <RefreshCw size={17} />

                    Try Again

                </button>

            </section>

        );

    }


    if (!report) {
        return null;
    }


    // ======================================
    // REPORT DATA
    // ======================================

    const rawConfidence = report.prediction_confidence;

    const confidence =

        rawConfidence !== null &&
        rawConfidence !== undefined &&
        Number.isFinite(Number(rawConfidence))

            ? Math.max(
                0,
                Math.min(100, Number(rawConfidence))
            )

            : null;


    const condition = String(

        report.predicted_disease || "Unknown"

    );


    const isHealthy =

        condition.toLowerCase() === "healthy";


    const limitedConfidence =

        report.status === "limited_confidence" ||

        report.care_approach === "precautionary_care" ||

        confidence === null ||

        confidence < 85;


    const careApproach = isHealthy

        ? "Preventive Maintenance"

        : limitedConfidence

            ? "Precautionary Care"

            : "Detailed Management";


    const references = Array.isArray(report.references)

        ? report.references

        : [];


    const limitations = Array.isArray(report.limitations)

        ? report.limitations

        : [];


    const models = Array.isArray(report.models_used)

        ? report.models_used

        : [];


    const immediateActions = normalizeItems(

        report.immediate_actions

    );

    const treatmentSteps = normalizeItems(

        report.treatment_steps

    );

    const dailySchedule = normalizeItems(

        report.daily_care_schedule

    );

    const organicManagement = normalizeItems(

        report.organic_management

    );

    const prevention = normalizeItems(

        report.prevention

    );

    const monitoring = normalizeItems(

        report.monitoring_plan

    );


    const totalActions =

        immediateActions.length +

        treatmentSteps.length +

        dailySchedule.length +

        organicManagement.length +

        prevention.length +

        monitoring.length;


    // ======================================
    // MAIN REPORT UI
    // ======================================

    return (

        <section className="tp-container">

            {/* ==================================
                PROFESSIONAL HEADER
            ================================== */}

            <header className="tp-header">

                <div className="tp-header-main">

                    <div className="tp-header-icon">

                        <Sprout size={32} />

                    </div>

                    <div>

                        <span className="tp-eyebrow">

                            GREENNOVA INTELLIGENCE

                        </span>

                        <h2>AI Plant Recovery Advisor</h2>

                        <p>

                            Evidence-based plant care and
                            disease management

                        </p>

                    </div>

                </div>


                <button
                    type="button"
                    className="tp-regenerate-button"
                    onClick={handleRegenerate}
                    disabled={regenerating}
                >

                    <RefreshCw

                        size={17}

                        className={
                            regenerating
                                ? "tp-spinner"
                                : ""
                        }

                    />

                    {regenerating

                        ? "Regenerating..."

                        : "Regenerate Plan"

                    }

                </button>

            </header>


            {/* ==================================
                REPORT OVERVIEW
            ================================== */}

            <div className="tp-details">

                <div className="tp-detail-card">

                    <Leaf size={21} />

                    <span>Identified Plant</span>

                    <strong>

                        {report.crop_name || "Unknown Plant"}

                    </strong>

                </div>


                <div className="tp-detail-card">

                    <Stethoscope size={21} />

                    <span>Predicted Condition</span>

                    <strong
                        className={
                            isHealthy
                                ? "tp-healthy-text"
                                : "tp-disease-text"
                        }
                    >

                        {condition}

                    </strong>

                </div>


                <div className="tp-detail-card">

                    <Activity size={21} />

                    <span>Model Confidence</span>

                    <strong>

                        {confidence !== null

                            ? `${confidence.toFixed(1)}%`

                            : "Unavailable"

                        }

                    </strong>


                    {confidence !== null && (

                        <div className="tp-confidence-track">

                            <div

                                className={

                                    confidence >= 85

                                        ? "tp-confidence-high"

                                        : "tp-confidence-low"

                                }

                                style={{
                                    width: `${confidence}%`
                                }}

                            />

                        </div>

                    )}

                </div>


                <div className="tp-detail-card">

                    <ShieldCheck size={21} />

                    <span>Recommended Approach</span>

                    <strong>{careApproach}</strong>

                </div>

            </div>


            {/* ==================================
                AI ASSESSMENT
            ================================== */}

            <div className="tp-summary">

                <div className="tp-summary-heading">

                    <Info size={21} />

                    <h3>AI Health Assessment</h3>

                </div>

                <p>

                    {report.summary ||
                        "Plant care assessment is unavailable."}

                </p>

            </div>


            {/* ==================================
                CONFIDENCE NOTICE
            ================================== */}

            {limitedConfidence && (

                <div className="tp-warning">

                    <AlertCircle size={21} />

                    <div>

                        <strong>
                            Precautionary care recommended
                        </strong>

                        <p>

                            The predicted condition is not a
                            confirmed diagnosis. Follow only
                            the low-risk, evidence-supported
                            care recommendations provided below.

                        </p>

                    </div>

                </div>

            )}


            {error && (

                <div className="tp-warning">

                    <AlertCircle size={20} />

                    <p>{error}</p>

                </div>

            )}


            {/* ==================================
                CARE PLAN OVERVIEW
            ================================== */}

            <div className="tp-plan-overview">

                <div>

                    <h2>Your Plant Care Plan</h2>

                    <p>

                        Practical recommendations generated
                        from agricultural knowledge.

                    </p>

                </div>

                <div className="tp-action-count">

                    <ListChecks size={20} />

                    {totalActions} Recommendations

                </div>

            </div>


            {/* ==================================
                NO ACTIONABLE GUIDANCE
            ================================== */}

            {totalActions === 0 && (

                <div className="tp-empty">

                    <ClipboardList size={38} />

                    <h3>No actionable guidance available</h3>

                    <p>

                        The current report does not contain
                        evidence-supported care instructions.
                        Regenerate the plan to request an
                        updated assessment.

                    </p>

                    <button
                        type="button"
                        className="tp-button"
                        onClick={handleRegenerate}
                        disabled={regenerating}
                    >

                        <RefreshCw size={16} />

                        Regenerate Care Plan

                    </button>

                </div>

            )}


            {/* ==================================
                IMMEDIATE ACTIONS
            ================================== */}

            <CareSection

                title="Immediate Actions"

                description="What you can safely do now."

                icon={<ClipboardList size={23} />}

                items={immediateActions}

                numbered={true}

                variant="tp-priority-section"

            />


            {/* ==================================
                STEP-BY-STEP TREATMENT
            ================================== */}

            <CareSection

                title="Step-by-Step Plant Management"

                description="Practical instructions for managing the predicted condition."

                icon={<ListChecks size={23} />}

                items={treatmentSteps}

                numbered={true}

            />


            {/* ==================================
                DAILY CARE SCHEDULE
            ================================== */}

            <DailyCareSchedule
                items={dailySchedule}
            />


            {/* ==================================
                NON-CHEMICAL MANAGEMENT
            ================================== */}

            <CareSection

                title="Non-Chemical Management"

                description="Evidence-supported cultural and preventive care."

                icon={<Droplets size={23} />}

                items={organicManagement}

            />


            {/* ==================================
                PREVENTION AND MONITORING
            ================================== */}

            <div className="tp-grid">

                <CareSection

                    title="Prevention Strategy"

                    description="Reduce future disease risk."

                    icon={<ShieldCheck size={23} />}

                    items={prevention}

                />


                <CareSection

                    title="Recovery Monitoring"

                    description="Observe changes in plant health."

                    icon={<Activity size={23} />}

                    items={monitoring}

                />

            </div>


            {/* ==================================
                DISEASE INFORMATION
            ================================== */}

            <ExpandableSection

                title="Understand the Predicted Condition"

                subtitle="Possible causes and disease symptoms"

                icon={<Stethoscope size={22} />}

            >

                <div className="tp-grid">

                    <CareSection

                        title="Possible Causes"

                        icon={<AlertCircle size={21} />}

                        items={report.possible_causes}

                    />


                    <CareSection

                        title="Disease Symptoms"

                        icon={<Activity size={21} />}

                        items={report.symptoms}

                    />

                </div>

            </ExpandableSection>


            {/* ==================================
                SCIENTIFIC REFERENCES
            ================================== */}

            {references.length > 0 && (

                <ExpandableSection

                    title="Scientific References"

                    subtitle={`${references.length} retrieved agricultural evidence sources`}

                    icon={<BookOpen size={22} />}

                >

                    <div className="tp-reference-list">

                        {references.map((source, index) => (

                            <div
                                className="tp-reference"
                                key={source.source_id || index}
                            >

                                <div className="tp-source-number">

                                    {source.source_id || index + 1}

                                </div>

                                <div>

                                    <strong>

                                        {String(
                                            source.document ||
                                            source.source ||
                                            "Agricultural reference"
                                        )

                                            .replace(/_/g, " ")

                                            .replace(/\.pdf$/i, "")

                                        }

                                    </strong>

                                    <p>

                                        PDF Page: {

                                            source.page ??
                                            "Unavailable"

                                        }

                                    </p>

                                </div>

                            </div>

                        ))}

                    </div>

                </ExpandableSection>

            )}


            {/* ==================================
                IMPORTANT LIMITATIONS
            ================================== */}

            {limitations.length > 0 && (

                <ExpandableSection

                    title="Important Information"

                    subtitle="Model limitations and treatment precautions"

                    icon={<Info size={22} />}

                >

                    <div className="tp-limitations">

                        {limitations.map((item, index) => (

                            <div
                                className="tp-limitation-item"
                                key={index}
                            >

                                <Info size={17} />

                                <p>

                                    {typeof item === "string"

                                        ? item

                                        : item?.advice ||
                                          item?.description ||
                                          "Additional limitation"

                                    }

                                </p>

                            </div>

                        ))}

                    </div>

                </ExpandableSection>

            )}


            {/* ==================================
                AI TECHNOLOGIES
            ================================== */}

            {models.length > 0 && (

                <div className="tp-models">

                    <h4>AI Technologies Used</h4>

                    <div className="tp-model-tags">

                        {models.map((model, index) => (

                            <span key={index}>

                                {model}

                            </span>

                        ))}

                    </div>

                </div>

            )}


            {/* ==================================
                REPORT FOOTER
            ================================== */}

            <footer className="tp-footer">

                <p className="tp-disclaimer">

                    {report.disclaimer ||

                        "AI-generated agricultural guidance. " +
                        "The predicted condition is not a confirmed diagnosis."

                    }

                </p>


                <div className="tp-footer-row">

                    <span className="tp-generated-date">

                        <Clock size={15} />

                        Generated: {

                            formatDate(report.generated_at)

                        }

                    </span>


                    {report.cached || report.saved ? (

                        <span className="tp-saved">

                            <CheckCircle2 size={17} />

                            {report.cached

                                ? "Saved Report Loaded"

                                : "Saved to Treatment History"

                            }

                        </span>

                    ) : (

                        <span className="tp-unsaved">

                            <AlertCircle size={17} />

                            Storage not confirmed

                        </span>

                    )}

                </div>

            </footer>

        </section>

    );

}