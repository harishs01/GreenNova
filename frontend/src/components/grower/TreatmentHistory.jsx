import { useEffect, useState } from "react";

import {
  History,
  RefreshCw,
  Trash2,
  FileText,
} from "lucide-react";

import {
  getTreatmentHistory,
  deleteTreatmentReport,
} from "../../services/treatmentService";

import TreatmentPlan from "./TreatmentPlan";

import "../../styles/grower/treatment-plan.css";


export default function TreatmentHistory() {

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedScan, setSelectedScan] = useState(null);
  const [deletingId, setDeletingId] = useState(null);


  async function loadHistory() {

    try {

      setLoading(true);
      setError("");

      const data = await getTreatmentHistory();

      setReports(data.reports || []);

    } catch (err) {

      setError("Unable to load treatment history.");

    } finally {

      setLoading(false);

    }
  }


  useEffect(() => {
    loadHistory();
  }, []);


  async function handleDelete(report) {

    const confirmed = window.confirm(
      "Delete this treatment report?"
    );

    if (!confirmed) return;

    try {

      setDeletingId(report.report_id);

      await deleteTreatmentReport(report.report_id);

      setReports((previous) =>
        previous.filter(
          (item) => item.report_id !== report.report_id
        )
      );

      if (selectedScan === report.scan_id) {
        setSelectedScan(null);
      }

    } catch (err) {

      setError("Unable to delete treatment report.");

    } finally {

      setDeletingId(null);

    }
  }


  return (
    <div className="tp-container">

      <div className="tp-history-header">

        <h2>
          <History size={24} />
          Treatment History
        </h2>

        <button
          className="tp-button"
          onClick={loadHistory}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Refresh
        </button>

      </div>


      {loading && <p>Loading treatment reports...</p>}

      {error && (
        <div className="tp-warning">{error}</div>
      )}

      {!loading && reports.length === 0 && (
        <div className="tp-empty">

          <FileText size={36} />

          <h3>No treatment reports yet</h3>

          <p>
            Scan a plant to generate your first AI report.
          </p>

        </div>
      )}


      {reports.map((report) => (

        <div
          className="tp-history-item"
          key={report.report_id}
        >

          <div>

            <h3>{report.crop_name}</h3>

            <p>{report.predicted_disease}</p>

            <small>
              {report.generated_at
                ? new Date(
                    report.generated_at
                  ).toLocaleString("en-IN")
                : ""}
            </small>

          </div>


          <div className="tp-history-actions">

            <button
              className="tp-button"
              onClick={() =>
                setSelectedScan(report.scan_id)
              }
            >
              View Report
            </button>

            <button
              className="tp-delete"
              disabled={deletingId === report.report_id}
              onClick={() => handleDelete(report)}
            >
              <Trash2 size={18} />
            </button>

          </div>

        </div>

      ))}


      {selectedScan && (

        <TreatmentPlan
          key={selectedScan}
          scanId={selectedScan}
        />

      )}

    </div>
  );
}