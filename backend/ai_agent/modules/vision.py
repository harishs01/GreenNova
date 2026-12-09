import cv2
import numpy as np
from ultralytics import YOLO

class BalconyVisionAnalyzer:
    def __init__(self):
        # Automatically downloads lightweight yolov8n.pt (~6MB) once on first run
        self.model = YOLO("yolov8n.pt")

    def analyze_image(self, image_path: str, length_ft: float, width_ft: float) -> dict:
        total_area_sqft = round(length_ft * width_ft, 2)
        
        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Could not read image at {image_path}")

        height, width, _ = img.shape
        total_pixels = height * width

        # 1. OpenCV Analysis: Greenery percentage & Brightness
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        # Green color mask for existing plants
        lower_green = np.array([35, 40, 40])
        upper_green = np.array([85, 255, 255])
        green_mask = cv2.inRange(hsv, lower_green, upper_green)
        greenery_pct = round((np.count_nonzero(green_mask) / total_pixels) * 100, 1)

        # Average brightness to infer open sky / terrace vs covered balcony
        avg_brightness = np.mean(hsv[:, :, 2])
        space_type = "Open Terrace / Rooftop" if avg_brightness > 145 else "Covered / Semi-Open Balcony"

        # 2. YOLOv8 Obstacle & Existing Plant Detection
        results = self.model(img, verbose=False)[0]
        
        obstacles = []
        existing_plants_count = 0
        occupied_area_ratio = 0.0

        # COCO classes commonly found on balconies/terraces
        obstacle_classes = {"chair", "couch", "bench", "dining table", "bed", "bicycle", "bottle", "refrigerator"}

        for box in results.boxes:
            cls_id = int(box.cls[0])
            label = self.model.names[cls_id]
            conf = float(box.conf[0])
            if conf < 0.35:
                continue

            x1, y1, x2, y2 = box.xyxy[0].tolist()
            box_area_ratio = ((x2 - x1) * (y2 - y1)) / total_pixels

            if label == "potted plant":
                existing_plants_count += 1
                occupied_area_ratio += box_area_ratio * 0.6
            elif label in obstacle_classes:
                obstacles.append(label)
                occupied_area_ratio += box_area_ratio * 0.7

        # Keep walking clearance (at least 20% for human movement) + detected obstacles
        occupied_area_ratio = min(occupied_area_ratio, 0.65)
        usable_ratio = max(0.30, 1.0 - occupied_area_ratio - 0.15)
        usable_area_sqft = round(total_area_sqft * usable_ratio, 2)

        return {
            "space_type": space_type,
            "total_area_sqft": total_area_sqft,
            "usable_farming_area_sqft": usable_area_sqft,
            "detected_obstacles": list(set(obstacles)),
            "existing_potted_plants": existing_plants_count,
            "existing_greenery_coverage_pct": greenery_pct
        }