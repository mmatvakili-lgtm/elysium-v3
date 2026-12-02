// آب‌وهوا: اگر سرور به سرویس هوا (Open-Meteo) دسترسی نداشت (مثل حساب رایگان PythonAnywhere)، مرورگر خودش می‌گیرد.
import { api } from "./api.js";

const cache = new Map(), TTL = 10 * 60 * 1000;
const kindOf = (c) => [95, 96, 99].includes(c) ? "storm" : [71, 73, 75, 77, 85, 86].includes(c) ? "snow" : [61, 63, 65, 66, 67, 80, 81, 82].includes(c) ? "rain" : [51, 53, 55, 56, 57].includes(c) ? "drizzle" : [45, 48].includes(c) ? "fog" : [2, 3].includes(c) ? "cloud" : "clear";
const MODELS = "ecmwf_ifs025,icon_global,gfs_global", VARS = "temperature_2m,weather_code,precipitation,cloud_cover,is_day,wind_speed_10m";
const vals = (cur, n) => Object.entries(cur).filter(([k, v]) => (k === n || k.startsWith(n + "_")) && typeof v === "number").map(([, v]) => v);
const median = (xs) => { const a = [...xs].sort((x, y) => x - y), n = a.length; return !n ? null : n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };

/** هم‌ارز sky.parse_current در سرور: دما و ابر = میانه‌ی چند مدل؛ باران فقط اگر اکثر مدل‌ها بارش واقعی (≥۰٫۱mm) نشان بدهند */
export function parseCurrent(cur) {
  const temps = vals(cur, "temperature_2m"), rain = vals(cur, "precipitation"), cloud = vals(cur, "cloud_cover"), codes = vals(cur, "weather_code");
  if (!temps.length) return null;
  const temp = median(temps);
  const wetCodes = codes.filter((c) => ["storm", "snow", "rain", "drizzle"].includes(kindOf(c)));
  const wet = rain.filter((r) => r >= 0.2).length;
  const medRain = median(rain) || 0;
  let kind;
  if (rain.length && wet * 2 > rain.length && wetCodes.length) {
    const storm = wetCodes.some((c) => kindOf(c) === "storm");
    kind = storm ? "storm" : temp <= 1 ? "snow" : medRain < 0.5 ? "drizzle" : "rain";
  } else if (codes.filter((c) => c === 45 || c === 48).length * 2 > Math.max(1, codes.length)) kind = "fog";
  else kind = (cloud.length ? median(cloud) : 0) >= 65 ? "cloud" : "clear";
  const day = vals(cur, "is_day");
  return { temp: Math.round(temp), code: Math.round(median(codes) || 0), kind, is_day: !!(day.length ? median(day) : 1), wind: Math.round(median(vals(cur, "wind_speed_10m")) || 0) };
}

async function openMeteo(lat, lon, models, ms) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&timezone=auto&current=" + VARS + (models ? "&models=" + MODELS : ""), { signal: ctl.signal });
    if (!r.ok) throw new Error(String(r.status));
    return parseCurrent((await r.json()).current || {});
  } finally { clearTimeout(timer); }
}

async function browserWeather(lat, lon, ms) {
  const key = lat.toFixed(2) + "," + lon.toFixed(2), hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.w;
  try {
    const w = (await openMeteo(lat, lon, true, ms).catch(() => null)) || await openMeteo(lat, lon, false, ms);
    if (w) cache.set(key, { t: Date.now(), w });
    return w || hit?.w || null;
  } catch { return hit?.w || null; }
}

export async function skyData(ms = 6000) {
  const d = await api.get("/api/sky");
  await Promise.all(["me", "partner"].map(async (k) => { const s = d[k]; if (s && !s.weather && s.lat != null && s.lon != null) s.weather = await browserWeather(s.lat, s.lon, ms); }));
  return d;
}
