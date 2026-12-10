import { useState, useEffect, useRef } from "react";

import {
    analyzePlantDisease,
    getDiseaseHistory,
    deleteDiseaseReport
} from "../../services/diseaseService";

import DiseaseResult from "./DiseaseResult";
import DiseaseHistory from "./DiseaseHistory";
import TreatmentHistory from "./TreatmentHistory";

import "../../styles/grower/disease-detection.css";


// ==========================================
// IMAGE CONFIGURATION
// ==========================================

const MAX_SIZE = 10 * 1024 * 1024;

const ALLOWED_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp"
];


// ==========================================
// GET DISPLAY CONDITION
// ==========================================

function getCondition(scan) {

    if (
        scan.status === "unsupported_crop" ||
        scan.status === "disease_analysis_failed"
    ) {
        return "";
    }

    return String(
        scan.disease ||
        scan.candidate_disease ||
        scan.disease_analysis?.candidate_disease ||
        ""
    ).trim();
}


// ==========================================
// DISEASE DETECTION COMPONENT
// ==========================================

export default function DiseaseDetection() {

    const [image, setImage] = useState(null);
    const [preview, setPreview] = useState(null);

    const [result, setResult] = useState(null);
    const [history, setHistory] = useState([]);

    const [loading, setLoading] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(true);

    const [error, setError] = useState("");
    const [historyError, setHistoryError] = useState("");

    const [dragging, setDragging] = useState(false);
    const [deletingId, setDeletingId] = useState(null);

    const [historyTab, setHistoryTab] = useState("disease");

    const fileInput = useRef(null);
    const resultRef = useRef(null);


    // ==========================================
    // LOAD SCAN HISTORY
    // ==========================================

    const loadHistory = async () => {

        setHistoryLoading(true);
        setHistoryError("");

        try {

            const data = await getDiseaseHistory();

            setHistory(data.scans || []);

        } catch (err) {

            console.error(err);

            setHistoryError(
                "Unable to load scan history."
            );

        } finally {

            setHistoryLoading(false);

        }
    };


    useEffect(() => {

        loadHistory();

    }, []);


    // ==========================================
    // IMAGE PREVIEW
    // ==========================================

    useEffect(() => {

        if (!image) {

            setPreview(null);

            return;
        }

        const url = URL.createObjectURL(image);

        setPreview(url);

        return () => URL.revokeObjectURL(url);

    }, [image]);


    // ==========================================
    // VALIDATE IMAGE
    // ==========================================

    const selectImage = (file) => {

        if (!file || loading) return;

        setError("");

        if (!ALLOWED_TYPES.includes(file.type)) {

            setError(
                "Please upload a JPG, PNG or WEBP image."
            );

            return;
        }

        if (file.size > MAX_SIZE) {

            setError(
                "Image size must not exceed 10 MB."
            );

            return;
        }

        if (file.size === 0) {

            setError("Selected image is empty.");

            return;
        }

        setImage(file);
        setResult(null);
    };


    // ==========================================
    // DRAG AND DROP
    // ==========================================

    const handleDrop = (event) => {

        event.preventDefault();

        setDragging(false);

        selectImage(event.dataTransfer.files[0]);
    };


    // ==========================================
    // REMOVE IMAGE
    // ==========================================

    const removeImage = () => {

        if (loading) return;

        setImage(null);
        setPreview(null);
        setResult(null);
        setError("");

        if (fileInput.current) {

            fileInput.current.value = "";

        }
    };


    // ==========================================
    // ANALYZE PLANT
    // ==========================================

    const handleAnalyze = async () => {

        if (!image || loading) return;

        setLoading(true);
        setError("");
        setResult(null);

        try {

            // Call existing disease detection API

            const data = await analyzePlantDisease(image);


            // Store disease prediction result

            setResult(data);


            // Switch to disease history

            setHistoryTab("disease");


            // DiseaseResult automatically generates
            // treatment using data.scan_id.
            // No duplicate treatment API call here.


            // Refresh disease scan history

            await loadHistory();


            // Scroll to prediction result

            requestAnimationFrame(() => {

                resultRef.current?.scrollIntoView({

                    behavior: "smooth",
                    block: "start"

                });

            });

        } catch (err) {

            const detail = err.response?.data?.detail;

            const message =

                typeof detail === "string"

                    ? detail

                    : detail?.message ||
                      err.message ||
                      "Plant analysis failed.";

            setError(message);

        } finally {

            setLoading(false);

        }
    };


    // ==========================================
    // DELETE DISEASE SCAN
    // ==========================================

    const handleDelete = async (scanId) => {

        if (deletingId || loading) return;

        const confirmed = window.confirm(
            "Delete this plant health report? " +
            "Saved treatment reports can be deleted separately."
        );

        if (!confirmed) return;

        setDeletingId(scanId);
        setHistoryError("");

        try {

            await deleteDiseaseReport(scanId);

            setHistory(previous =>

                previous.filter(
                    scan => scan.scan_id !== scanId
                )

            );

            if (result?.scan_id === scanId) {

                setResult(null);

            }

        } catch (err) {

            console.error(err);

            setHistoryError(
                "Unable to delete the scan report."
            );

        } finally {

            setDeletingId(null);

        }
    };


    // ==========================================
    // VIEW SAVED DISEASE REPORT
    // ==========================================

    const handleView = (scan) => {

        if (loading) return;

        setImage(null);
        setPreview(null);
        setResult(scan);
        setError("");

        if (fileInput.current) {

            fileInput.current.value = "";

        }

        requestAnimationFrame(() => {

            resultRef.current?.scrollIntoView({

                behavior: "smooth",
                block: "start"

            });

        });
    };


    // ==========================================
    // DASHBOARD STATISTICS
    // ==========================================

    const healthyCount = history.filter(scan =>

        getCondition(scan).toLowerCase() === "healthy"

    ).length;


    const diseaseCount = history.filter(scan => {

        const condition = getCondition(scan);

        return (

            condition !== "" &&
            condition.toLowerCase() !== "healthy"

        );

    }).length;


    const unavailableCount =

        history.length - healthyCount - diseaseCount;


    // ==========================================
    // FRONTEND UI
    // ==========================================

    return (

        <div className="ph-page">

            {/* ================================== */}
            {/* HEADER                             */}
            {/* ================================== */}

            <section className="ph-header">

                <span className="ph-eyebrow">

                    GREENNOVA INTELLIGENCE

                </span>

                <h1 style={{ color: "#ffffff" }}>

                    AI Plant Health Scanner

                </h1>

                <p>

                    Automatically identify plants, detect
                    possible diseases and receive AI-powered
                    treatment recommendations.

                </p>

                <div className="ph-tech-tags">

                    <span>PlantNet AI</span>

                    <span>EfficientNetB0</span>

                    <span>Automatic Detection</span>

                    <span>Hybrid RAG</span>

                    <span>Gemini AI</span>

                    <span>Smart Treatment Agent</span>

                </div>

            </section>


            {/* ================================== */}
            {/* STATISTICS                         */}
            {/* ================================== */}

            <div className="ph-stats-grid">

                <div className="ph-stat-card">

                    <span className="ph-stat-icon">🔬</span>

                    <strong>{history.length}</strong>

                    <p>Total Scans</p>

                </div>

                <div className="ph-stat-card">

                    <span className="ph-stat-icon">🌿</span>

                    <strong>{healthyCount}</strong>

                    <p>Healthy Predictions</p>

                </div>

                <div className="ph-stat-card ph-stat-danger">

                    <span className="ph-stat-icon">🦠</span>

                    <strong>{diseaseCount}</strong>

                    <p>Disease Predictions</p>

                </div>

                <div className="ph-stat-card ph-stat-warning">

                    <span className="ph-stat-icon">🌱</span>

                    <strong>{unavailableCount}</strong>

                    <p>Analysis Unavailable</p>

                </div>

            </div>


            {/* ================================== */}
            {/* IMAGE UPLOAD                       */}
            {/* ================================== */}

            <section className="ph-panel">

                <div className="ph-section-heading">

                    <h2>Scan Your Plant</h2>

                    <p>

                        Upload a clear photograph of your
                        plant leaf to receive an AI health
                        assessment and available treatment guidance.

                    </p>

                </div>


                <input
                    ref={fileInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    disabled={loading}
                    onChange={event => {

                        selectImage(event.target.files[0]);

                        event.target.value = "";

                    }}
                />


                {!image ? (

                    <div
                        className={`ph-upload-zone ${
                            dragging ? "ph-dragging" : ""
                        }`}

                        onDragOver={event => {

                            event.preventDefault();

                            if (!loading) {
                                setDragging(true);
                            }

                        }}

                        onDragLeave={() => setDragging(false)}

                        onDrop={handleDrop}
                    >

                        <div className="ph-upload-icon">

                            📷

                        </div>

                        <h3>Upload Plant Image</h3>

                        <p>

                            Drag and drop your image here

                        </p>

                        <button
                            className="ph-button"
                            disabled={loading}
                            onClick={() => fileInput.current?.click()}
                        >

                            Browse Image

                        </button>

                        <small>

                            JPG, PNG, WEBP · Maximum 10 MB

                        </small>

                    </div>

                ) : (

                    <div className="ph-preview-container">

                        <img
                            src={preview}
                            alt="Selected plant"
                            className="ph-preview-image"
                        />

                        <div className="ph-preview-info">

                            <h3>Image Ready for Analysis</h3>

                            <p className="ph-filename">

                                {image.name}

                            </p>

                            <p>

                                {(image.size / 1024 / 1024).toFixed(2)} MB

                            </p>

                            <button
                                className="ph-button ph-outline-button"
                                onClick={removeImage}
                                disabled={loading}
                            >

                                Remove Image

                            </button>

                        </div>

                    </div>

                )}


                {/* ERROR MESSAGE */}

                {error && (

                    <div className="ph-error" role="alert">

                        {error}

                    </div>

                )}


                {/* ANALYZE BUTTON */}

                <button
                    className="ph-button ph-analyze-button"
                    disabled={!image || loading}
                    onClick={handleAnalyze}
                >

                    {loading ? (

                        <>

                            <span className="ph-spinner" />

                            Analyzing Plant Health...

                        </>

                    ) : (

                        "🔬 Analyze Plant Health"

                    )}

                </button>


                {/* LOADING STATE */}

                {loading && (

                    <div className="ph-loading-info" role="status">

                        <div className="ph-loading-track">

                            <div />

                        </div>

                        <p>

                            Identifying plant species and
                            predicting plant health...

                        </p>

                    </div>

                )}


                {/* PRIVACY NOTE */}

                <div className="ph-privacy-note">

                    Plant identification sends your image
                    to the external PlantNet service.
                    Treatment generation sends prediction details
                    and retrieved agricultural evidence to Gemini AI.

                </div>

            </section>


            {/* ================================== */}
            {/* DISEASE RESULT + AI TREATMENT      */}
            {/* ================================== */}

            <div ref={resultRef}>

                {result && (

                    <DiseaseResult
                        key={result.scan_id || "current-scan"}
                        result={result}
                        imagePreview={preview}
                    />

                )}

            </div>


            {/* ================================== */}
            {/* HISTORY NAVIGATION                 */}
            {/* ================================== */}

            <div
                className="ph-history-tabs"
                role="group"
                aria-label="Report history"
            >

                <button
                    className={`ph-history-tab ${
                        historyTab === "disease"
                            ? "ph-history-tab-active"
                            : ""
                    }`}

                    aria-pressed={historyTab === "disease"}

                    onClick={() => setHistoryTab("disease")}
                >

                    🔬 Disease Scan History

                </button>


                <button
                    className={`ph-history-tab ${
                        historyTab === "treatment"
                            ? "ph-history-tab-active"
                            : ""
                    }`}

                    aria-pressed={historyTab === "treatment"}

                    onClick={() => setHistoryTab("treatment")}
                >

                    🌿 AI Treatment History

                </button>

            </div>


            {/* ================================== */}
            {/* DISEASE SCAN HISTORY               */}
            {/* ================================== */}

            {historyTab === "disease" && (

                <DiseaseHistory

                    history={history}

                    loading={historyLoading}

                    error={historyError}

                    deletingId={deletingId}

                    onView={handleView}

                    onDelete={handleDelete}

                    onRefresh={loadHistory}

                    busy={loading}

                />

            )}


            {/* ================================== */}
            {/* AI TREATMENT HISTORY               */}
            {/* ================================== */}

            {historyTab === "treatment" && (

                <TreatmentHistory />

            )}

        </div>

    );
}