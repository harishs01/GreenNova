import { useEffect, useState } from "react";
import {
  Cloud, CloudSun, CloudRain, CloudDrizzle, CloudFog, CloudLightning,
  Sun, Moon, Snowflake, Droplets, Wind, Sprout, MapPin, Sunrise,
  Sunset, RefreshCw, AlertTriangle, Info, ShieldCheck, LoaderCircle,
  ChevronDown, ArrowUp, ArrowDown, Clock, CalendarDays
} from "lucide-react";
import { getGardenWeather } from "../services/farmingService";
import gardenPhoto from "./weather-garden.webp";
import sunlightPhoto from "./weather-sunlight.webp";
import "./LiveWeather.css";

function getWeatherIcon(code, isDay = 1) {
  if (code === 0) return isDay === 0 ? Moon : Sun;
  if (code === 1 || code === 2) return isDay === 0 ? Moon : CloudSun;
  if (code === 3) return Cloud;
  if ([45, 48].includes(code)) return CloudFog;
  if ([51, 53, 55, 56, 57].includes(code)) return CloudDrizzle;
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return CloudRain;
  if ([71, 73, 75, 77, 85, 86].includes(code)) return Snowflake;
  if ([95, 96, 99].includes(code)) return CloudLightning;
  return Cloud;
}

function WeatherIcon({ code, isDay = 1, className = "" }) {
  const Icon = getWeatherIcon(code, isDay);
  return <Icon className={`lw-weather-icon ${className}`} strokeWidth={1.6} aria-hidden="true" />;
}

function formatValue(value, unit = "") {
  return value == null || value === "" ? "—" : `${value}${unit}`;
}

function formatDate(value, weekday = false) {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    ...(weekday ? { weekday: "short" } : {}),
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

// Open-Meteo supplies garden-local timestamps; do not convert to browser time.
function formatTime(value) {
  const match = typeof value === "string" && value.match(/T(\d{2}):(\d{2})/);
  if (!match) return "—";
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
}

function getLocalMinutes(value) {
  const match = typeof value === "string" && value.match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

function getDaylight(sunrise, sunset, weatherTime) {
  const start = getLocalMinutes(sunrise);
  const end = getLocalMinutes(sunset);
  if (start === null || end === null || end <= start) return null;
  const duration = end - start;
  const observed = getLocalMinutes(weatherTime);
  const sameDate = typeof weatherTime === "string" &&
    weatherTime.slice(0, 10) === sunrise.slice(0, 10) &&
    sunrise.slice(0, 10) === sunset.slice(0, 10);
  const progress = sameDate && observed !== null && observed >= start && observed <= end
    ? (observed - start) / duration
    : null;
  const phase = !sameDate || observed === null ? null :
    observed < start ? "Before sunrise" : observed > end ? "After sunset" : "Daylight hours";
  return {
    hours: Math.floor(duration / 60),
    minutes: duration % 60,
    progress,
    phase,
  };
}

const getPlanCity = plan =>
  plan?.weather_analysis?.city || plan?.inputs?.location || "";

function WeatherStat({ icon: Icon, label, value, tone = "blue", detail }) {
  return (
    <article className="lw-stat">
      <div className={`lw-stat-icon lw-tone-${tone}`}>
        <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
      </div>
      <div className="lw-stat-copy">
        <span className="lw-stat-label">{label}</span>
        <strong>{value}</strong>
        {detail && <small>{detail}</small>}
      </div>
    </article>
  );
}

function ForecastCard({ day, index }) {
  return (
    <article className={`lw-forecast-day ${index === 0 ? "lw-forecast-today" : ""}`}>
      <div className="lw-forecast-top">
        <div>
          <h4>{index === 0 ? "Today" : index === 1 ? "Tomorrow" :
            formatDate(day.date, true).split(",")[0]}</h4>
          <span>{formatDate(day.date)}</span>
        </div>
        {index === 0 && <span className="lw-today-dot" aria-hidden="true" />}
      </div>
      <div className="lw-forecast-weather">
        <WeatherIcon code={day.weather_code} className="lw-forecast-icon" />
        <div className="lw-forecast-reading">
          <div className="lw-forecast-temps">
            <strong title="Maximum temperature">{formatValue(day.max_temperature_c, "°")}</strong>
            <span title="Minimum temperature">{formatValue(day.min_temperature_c, "°")}</span>
          </div>
          <p>{day.condition || "Unknown"}</p>
        </div>
      </div>
      <dl className="lw-forecast-facts">
        <div>
          <dt><Droplets size={15} aria-hidden="true" /> Max rain chance</dt>
          <dd>{formatValue(day.rain_probability_pct, "%")}</dd>
        </div>
        <div>
          <dt><CloudDrizzle size={15} aria-hidden="true" /> Precipitation</dt>
          <dd>{formatValue(day.rainfall_mm, " mm")}</dd>
        </div>
        <div>
          <dt><Sprout size={15} aria-hidden="true" /> ET₀</dt>
          <dd>{formatValue(day.et0_mm, " mm")}</dd>
        </div>
      </dl>
      {day.forecast_note && (
        <p className="lw-forecast-note">
          <Info size={15} aria-hidden="true" /><span>{day.forecast_note}</span>
        </p>
      )}
    </article>
  );
}

function WelcomeBanner() {
  return (
    <header className="lw-welcome">
      <div className="lw-welcome-art" aria-hidden="true">
        <div className="lw-welcome-sun" />
        <div className="lw-welcome-cloud lw-welcome-cloud-one" />
        <div className="lw-welcome-cloud lw-welcome-cloud-two" />
        <div className="lw-welcome-hill lw-welcome-hill-back" />
        <div className="lw-welcome-hill lw-welcome-hill-mid" />
        <div className="lw-welcome-hill lw-welcome-hill-front" />
        <div className="lw-welcome-plant">
          <span /><span /><span />
        </div>
      </div>
      <div className="lw-welcome-copy">
        <span className="lw-welcome-kicker">GreenNova Weather</span>
        <h2>Garden Weather</h2>
        <p>Stay ahead of the weather.<br />Grow with confidence.</p>
      </div>
    </header>
  );
}

function DaylightCard({ today, weatherTime }) {
  const daylight = getDaylight(today.sunrise, today.sunset, weatherTime);
  const progress = daylight?.progress;
  const hasMarker = progress !== null && progress !== undefined;
  const markerStyle = hasMarker ? {
    left: `${progress * 100}%`,
    bottom: `${Math.sqrt(Math.max(0, 1 - (2 * progress - 1) ** 2)) * 100}%`,
  } : undefined;

  return (
    <section className="lw-panel lw-daylight-panel">
      <div className="lw-panel-heading lw-daylight-heading">
        <h3><Sun size={21} strokeWidth={1.8} aria-hidden="true" /> Daylight</h3>
        <span className="lw-duration">Garden local time</span>
      </div>
      <div className="lw-daylight-layout">
        <div className="lw-daylight-content">
          <div className="lw-daylight-summary">
            <div>
              <span className="lw-daylight-label">Total daylight</span>
              {daylight ? (
                <div className="lw-daylight-length">
                  <strong>{daylight.hours}<span>h</span> {String(daylight.minutes).padStart(2, "0")}<span>m</span></strong>
                </div>
              ) : <div className="lw-daylight-length"><strong>—</strong></div>}
            </div>
            {daylight?.phase && (
              <div className="lw-daylight-phase">
                <span>{daylight.phase}</span>
                <small>As of {formatTime(weatherTime)}</small>
              </div>
            )}
          </div>

          {daylight ? (
            <div className="lw-solar-visual" role="img"
              aria-label={`Illustrative daylight timeline, sunrise ${formatTime(today.sunrise)}, sunset ${formatTime(today.sunset)}${hasMarker ? `, weather update at ${formatTime(weatherTime)}` : ""}`}>
              <div className="lw-solar-plot">
                <div className="lw-solar-arc" />
                <div className="lw-solar-horizon" />
                <div className="lw-solar-tick lw-solar-start" />
                <div className="lw-solar-tick lw-solar-end" />
                {hasMarker && (
                  <div className="lw-solar-sun" style={markerStyle}>
                    <Sun size={22} strokeWidth={2} aria-hidden="true" />
                  </div>
                )}
              </div>
            </div>
          ) : <p className="lw-daylight-unavailable">Sunlight timing is not available for this date.</p>}

          <div className="lw-daylight-times">
            <div className="lw-sunrise">
              <div className="lw-time-icon"><Sunrise size={24} strokeWidth={1.7} aria-hidden="true" /></div>
              <div><span>Sunrise</span><strong>{formatTime(today.sunrise)}</strong></div>
            </div>
            <div className="lw-sunset">
              <div><span>Sunset</span><strong>{formatTime(today.sunset)}</strong></div>
              <div className="lw-time-icon"><Sunset size={24} strokeWidth={1.7} aria-hidden="true" /></div>
            </div>
          </div>
        </div>
        <div className="lw-daylight-photo">
          <img src={sunlightPhoto} alt="Illustrative garden herbs in golden sunlight" loading="lazy" />
        </div>
      </div>
    </section>
  );
}

function Advisories({ advisories }) {
  return (
    <section className="lw-panel lw-advisories-panel">
      <div className="lw-panel-heading">
        <h3>Garden advisories</h3>
        {advisories.length > 0 && <span className="lw-alert-count">{advisories.length} active</span>}
      </div>
      {!advisories.length ? (
        <div className="lw-safe">
          <div className="lw-safe-icon"><ShieldCheck size={29} strokeWidth={1.7} aria-hidden="true" /></div>
          <strong>No active advisories</strong>
          <p>No rainfall or heat alerts have been triggered for this garden.</p>
        </div>
      ) : (
        <div className="lw-alerts">
          {advisories.map((advisory, index) => {
            const rain = advisory.type === "rainfall";
            const Icon = rain ? CloudRain : AlertTriangle;
            return (
              <div key={`${advisory.type}-${index}`} className={`lw-alert ${rain ? "lw-alert-rain" : "lw-alert-heat"}`}>
                <Icon size={24} aria-hidden="true" />
                <div><strong>{advisory.title}</strong><p>{advisory.message}</p></div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function LiveWeather({ plans = [], preferredCity = "" }) {
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [weatherData, setWeatherData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!plans.length) {
      setSelectedPlanId("");
      return;
    }
    const matchingPlan = preferredCity
      ? plans.find(plan => getPlanCity(plan).trim().toLowerCase() === preferredCity.trim().toLowerCase())
      : null;
    setSelectedPlanId(previous => {
      if (matchingPlan) return matchingPlan.firebase_plan_id;
      if (plans.some(plan => plan.firebase_plan_id === previous)) return previous;
      return plans[0].firebase_plan_id || "";
    });
  }, [plans, preferredCity]);

  useEffect(() => {
    if (!selectedPlanId) {
      setWeatherData(null);
      setLoading(false);
      setError("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setWeatherData(null);

    async function fetchWeather() {
      try {
        const response = await getGardenWeather(selectedPlanId);
        if (!cancelled) setWeatherData(response);
      } catch (err) {
        console.error("Weather retrieval failed:", err);
        if (!cancelled) {
          const detail = err.response?.data?.detail;
          setError(typeof detail === "string" ? detail : err.message || "Unable to retrieve weather.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchWeather();
    return () => { cancelled = true; };
  }, [selectedPlanId, refreshKey]);

  const refresh = () => setRefreshKey(previous => previous + 1);
  const selectedPlan = plans.find(plan => plan.firebase_plan_id === selectedPlanId);
  const weather = weatherData?.weather;
  const current = weather?.current || {};
  const today = weather?.today || {};
  const forecast = Array.isArray(weather?.forecast) ? weather.forecast : [];
  const advisories = Array.isArray(weather?.advisories) ? weather.advisories : [];
  const ready = !loading && !error && Boolean(weather) &&
    weatherData?.plan_id === selectedPlanId && Boolean(selectedPlanId);
  const city = ready ? (weatherData.city || getPlanCity(selectedPlan)) : getPlanCity(selectedPlan);
  const date = today.date || weather?.weather_time?.split("T")[0];

  return (
    <section className="lw-dashboard" aria-label="Garden weather" aria-busy={loading}>
      <WelcomeBanner />
      <div className="lw-header">
        <div className="lw-controls">
          {plans.length > 0 && (
            <div className="lw-garden-control">
              <MapPin size={20} aria-hidden="true" />
              <div>
                <label htmlFor="lw-garden">Garden location</label>
                <select id="lw-garden" value={selectedPlanId}
                  onChange={event => setSelectedPlanId(event.target.value)}>
                  {plans.map(plan => (
                    <option key={plan.firebase_plan_id} value={plan.firebase_plan_id}>
                      {plan.garden_name || "My Garden"} — {getPlanCity(plan) || "Unknown location"}
                    </option>
                  ))}
                </select>
              </div>
              <ChevronDown size={15} aria-hidden="true" className="lw-chevron" />
            </div>
          )}
          <button className="lw-refresh-btn" type="button" aria-label="Refresh weather" onClick={refresh}
            disabled={loading || !selectedPlanId}>
            <RefreshCw size={16} className={loading ? "lw-spin" : ""} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <section className="lw-hero">
        <div className="lw-hero-content">
          {ready ? (
            <>
              <div className="lw-current-top">
                <span>Current conditions</span>
                {date && <span className="lw-date"><CalendarDays size={14} aria-hidden="true" />{formatDate(date, true)}</span>}
              </div>
              <div className="lw-location"><MapPin size={17} aria-hidden="true" />{city || "Garden location"}</div>
              <div className="lw-reading">
                <div>
                  <div className="lw-temperature">{formatValue(current.temperature_c)}<span>{current.temperature_c != null ? "°C" : ""}</span></div>
                  <h3>{current.condition || "Unknown conditions"}</h3>
                </div>
                <WeatherIcon code={current.weather_code} isDay={current.is_day} className="lw-hero-icon" />
              </div>
              <div className="lw-range">
                <span><ArrowUp size={15} aria-hidden="true" /> High <strong>{formatValue(today.max_temperature_c, "°C")}</strong></span>
                <span><ArrowDown size={15} aria-hidden="true" /> Low <strong>{formatValue(today.min_temperature_c, "°C")}</strong></span>
              </div>
              <div className="lw-updated">
                <Clock size={14} aria-hidden="true" />
                <span>Weather time: {formatTime(weather.weather_time)}{weather.timezone ? ` · ${weather.timezone}` : ""}</span>
              </div>
            </>
          ) : (
            <div className="lw-state" role={error ? "alert" : "status"}>
              {loading || (plans.length > 0 && !selectedPlanId) ? (
                <><LoaderCircle className="lw-spin" size={32} /><h3>Loading garden weather</h3><p>Retrieving local conditions and forecast.</p></>
              ) : error ? (
                <><AlertTriangle size={32} /><h3>Weather unavailable</h3><p>{error}</p><button type="button" className="lw-refresh-btn" onClick={refresh}>Try again</button></>
              ) : !plans.length ? (
                <><Sprout size={35} /><h3>No garden plans yet</h3><p>Create a garden plan to monitor its local weather.</p></>
              ) : (
                <><CloudSun size={35} /><h3>Weather not available yet</h3><p>Refresh to retrieve conditions for your garden.</p></>
              )}
            </div>
          )}
        </div>
        <div className="lw-hero-photo">
          <img src={gardenPhoto} alt="Illustrative rooftop vegetable garden beneath a blue sky with clouds" />
          <span className="lw-photo-caption">Illustrative garden photo</span>
        </div>
      </section>

      {ready && (
        <>
          <section aria-label="Weather highlights" className="lw-highlights">
            <h3>Weather highlights</h3>
            <div className="lw-stat-grid">
              <WeatherStat icon={Droplets} label="Humidity" value={formatValue(current.humidity_pct, "%")} />
              <WeatherStat icon={Wind} label="Wind speed" value={formatValue(current.wind_speed_kmh, " km/h")} tone="teal" />
              <WeatherStat icon={CloudRain} label="Rain chance" value={formatValue(today.rain_probability_pct, "%")} detail="Daily maximum" />
              <WeatherStat icon={CloudDrizzle} label="Precipitation" value={formatValue(today.rainfall_mm, " mm")} detail="Expected today" tone="slate" />
              <WeatherStat icon={Sprout} label="Reference ET₀" value={formatValue(today.et0_mm, " mm/day")} tone="green" />
            </div>
          </section>

          <section className="lw-panel lw-forecast-panel">
            <div className="lw-panel-heading">
              <h3>3-day forecast</h3><span className="lw-forecast-units">High / low · °C</span>
            </div>
            {forecast.length ? (
              <div className="lw-forecast-grid">
                {forecast.map((day, index) => <ForecastCard key={day.date || index} day={day} index={index} />)}
              </div>
            ) : <p className="lw-muted">Forecast data is unavailable.</p>}
          </section>

          <div className="lw-bottom-grid">
            <DaylightCard today={today} weatherTime={weather.weather_time} />
            <Advisories advisories={advisories} />
          </div>

          <footer className="lw-footer">
            <span><Info size={14} aria-hidden="true" /> Source: {weather.source || "Open-Meteo"}</span>
            <span>Weather data may be cached for up to 30 minutes.</span>
          </footer>
        </>
      )}
    </section>
  );
}
