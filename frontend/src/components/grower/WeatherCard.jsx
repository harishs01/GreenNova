import { CloudSun, Droplets, MapPin } from "lucide-react";

export default function WeatherCard({ data }) {
  if (!data) return null;

  return (
    <section className="gn-panel gn-weather">
      <p className="gn-eyebrow">LOCAL GROWING CONDITIONS</p>

      <div className="gn-weather-location">
        <MapPin size={17} />
        {data.city}
      </div>

      <div className="gn-weather-main">
        <CloudSun size={58} />

        <div>
          <h2>{data.avg_max_temp_c}°C</h2>
          <p>{data.condition}</p>
        </div>
      </div>

      <div className="gn-weather-details">
        <div>
          <span>Average minimum</span>
          <strong>{data.avg_min_temp_c}°C</strong>
        </div>

        <div>
          <Droplets size={18} />
          <span>Rain probability</span>
          <strong>{data.rain_probability_pct}%</strong>
        </div>
      </div>

      <small className="gn-muted">{data.source}</small>
    </section>
  );
}