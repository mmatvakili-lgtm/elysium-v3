// آب‌وهوا: اگر سرور به سرویس هوا (Open-Meteo) دسترسی نداشت (مثل حساب رایگان PythonAnywhere)، مرورگر خودش می‌گیرد.
import { api } from "./api.js";

const cache = new Map(), TTL = 10 * 60 * 1000;
const kindOf = (c) => [95, 96, 99].includes(c) ? "storm" : [71, 73, 75, 77, 85, 86].includes(c) ? "snow" : [61, 63, 65, 66, 67, 80, 81, 82].includes(c) ? "rain" : [51, 53, 55, 56, 57].includes(c) ? "drizzle" : [45, 48].includes(c) ? "fog" : [2, 3].includes(c) ? "cloud" : "clear";

async function browserWeather(lat, lon, ms) {
  const key = lat.toFixed(2) + "," + lon.toFixed(2), hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.w;
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&timezone=auto&current=temperature_2m,weather_code,is_day,wind_speed_10m", { signal: ctl.signal });
    clearTimeout(timer);
    const c = (await r.json()).current;
    const w = { temp: Math.round(c.temperature_2m), code: c.weather_code, kind: kindOf(c.weather_code), is_day: !!c.is_day, wind: Math.round(c.wind_speed_10m || 0) };
    cache.set(key, { t: Date.now(), w });
    return w;
  } catch { return hit?.w || null; }
}

/** پاسخ /api/sky؛ هر طرفی که هوا نداشت و مختصات داشت، از مرورگر پر می‌شود */
export async function skyData(ms = 6000) {
  const d = await api.get("/api/sky");
  await Promise.all(["me", "partner"].map(async (k) => { const s = d[k]; if (s && !s.weather && s.lat != null && s.lon != null) s.weather = await browserWeather(s.lat, s.lon, ms); }));
  return d;
}
