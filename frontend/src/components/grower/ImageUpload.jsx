import { useEffect, useState } from "react";
import { UploadCloud, X } from "lucide-react";

export default function ImageUpload({ image, onChange }) {
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!image) {
      setPreview("");
      return;
    }

    const url = URL.createObjectURL(image);
    setPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [image]);

  function selectImage(file) {
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please upload a JPG, PNG or WEBP image.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("Image size must be below 10 MB.");
      return;
    }

    setError("");
    onChange(file);
  }

  return (
    <div className="gn-upload-wrapper">
      <label className="gn-field-label">
        Upload your growing space
      </label>

      {preview ? (
        <div className="gn-image-preview">
          <img src={preview} alt="Your growing space" />

          <button
            type="button"
            className="gn-remove-image"
            onClick={() => onChange(null)}
            aria-label="Remove image"
          >
            <X size={20} />
          </button>
        </div>
      ) : (
        <label
          className="gn-upload-area"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            selectImage(e.dataTransfer.files[0]);
          }}
        >
          <UploadCloud size={36} />

          <strong>Upload balcony or terrace photo</strong>

          <span>Drag and drop or browse files</span>
          <small>JPG, PNG, WEBP · Maximum 10 MB</small>

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => selectImage(e.target.files[0])}
            hidden
          />
        </label>
      )}

      {error && <p className="gn-error">{error}</p>}
    </div>
  );
}