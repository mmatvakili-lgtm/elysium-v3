// نقشه‌ی مشترک حرفه‌ای: روز، شب (بدون API Key)، ماهواره با نام شهرها و جاده‌ها، موقعیت دقیق خانه و تعامل دوطرفه با نشان، بلد و گوگل‌مپ.
import { h, icon, sheet, toast, confirmBox, fmtDate, num, empty } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx } from "./sfx.js";
import { burst } from "./fx.js";
import { slerp } from "./pigeon_map.js";
import { dateField } from "./cal.js";

const EMO = ["📍", "🏖", "🏔", "🏙", "🍝", "🏛", "🎡", "🌌", "💍", "🌲"];

function externalLinks(lat, lon) {
  const la = Number(lat).toFixed(6), lo = Number(lon).toFixed(6);
  const mk = (label, href) => h("a", {
    class: "map-app-btn", href, target: "_blank", rel: "noopener noreferrer",
  }, "🧭 ", label);
  return h("div", { class: "map-apps" },
    mk("گوگل‌مپ", `https://www.google.com/maps/search/?api=1&query=${la},${lo}`),
    mk("نشان", `https://neshan.org/maps/@${la},${lo},16z`),
    mk("بلد", `https://balad.ir/#16/${la}/${lo}`));
}

async function searchPlaces(query) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=fa,en&q=${encodeURIComponent(query)}`, {
      headers: { Accept: "application/json" },
    });
    if (r.ok) {
      const arr = await r.json();
      if (arr.length) {
        return arr.map((x) => {
          const parts = (x.display_name || "").split(",").map((s) => s.trim()).filter(Boolean);
          return {
            name: parts[0] || query,
            sub: parts.slice(1, 3).join("، "),
            country: parts[parts.length - 1] || "",
            lat: parseFloat(x.lat),
            lon: parseFloat(x.lon),
          };
        });
      }
    }
  } catch {}
  try {
    const { results } = await api.get("/api/geo/search?q=" + encodeURIComponent(query));
    return (results || []).map((r) => ({
      name: r.name, sub: r.admin || "", country: r.country || "", lat: r.lat, lon: r.lon,
    }));
  } catch { return []; }
}

async function reversePlace(lat, lon) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&accept-language=fa,en&lat=${lat}&lon=${lon}`, {
      headers: { Accept: "application/json" },
    });
    if (!r.ok) return null;
    const d = await r.json();
    const a = d.address || {};
    const name = a.neighbourhood || a.suburb || a.town || a.city || a.village || a.county || (d.display_name || "").split(",")[0] || "";
    return { name: name.trim(), country: (a.country || "").trim() };
  } catch { return null; }
}

export async function render(el) {
  let D = null, map = null, activeLayer = null, pinsLayer = null, linesLayer = null, tempMarker = null;
  let styleMode = localStorage.getItem("elysium_map_style") || "night";
  if (!["night", "day", "sat"].includes(styleMode)) styleMode = "night";
  let showTrip = true;

  const stats = h("section", { class: "panel glass reveal tl-stats" });
  const homeBanner = h("section", { class: "panel glass map-home-banner" });
  const searchInput = h("input", { type: "search", placeholder: t("map_search_ph"), autocomplete: "off" });
  const searchRes = h("div", { class: "geo-results" });
  const tapBar = h("div", { class: "map-tap-bar", hidden: true });
  const mapBox = h("div", { class: "map-arena", style: { "block-size": "420px", "border-radius": "22px", overflow: "hidden", position: "relative", "z-index": "1" } });
  const list = h("div", { class: "stack" });

  const doSearch = async () => {
    const q = searchInput.value.trim();
    if (q.length < 2) return;
    searchRes.replaceChildren(h("p", { class: "muted small" }, "…"));
    const items = await searchPlaces(q);
    searchRes.replaceChildren(...(items.length ? items.map((it) => h("button", {
      type: "button",
      onclick: () => {
        searchRes.replaceChildren();
        map?.flyTo([it.lat, it.lon], 14, { duration: 1.1 });
        showTapSelection(it.lat, it.lon, it.name, it.country);
      },
    }, `📍 ${it.name}${it.sub ? "، " + it.sub : ""}${it.country ? " · " + it.country : ""}`)) : [h("p", { class: "muted small" }, t("city_none"))]));
  };
  searchInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doSearch(); } });

  const styleSeg = h("div", { class: "seg", role: "tablist" });
  const drawStyleSeg = () => {
    styleSeg.replaceChildren(...[["night", t("map_style_night")], ["day", t("map_style_day")], ["sat", t("map_style_sat")]].map(([k, lbl]) =>
      h("button", {
        type: "button", role: "tab", "aria-selected": String(styleMode === k),
        onclick: () => { styleMode = k; try { localStorage.setItem("elysium_map_style", k); } catch {} drawStyleSeg(); applyTiles(); },
      }, lbl)));
  };
  drawStyleSeg();

  const tripBtn = h("button", {
    type: "button", class: "btn ghost small on", "aria-pressed": "true",
    onclick: () => { showTrip = !showTrip; tripBtn.classList.toggle("on", showTrip); tripBtn.setAttribute("aria-pressed", String(showTrip)); paintMarkers(); },
  }, icon("pin"), t("map_trip"));

  const topActions = h("div", { class: "row wrap", style: { gap: "8px" } },
    h("button", { type: "button", class: "btn", onclick: () => openPlaceSheet(null, "been") }, icon("plus"), t("map_add_been")),
    h("button", { type: "button", class: "btn ghost", onclick: () => openPlaceSheet(null, "wish") }, icon("plus"), t("map_add_wish")));

  el.replaceChildren(h("div", { class: "stack" },
    h("div", { class: "row spread wrap" }, h("p", { class: "muted small" }, t("map_intro")), topActions),
    homeBanner,
    stats,
    h("div", { class: "panel glass stack", style: { gap: "10px", padding: "12px" } },
      h("div", { class: "row", style: { gap: "8px" } },
        h("div", { class: "grow" }, searchInput),
        h("button", { type: "button", class: "btn small", onclick: doSearch }, icon("sparkle"), t("search"))),
      searchRes),
    h("div", { class: "row spread wrap" }, styleSeg, tripBtn),
    mapBox,
    tapBar,
    list));

  function ensureLeaflet() {
    return new Promise((resolve) => {
      if (window.L) return resolve(window.L);
      const tmr = setInterval(() => { if (window.L) { clearInterval(tmr); resolve(window.L); } }, 80);
      setTimeout(() => { clearInterval(tmr); resolve(window.L || null); }, 6000);
    });
  }

  const accentColor = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#f97b22";
  function applyTiles() {
    if (!map || !window.L) return;
    if (activeLayer) { map.removeLayer(activeLayer); activeLayer = null; }
    const L = window.L;
    if (styleMode === "sat") {
      // تصویر ماهواره‌ای + لایه‌ی شفاف نام شهرها، محله‌ها و جاده‌ها (بدون نیاز به API Key)
      const img = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 18, attribution: "© Esri",
      });
      const roads = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 18, opacity: 0.78,
      });
      const labels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 18,
      });
      activeLayer = L.layerGroup([img, roads, labels]).addTo(map);
    } else {
      const dark = styleMode !== "day";
      const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap", className: dark ? "elysium-dark-tiles" : "", referrerPolicy: "origin" });
      activeLayer = osm.addTo(map);
    }
  }

  async function showTapSelection(lat, lon, knownName = "", knownCountry = "") {
    const L = window.L;
    if (L && map) {
      if (tempMarker) map.removeLayer(tempMarker);
      tempMarker = L.marker([lat, lon]).addTo(map);
    }
    tapBar.hidden = false;
    tapBar.replaceChildren(h("span", { class: "muted small" }, "📍 در حال شناسایی نام نقطه…"));
    let name = knownName, country = knownCountry;
    if (!name) {
      const rev = await reversePlace(lat, lon);
      if (rev) { name = rev.name; country = rev.country; }
    }
    tapBar.replaceChildren(
      h("div", null,
        h("b", null, "📍 " + (name || t("map_selected_point"))),
        country ? h("small", { class: "muted", style: { display: "block" } }, country) : null,
        externalLinks(lat, lon)),
      h("div", { class: "row wrap", style: { gap: "6px" } },
        h("button", { type: "button", class: "btn small", onclick: () => openPlaceSheet({ lat, lon, name, country }, "been") }, icon("plus"), t("map_save_here")),
        h("button", { type: "button", class: "btn ghost small", onclick: () => openPlaceSheet({ lat, lon, name: name || t("map_my_home"), country }, "home") }, "🏠 ", t("map_set_home_btn"))));
  }

  function makePinIcon(L, emoji, bg) {
    return L.divIcon({
      className: "elysium-leaflet-pin",
      html: `<div style="width:34px;height:34px;border-radius:50%;background:${bg};display:grid;place-items:center;font-size:17px;box-shadow:0 4px 14px rgba(0,0,0,.55);border:2px solid #fff">${emoji}</div>`,
      iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16],
    });
  }

  function paintMarkers() {
    if (!map || !window.L || !D) return;
    const L = window.L;
    pinsLayer.clearLayers();
    linesLayer.clearLayers();

    (D.homes || []).forEach((hm) => {
      const col = hm.mine ? (S.user.color || "#F97B22") : (S.partner?.color || "#A8C99A");
      const m = L.marker([hm.lat, hm.lon], { icon: makePinIcon(L, "🏠", col) }).addTo(pinsLayer);
      const pop = h("div", { class: "stack", style: { gap: "6px", "min-inline-size": "175px" } },
        h("b", null, `🏠 ${t("map_home_of", { name: hm.name })}`),
        h("small", null, hm.label),
        externalLinks(hm.lat, hm.lon),
        hm.mine ? h("button", { type: "button", class: "btn ghost small", onclick: () => openPlaceSheet({ lat: hm.lat, lon: hm.lon, name: hm.label }, "home") }, icon("edit"), t("edit")) : null);
      m.bindPopup(pop);
    });

    if (D.homes?.length === 2) {
      const pts = Array.from({ length: 41 }, (_, k) => {
        const p = slerp(D.homes[0], D.homes[1], k / 40);
        return [p.lat, p.lon];
      });
      L.polyline(pts, { color: "#ec6a9c", weight: 2.5, opacity: 0.85 }).addTo(linesLayer);
    }

    if (showTrip) {
      const bs = D.places.filter((p) => p.kind === "been" && p.visited_on).sort((a, b) => a.visited_on.localeCompare(b.visited_on));
      for (let i = 1; i < bs.length; i++) {
        const pts = Array.from({ length: 31 }, (_, k) => {
          const p = slerp(bs[i - 1], bs[i], k / 30);
          return [p.lat, p.lon];
        });
        L.polyline(pts, { color: accentColor(), weight: 2, dashArray: "6 6", opacity: 0.75 }).addTo(linesLayer);
      }
    }

    D.places.forEach((p) => {
      const bg = p.kind === "been" ? accentColor() : "#3b82f6";
      const m = L.marker([p.lat, p.lon], { icon: makePinIcon(L, p.emoji, bg) }).addTo(pinsLayer);
      const pop = h("div", { class: "stack", style: { gap: "6px", "min-inline-size": "185px" } },
        h("b", null, `${p.emoji} ${p.name}`),
        h("small", null, [p.country, p.kind === "been" ? t("map_been_one") : t("map_wish_one"), p.who].filter(Boolean).join(" · ")),
        p.note ? h("p", { style: { margin: 0, "font-size": "12px" } }, p.note) : null,
        externalLinks(p.lat, p.lon),
        h("button", { type: "button", class: "btn ghost small", onclick: () => detail(p) }, icon("edit"), t("details")));
      m.bindPopup(pop);
    });
  }

  async function load() {
    try { D = await api.get("/api/places"); } catch (e) { mapBox.replaceChildren(empty(errMsg(e.code, e.data))); return; }

    const myHome = (D.homes || []).find((x) => x.mine);
    const partnerHome = (D.homes || []).find((x) => !x.mine);
    homeBanner.replaceChildren(
      h("div", null,
        h("b", null, myHome ? `🏠 ${t("map_my_home")}: ${myHome.label}` : `🏠 ${t("map_home_unset")}`),
        partnerHome ? h("small", { class: "muted", style: { display: "block" } }, `💗 ${t("map_home_of", { name: partnerHome.name })}: ${partnerHome.label}`) : null),
      h("button", {
        type: "button", class: "btn ghost small",
        onclick: () => openPlaceSheet(myHome ? { lat: myHome.lat, lon: myHome.lon, name: myHome.label } : null, "home"),
      }, icon("pin"), myHome ? t("map_edit_home_btn") : t("map_set_home_btn")));

    const stat = (v, l) => h("div", { class: "tl-stat" }, h("b", null, num(v)), h("span", null, t(l)));
    stats.replaceChildren(stat(D.been, "map_st_been"), stat(D.wish, "map_st_wish"));

    const row = (p) => h("div", { class: "tl-item k-" + (p.kind === "been" ? "memory" : "song") },
      h("button", {
        type: "button", class: "row grow", style: { background: "none", border: 0, color: "inherit", "text-align": "start", gap: "10px" },
        onclick: () => { map?.flyTo([p.lat, p.lon], 14, { duration: 1 }); mapBox.scrollIntoView({ behavior: "smooth", block: "center" }); },
      },
        h("span", { class: "tl-dot" }, p.emoji),
        h("span", { class: "tl-txt" },
          h("b", null, p.name),
          h("small", null, [p.country, p.kind === "been" && p.visited_on ? fmtDate(p.visited_on, { dateStyle: "medium" }) : "", p.who].filter(Boolean).join(" · ")))),
      h("button", { type: "button", class: "btn ghost small", onclick: () => detail(p) }, icon("edit"), t("details")));

    const been = D.places.filter((p) => p.kind === "been"), wish = D.places.filter((p) => p.kind === "wish");
    list.replaceChildren(...(D.places.length ? [
      been.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "⭐ " + t("map_been")), h("div", { class: "tl-items" }, been.map(row))) : null,
      wish.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "🌠 " + t("map_wish")), h("div", { class: "tl-items" }, wish.map(row))) : null,
    ] : [empty(t("map_empty"))]).filter(Boolean));

    paintMarkers();
  }

  function openPlaceSheet(at, kind0 = "wish") {
    let kind = kind0, emoji = kind0 === "home" ? "🏠" : kind0 === "been" ? "📍" : "🌠";
    let pick = at ? { name: at.name || "", country: at.country || "", lat: at.lat, lon: at.lon } : null;

    const linkIn = h("input", { type: "text", placeholder: t("map_link_ph"), dir: "ltr" });
    const q = h("input", { type: "search", placeholder: t("map_search_ph"), autocomplete: "off" });
    const res = h("div", { class: "geo-results" });
    const name = h("input", { type: "text", maxlength: 80, value: pick?.name || "", placeholder: kind === "home" ? t("map_home_name_ph") : t("map_name_ph") });
    const note = h("input", { type: "text", maxlength: 300, placeholder: t("map_note_ph") });
    const df = dateField(S.space?.calendar || "gregorian", null);
    const dateWrap = h("div", { class: "field", hidden: kind !== "been" }, h("label", null, t("map_when")), df.el);
    const err = h("p", { class: "error", role: "alert" });
    const chosen = h("p", { class: "muted small" }, pick ? `📍 ${pick.name || t("map_selected_point")}${pick.country ? " · " + pick.country : ""}` : t("map_pick_hint"));

    const resolveLink = async () => {
      if (!linkIn.value.trim()) return;
      err.textContent = "";
      chosen.textContent = "⏳ در حال خواندن موقعیت از لینک…";
      try {
        const d = await api.post("/api/geo/resolve", { url: linkIn.value.trim() });
        const rev = await reversePlace(d.lat, d.lon);
        pick = { name: rev?.name || name.value || t("map_selected_point"), country: rev?.country || "", lat: d.lat, lon: d.lon };
        if (!name.value.trim()) name.value = pick.name;
        chosen.textContent = `✅ ${pick.name}${pick.country ? " · " + pick.country : ""}`;
        toast(t("map_link_ok"));
      } catch {
        chosen.textContent = "";
        err.textContent = t("map_link_bad");
      }
    };

    const useGps = () => {
      if (!navigator.geolocation) return void (err.textContent = t("map_gps_fail"));
      chosen.textContent = "⏳ در حال دریافت موقعیت دقیق شما…";
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = pos.coords.latitude, lon = pos.coords.longitude;
        const rev = await reversePlace(lat, lon);
        pick = { name: rev?.name || t("map_my_home"), country: rev?.country || "", lat, lon };
        if (!name.value.trim()) name.value = pick.name;
        chosen.textContent = `✅ ${pick.name}${pick.country ? " · " + pick.country : ""}`;
      }, () => { chosen.textContent = ""; err.textContent = t("map_gps_fail"); }, { enableHighAccuracy: true, timeout: 10000 });
    };

    const search = async () => {
      if (q.value.trim().length < 2) return;
      res.replaceChildren(h("p", { class: "muted small" }, "…"));
      const items = await searchPlaces(q.value.trim());
      res.replaceChildren(...(items.length ? items.map((r) => h("button", {
        type: "button",
        onclick: () => {
          pick = { name: r.name, country: r.country || "", lat: r.lat, lon: r.lon };
          name.value = r.name;
          chosen.textContent = `📍 ${r.name}${r.country ? " · " + r.country : ""}`;
          res.replaceChildren();
        },
      }, `${r.name}${r.sub ? "، " + r.sub : ""}${r.country ? " · " + r.country : ""}`)) : [h("p", { class: "muted small" }, t("city_none"))]));
    };
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });

    const isHome = kind === "home";
    const kinds = isHome ? null : h("div", { class: "tl-chips" }, [["wish", "map_wish_one"], ["been", "map_been_one"]].map(([k, l]) =>
      h("button", {
        type: "button", class: "chip" + (k === kind ? " on" : ""),
        onclick: (ev) => {
          kind = k; emoji = k === "been" ? "📍" : "🌠";
          kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget));
          dateWrap.hidden = k !== "been";
        },
      }, t(l))));

    const em = isHome ? null : h("div", { class: "sk2-emojis" }, EMO.map((x) =>
      h("button", {
        type: "button", class: "chip",
        onclick: (ev) => { emoji = x; em.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); },
      }, x)));

    const s = sheet(isHome ? t("map_set_home_btn") : t("map_add"), h("form", {
      class: "stack",
      onsubmit: async (ev) => {
        ev.preventDefault(); err.textContent = "";
        if (!pick) return void (err.textContent = errMsg("bad_place"));
        try {
          await api.post("/api/places", {
            name: name.value || pick.name, country: pick.country, lat: pick.lat, lon: pick.lon,
            kind, emoji, note: note.value, visited_on: kind === "been" ? df.value || null : null,
          });
          s.close(); sfx.success?.();
          if (tempMarker && map) { map.removeLayer(tempMarker); tempMarker = null; }
          tapBar.hidden = true;
          map?.flyTo([pick.lat, pick.lon], isHome ? 15 : 13, { duration: 1.1 });
          const r = mapBox.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18, items: [isHome ? "🏠" : "📍", "✦", "★"] });
          await load();
        } catch (x) { err.textContent = errMsg(x.code, x.data); }
      },
    },
      h("div", { class: "field" },
        h("label", null, t("map_link_label")),
        h("div", { class: "row", style: { gap: "6px" } }, h("div", { class: "grow" }, linkIn), h("button", { type: "button", class: "btn ghost small", onclick: resolveLink }, t("map_link_btn"))),
        h("small", { class: "muted", style: { "line-height": "1.6", "margin-block-start": "4px" } }, t("map_link_help"))),
      h("button", { type: "button", class: "btn ghost small", onclick: useGps }, "🎯 ", t("map_use_gps")),
      h("div", { class: "field" }, h("label", null, t("map_search")), q),
      res,
      chosen,
      h("div", { class: "field" }, h("label", null, t("map_name")), name),
      kinds, dateWrap, em,
      isHome ? null : h("div", { class: "field" }, note),
      err,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, isHome ? t("save") : t("map_pin_it")))));
  }

  async function linkPhotos(p, parent) {
    let all = [];
    try { all = ((await api.get("/api/memories")).memories || []).filter((m) => m.kind === "photo"); } catch (e) { toast(errMsg(e.code, e.data), true); return; }
    const chosen = new Set((p.memories || []).map((m) => m.id));
    const grid = h("div", { class: "map-mem-strip", style: { "flex-wrap": "wrap", "overflow-x": "visible" } }, all.map((m) => {
      const cb = h("input", { type: "checkbox", checked: chosen.has(m.id), "aria-label": m.story || t("memory") });
      cb.addEventListener("change", () => { cb.checked ? chosen.add(m.id) : chosen.delete(m.id); });
      return h("label", { style: { position: "relative", display: "inline-block" } }, h("img", { src: m.thumb || m.url, alt: "", loading: "lazy", decoding: "async" }),
        h("span", { style: { position: "absolute", inset: "4px auto auto 4px" } }, cb));
    }));
    const s2 = sheet(t("map_link_photos"), h("div", { class: "stack" }, all.length ? grid : empty(t("map_photos_title")),
      h("div", { class: "actions" }, h("button", { type: "button", class: "btn", onclick: async () => {
        try { await api.post(`/api/places/${p.id}/memories`, { memory_ids: [...chosen] }); s2.close(); parent?.close?.(); toast(t("saved")); load(); }
        catch (e) { toast(errMsg(e.code, e.data), true); }
      } }, t("save")))));
  }

  function detail(p) {
    const nameIn = h("input", { type: "text", maxlength: 80, value: p.name, disabled: !p.mine });
    const noteIn = h("input", { type: "text", maxlength: 300, value: p.note || "", placeholder: t("map_note_ph"), disabled: !p.mine });
    const sh = sheet(p.emoji + " " + p.name, h("div", { class: "stack" },
      h("p", { class: "muted small" }, [p.country, p.kind === "been" ? t("map_been_one") + (p.visited_on ? " · " + fmtDate(p.visited_on, { dateStyle: "medium" }) : "") : t("map_wish_one"), p.who].filter(Boolean).join(" · ")),
      externalLinks(p.lat, p.lon),
      (p.memories || []).length ? h("div", { class: "field" }, h("label", null, t("map_photos_title")),
        h("div", { class: "map-mem-strip" }, p.memories.map((m) => h("img", { src: m.thumb, alt: m.story || "", loading: "lazy", decoding: "async",
          onclick: () => sheet(m.story || t("map_photos_title"), h("div", { class: "stack" }, h("img", { src: m.url, alt: m.story || "", style: { "max-inline-size": "100%", "border-radius": "14px" } }))) })))) : null,
      h("button", { type: "button", class: "btn ghost small", onclick: () => linkPhotos(p, sh) }, "📸 ", t("map_link_photos")),
      p.mine ? h("div", { class: "field" }, h("label", null, t("map_name")), nameIn) : null,
      p.mine ? h("div", { class: "field" }, h("label", null, t("note")), noteIn) : (p.note ? h("p", null, p.note) : null),
      h("div", { class: "actions wrap" },
        p.kind === "wish" ? h("button", {
          type: "button", class: "btn",
          onclick: async () => {
            await api.put("/api/places/" + p.id, { kind: "been", visited_on: new Date().toISOString().slice(0, 10) });
            sh.close(); sfx.success?.(); load();
          },
        }, icon("check"), t("map_we_went")) : null,
        p.mine ? h("button", {
          type: "button", class: "btn ghost",
          onclick: async () => {
            await api.put("/api/places/" + p.id, { name: nameIn.value, note: noteIn.value });
            sh.close(); toast(t("saved")); load();
          },
        }, icon("check"), t("save")) : null,
        p.mine ? h("button", {
          type: "button", class: "btn danger",
          onclick: async () => {
            if (!(await confirmBox(t("map_del_q")))) return;
            await api.del("/api/places/" + p.id); sh.close(); load();
          },
        }, icon("trash"), t("delete")) : null)));
  }

  const L = await ensureLeaflet();
  if (!L) {
    mapBox.replaceChildren(empty(t("map_geo_fail")));
    return;
  }
  map = L.map(mapBox, { zoomControl: true }).setView([32.4279, 53.6880], 5);
  linesLayer = L.layerGroup().addTo(map);
  pinsLayer = L.layerGroup().addTo(map);
  applyTiles();
  map.on("click", (e) => showTapSelection(e.latlng.lat, e.latlng.lng));

  await load();
  const myHome = (D?.homes || []).find((x) => x.mine);
  if (myHome) {
    map.setView([myHome.lat, myHome.lon], 14);
  } else if (S.user?.lat != null && S.user?.lon != null) {
    map.setView([S.user.lat, S.user.lon], 11);
  }
  return () => { map?.remove(); map = null; };
}
