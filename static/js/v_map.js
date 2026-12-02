// نقشه‌ی واقعی مشترک (Leaflet): ۳ نمای تاریک/خیابان/ماهواره، جستجوی دقیق ایران و جهان،
// انتخاب مستقیم با لمس (Reverse Geocoding)، استخراج لینک گوگل‌مپ/نشان/بلد، کمان بین خانه‌ها و مسیر سفرها.
import { h, icon, iconBtn, sheet, toast, confirmBox, fmtDate, num, empty } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx } from "./sfx.js";
import { burst } from "./fx.js";
import { slerp } from "./pigeon_map.js";
import { dateField } from "./cal.js";

const EMO = ["📍", "🏖", "🏔", "🏙", "🍝", "🏛", "🎡", "🌌", "💍", "🌲"];

const TILES = {
  dark: {
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attr: "&copy; OpenStreetMap &copy; CARTO",
  },
  street: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attr: "&copy; OpenStreetMap",
  },
  sat: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attr: "&copy; Esri",
  },
};

// استخراج خودکار مختصات از لینک‌های گوگل‌مپ، نشان، بلد یا متن مختصات
function parseMapLink(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,                          // Google Maps: @35.6892,51.3890
    /[?&](?:q|ll|destination)=(-?\d+\.\d+),(-?\d+\.\d+)/,  // Google Maps / Neshan query
    /lat=(-?\d+\.\d+)[^0-9-]+lng=(-?\d+\.\d+)/i,           // Neshan / Balad lat & lng
    /\/(-?\d+\.\d+),(-?\d+\.\d+)(?:\/|$)/,                 // General /lat,lon
    /^\s*(-?\d+\.\d+)\s*[,،\s]\s*(-?\d+\.\d+)\s*$/,        // Raw "35.6892, 51.3890"
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) {
      const lat = parseFloat(m[1]), lon = parseFloat(m[2]);
      if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) return { lat, lon };
    }
  }
  return null;
}

// جستجوی ترکیبی (Nominatim فارسی/انگلیسی + فال‌بک سرور)
async function searchPlaces(query) {
  const q = query.trim();
  if (q.length < 2) return [];
  const results = [];
  try {
    const r = await fetch(
      "https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&accept-language=fa,en&q=" + encodeURIComponent(q),
      { headers: { Accept: "application/json" } },
    );
    if (r.ok) {
      const arr = await r.json();
      for (const x of arr) {
        const parts = (x.display_name || "").split(",").map((p) => p.trim()).filter(Boolean);
        results.push({
          name: parts[0] || q,
          admin: parts.slice(1, 3).join("، "),
          country: x.address?.country || parts[parts.length - 1] || "",
          lat: parseFloat(x.lat),
          lon: parseFloat(x.lon),
        });
      }
    }
  } catch {}
  if (!results.length) {
    try {
      const sr = await api.get("/api/geo/search?q=" + encodeURIComponent(q));
      if (sr.results?.length) results.push(...sr.results);
    } catch {}
  }
  return results;
}

// دریافت خودکار نام شهر و کشور از روی مختصات لمس‌شده
async function reverseGeo(lat, lon) {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&accept-language=${lang() === "fa" ? "fa,en" : "en"}&lat=${lat}&lon=${lon}`,
      { headers: { Accept: "application/json" } },
    );
    if (!r.ok) return { name: "", country: "" };
    const d = await r.json();
    const a = d.address || {};
    const name = a.city || a.town || a.village || a.suburb || a.neighbourhood || a.county || (d.display_name || "").split(",")[0] || "";
    return { name: name.trim(), country: (a.country || "").trim() };
  } catch {
    return { name: "", country: "" };
  }
}

export async function render(el) {
  let D = null, map = null, tileLayer = null, pinLayer = null, lineLayer = null;
  let styleKey = "dark", trip = true, alive = true;

  const arena = h("div", { class: "map-arena map-real", role: "application", "aria-label": t("map_aria") });
  const fallbackPins = h("div", { class: "map-pins" });
  const stats = h("section", { class: "panel glass reveal tl-stats" });
  const list = h("div", { class: "stack" });

  // نوار جستجوی سریع بالای نقشه (مثل گوگل‌مپ و نشان)
  const topQ = h("input", { type: "search", class: "map-top-q", placeholder: t("map_search_ph"), autocomplete: "off" });
  const topRes = h("div", { class: "geo-results map-top-res" });
  const runTopSearch = async () => {
    const val = topQ.value.trim();
    const link = parseMapLink(val);
    if (link) {
      topRes.replaceChildren();
      if (map) map.flyTo([link.lat, link.lon], 14, { duration: 1.1 });
      const rev = await reverseGeo(link.lat, link.lon);
      addSheet({ lat: link.lat, lon: link.lon, name: rev.name, country: rev.country });
      return;
    }
    if (val.length < 2) { topRes.replaceChildren(); return; }
    topRes.replaceChildren(h("p", { class: "muted small", style: { padding: "6px 10px" } }, "…"));
    const items = await searchPlaces(val);
    topRes.replaceChildren(...(items.length
      ? items.map((r) => h("button", {
          type: "button",
          onclick: () => {
            topRes.replaceChildren();
            topQ.value = r.name;
            if (map) map.flyTo([r.lat, r.lon], 13, { duration: 1.1 });
            addSheet({ lat: r.lat, lon: r.lon, name: r.name, country: r.country });
          },
        }, `📍 ${r.name}${r.admin ? "، " + r.admin : ""}${r.country ? " · " + r.country : ""}`))
      : [h("p", { class: "muted small", style: { padding: "6px 10px" } }, t("city_none"))]));
  };
  topQ.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runTopSearch(); } });
  const searchBar = h("div", { class: "map-searchbar panel glass" },
    h("div", { class: "row", style: { gap: "8px" } },
      h("div", { class: "grow" }, topQ),
      h("button", { type: "button", class: "btn small", onclick: runTopSearch }, icon("search"), t("search"))),
    topRes);

  // دکمه‌های تغییر نمای نقشه (تاریک / خیابان / ماهواره) و مسیر سفرها
  const styleSeg = h("div", { class: "seg", role: "tablist" });
  const drawStyleSeg = () => styleSeg.replaceChildren(...[
    ["dark", lang() === "fa" ? "شب" : "Dark"],
    ["street", lang() === "fa" ? "خیابان" : "Street"],
    ["sat", lang() === "fa" ? "ماهواره" : "Satellite"],
  ].map(([k, lbl]) => h("button", {
    type: "button", role: "tab", "aria-selected": String(styleKey === k),
    onclick: () => { styleKey = k; drawStyleSeg(); setTile(k); },
  }, lbl)));
  drawStyleSeg();

  const tripBtn = h("button", {
    type: "button", class: "btn ghost small on", "aria-pressed": "true",
    onclick: (e) => { trip = !trip; e.currentTarget.setAttribute("aria-pressed", String(trip)); e.currentTarget.classList.toggle("on", trip); drawOverlays(); },
  }, icon("pin"), t("map_trip"));

  const addBtn = h("div", { class: "row wrap", style: { gap: "8px" } },
    h("button", { class: "btn small", onclick: () => addSheet(null, "been") }, icon("plus"), t("map_add_been")),
    h("button", { class: "btn ghost small", onclick: () => addSheet(null, "wish") }, icon("plus"), t("map_add_wish")));

  const tools = h("div", { class: "row spread wrap", style: { gap: "8px" } }, styleSeg, tripBtn);

  el.replaceChildren(h("div", { class: "stack" },
    h("div", { class: "row spread wrap", style: { gap: "8px" } }, h("p", { class: "muted small" }, t("map_intro")), addBtn),
    stats,
    searchBar,
    tools,
    h("p", { class: "muted small map-hint" }, t("map_hint")),
    arena,
    list));

  function setTile(k) {
    if (!map || !window.L) return;
    if (tileLayer) map.removeLayer(tileLayer);
    const cfg = TILES[k] || TILES.dark;
    tileLayer = window.L.tileLayer(cfg.url, { maxZoom: 19, attribution: cfg.attr }).addTo(map);
  }

  function initLeaflet() {
    if (!window.L) {
      // فال‌بک امن در صورت آفلاین بودن (مثلاً محیط تست headless بدون CDN)
      arena.append(fallbackPins);
      arena.addEventListener("click", (e) => {
        if (e.target.closest(".map-pin")) return;
        const r = arena.getBoundingClientRect();
        const lon = ((e.clientX - r.left) / r.width) * 360 - 180;
        const lat = 80 - ((e.clientY - r.top) / r.height) * 160;
        addSheet({ lat, lon, name: "", country: "" });
      });
      return;
    }
    const L = window.L;
    map = L.map(arena, {
      center: [32.4279, 53.6880], // نمای پیش‌فرض روی ایران و خاورمیانه
      zoom: 5,
      minZoom: 2,
      maxZoom: 19,
      zoomControl: true,
      worldCopyJump: true,
    });
    setTile(styleKey);
    lineLayer = L.layerGroup().addTo(map);
    pinLayer = L.layerGroup().addTo(map);

    map.on("click", async (ev) => {
      const { lat, lng } = ev.latlng;
      const rev = await reverseGeo(lat, lng);
      if (!alive) return;
      addSheet({ lat, lon: lng, name: rev.name, country: rev.country });
    });
    setTimeout(() => map?.invalidateSize(), 200);
  }

  function arcPoints(a, b) {
    const pts = [];
    for (let k = 0; k <= 36; k++) {
      const p = slerp(a, b, k / 36);
      pts.push([p.lat, p.lon]);
    }
    return pts;
  }

  function drawOverlays() {
    if (!D) return;
    if (!map || !window.L) {
      fallbackPins.replaceChildren(...D.places.map((p) => h("button", {
        class: "map-pin " + p.kind, style: { left: "50%", top: "50%" }, "aria-label": p.name,
        onclick: (e) => { e.stopPropagation(); detail(p); },
      }, p.emoji)));
      return;
    }
    const L = window.L;
    pinLayer.clearLayers();
    lineLayer.clearLayers();

    // کمان بین خانه‌ی دو نفر
    if (D.homes.length === 2) {
      L.polyline(arcPoints(D.homes[0], D.homes[1]), { color: "#ec6a9c", weight: 2.5, opacity: 0.85, dashArray: "6 6" }).addTo(lineLayer);
    }
    D.homes.forEach((hm) => {
      L.circleMarker([hm.lat, hm.lon], { radius: 6, color: "#fff", weight: 2, fillColor: "#ec6a9c", fillOpacity: 0.95 }).addTo(lineLayer);
    });

    // مسیر سفرهای رفته‌شده به ترتیب تاریخ
    if (trip) {
      const bs = D.places.filter((p) => p.kind === "been" && p.visited_on).sort((a, b) => a.visited_on.localeCompare(b.visited_on));
      for (let i = 1; i < bs.length; i++) {
        L.polyline(arcPoints(bs[i - 1], bs[i]), { color: "#f97b22", weight: 2, opacity: 0.65, dashArray: "5 5" }).addTo(lineLayer);
      }
    }

    // پین‌های اختصاصی مکان‌ها
    D.places.forEach((p) => {
      const ic = L.divIcon({
        className: "map-pin-wrap",
        html: `<button type="button" class="map-pin ${p.kind}" aria-label="${p.name.replace(/"/g, "&quot;")}" title="${p.name.replace(/"/g, "&quot;")}">${p.emoji}</button>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      const mk = L.marker([p.lat, p.lon], { icon: ic }).addTo(pinLayer);
      mk.on("click", () => detail(p));
    });
  }

  async function load() {
    try { D = await api.get("/api/places"); } catch (e) { arena.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    const stat = (v, l) => h("div", { class: "tl-stat" }, h("b", null, num(v)), h("span", null, t(l)));
    stats.replaceChildren(stat(D.been, "map_st_been"), stat(D.wish, "map_st_wish"));
    drawOverlays();

    const row = (p) => h("a", {
      class: "tl-item k-" + (p.kind === "been" ? "memory" : "song"), href: "javascript:void 0",
      onclick: () => {
        if (map) map.flyTo([p.lat, p.lon], 13, { duration: 1.0 });
        arena.scrollIntoView({ behavior: "smooth", block: "center" });
        detail(p);
      },
    }, h("span", { class: "tl-dot" }, p.emoji),
      h("span", { class: "tl-txt" }, h("b", null, p.name),
        h("small", null, [p.country, p.kind === "been" && p.visited_on ? fmtDate(p.visited_on, { dateStyle: "medium" }) : "", p.who].filter(Boolean).join(" · "))));

    const been = D.places.filter((p) => p.kind === "been"), wish = D.places.filter((p) => p.kind === "wish");
    list.replaceChildren(...(D.places.length ? [
      been.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "⭐ " + t("map_been")), h("div", { class: "tl-items" }, been.map(row))) : null,
      wish.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "🌠 " + t("map_wish")), h("div", { class: "tl-items" }, wish.map(row))) : null,
    ] : [empty(t("map_empty"))]).filter(Boolean));
  }

  // ---------- افزودن یا ویرایش مکان (بدون نیاز به وارد کردن مختصات دستی)
  function addSheet(at, kind0 = "wish", editing = null) {
    let kind = editing ? editing.kind : kind0;
    let emoji = editing ? editing.emoji : (kind === "been" ? "📍" : "🌠");
    let pick = editing
      ? { name: editing.name, country: editing.country || "", lat: editing.lat, lon: editing.lon }
      : at ? { name: at.name || "", country: at.country || "", lat: at.lat, lon: at.lon } : null;

    const name = h("input", { type: "text", maxlength: 80, value: pick?.name || "", placeholder: t("map_name_ph") });
    const q = h("input", { type: "search", placeholder: t("map_search_ph") + " / لینک گوگل‌مپ، نشان یا بلد", autocomplete: "off" });
    const res = h("div", { class: "geo-results" });
    const note = h("input", { type: "text", maxlength: 300, value: editing?.note || "", placeholder: t("map_note_ph") });
    const df = dateField(S.space?.calendar || "gregorian", editing?.visited_on || null);
    const dateBox = h("div", { class: "field", hidden: kind !== "been" }, h("label", null, t("map_when")), df.el);
    const err = h("p", { class: "error", role: "alert" });
    const chosen = h("p", { class: "muted small" }, pick ? `📍 ${pick.name || pick.country || (lang() === "fa" ? "نقطه‌ی انتخاب‌شده روی نقشه" : "Selected on map")}` : t("map_pick_hint"));

    const doSearch = async () => {
      const val = q.value.trim();
      const link = parseMapLink(val);
      if (link) {
        const rev = await reverseGeo(link.lat, link.lon);
        pick = { name: rev.name || name.value, country: rev.country, lat: link.lat, lon: link.lon };
        if (!name.value && rev.name) name.value = rev.name;
        chosen.textContent = `📍 ${pick.name || (lang() === "fa" ? "استخراج‌شده از لینک" : "Extracted from link")}${pick.country ? " · " + pick.country : ""}`;
        res.replaceChildren();
        return;
      }
      if (val.length < 2) return;
      res.replaceChildren(h("p", { class: "muted small" }, "…"));
      const items = await searchPlaces(val);
      res.replaceChildren(...(items.length
        ? items.map((r) => h("button", {
            type: "button",
            onclick: () => {
              pick = { name: r.name, country: r.country || "", lat: r.lat, lon: r.lon };
              name.value = r.name;
              chosen.textContent = `📍 ${r.name}${r.country ? " · " + r.country : ""}`;
              res.replaceChildren();
            },
          }, `${r.name}${r.admin ? "، " + r.admin : ""}${r.country ? " · " + r.country : ""}`))
        : [h("p", { class: "muted small" }, t("city_none"))]));
    };
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doSearch(); } });

    const kinds = h("div", { class: "tl-chips" }, [["wish", "map_wish_one"], ["been", "map_been_one"]].map(([k, l]) =>
      h("button", {
        type: "button", class: "chip" + (k === kind ? " on" : ""),
        onclick: (ev) => {
          kind = k;
          if (!editing) emoji = k === "been" ? "📍" : "🌠";
          kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget));
          dateBox.hidden = k !== "been";
        },
      }, t(l))));

    const em = h("div", { class: "sk2-emojis" }, EMO.map((x) =>
      h("button", {
        type: "button", class: "chip" + (x === emoji ? " on" : ""),
        onclick: (ev) => { emoji = x; em.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); },
      }, x)));

    const s = sheet(editing ? t("edit") : t("map_add"), h("form", {
      class: "stack",
      onsubmit: async (ev) => {
        ev.preventDefault(); err.textContent = "";
        if (!pick) return void (err.textContent = errMsg("bad_place"));
        const payload = {
          name: name.value.trim() || pick.name || pick.country || "—",
          country: pick.country, lat: pick.lat, lon: pick.lon,
          kind, emoji, note: note.value,
          visited_on: kind === "been" ? df.value || null : null,
        };
        try {
          if (editing) await api.put("/api/places/" + editing.id, payload);
          else await api.post("/api/places", payload);
          s.close(); sfx.success?.();
          if (map) map.flyTo([pick.lat, pick.lon], Math.max(map.getZoom(), 11), { duration: 1.0 });
          const r = arena.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18, items: ["📍", "✦", "★"] });
          await load();
        } catch (x) { err.textContent = errMsg(x.code, x.data); }
      },
    },
      h("div", { class: "field" }, h("label", null, t("map_name")), name),
      !editing ? h("div", { class: "field" }, h("label", null, t("map_search")),
        h("div", { class: "row", style: { gap: "6px" } }, h("div", { class: "grow" }, q), h("button", { type: "button", class: "btn ghost small", onclick: doSearch }, icon("search"), t("search")))) : null,
      res, chosen, kinds, dateBox, em,
      h("div", { class: "field" }, note),
      err,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, editing ? t("save") : t("map_pin_it")))));
  }

  // ---------- جزئیات پین + مسیریابی در گوگل‌مپ/نشان/بلد + ویرایش و حذف
  function detail(p) {
    const gUrl = `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
    const nUrl = `https://neshan.org/maps/@${p.lat},${p.lon},15z`;
    const bUrl = `https://balad.ir/location?latitude=${p.lat}&longitude=${p.lon}&zoom=15`;
    const sh = sheet(p.emoji + " " + p.name, h("div", { class: "stack" },
      h("p", { class: "muted small" }, [p.country, p.kind === "been" ? t("map_been_one") + (p.visited_on ? " · " + fmtDate(p.visited_on, { dateStyle: "medium" }) : "") : t("map_wish_one"), p.who].filter(Boolean).join(" · ")),
      p.note ? h("p", null, p.note) : null,
      h("div", { class: "row wrap", style: { gap: "6px" } },
        h("a", { class: "btn ghost small", href: gUrl, target: "_blank", rel: "noopener" }, "Google Maps"),
        h("a", { class: "btn ghost small", href: nUrl, target: "_blank", rel: "noopener" }, "نشان"),
        h("a", { class: "btn ghost small", href: bUrl, target: "_blank", rel: "noopener" }, "بلد")),
      h("div", { class: "actions wrap" },
        p.kind === "wish" ? h("button", {
          class: "btn",
          onclick: async () => {
            await api.put("/api/places/" + p.id, { kind: "been", visited_on: new Date().toISOString().slice(0, 10) });
            sh.close(); sfx.success?.();
            const r = arena.getBoundingClientRect();
            burst(r.left + r.width / 2, r.top + r.height / 2, { n: 30, items: ["🎉", "✦", "★"] });
            load();
          },
        }, icon("check"), t("map_we_went")) : null,
        h("button", { class: "btn ghost small", onclick: () => { sh.close(); addSheet(null, p.kind, p); } }, icon("edit"), t("edit")),
        p.mine ? h("button", {
          class: "btn danger small",
          onclick: async () => { if (!(await confirmBox(t("map_del_q")))) return; await api.del("/api/places/" + p.id); sh.close(); load(); },
        }, icon("trash"), t("delete")) : null)));
  }

  initLeaflet();
  await load();
  return () => { alive = false; map?.remove(); map = null; };
}
