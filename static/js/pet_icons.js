// آیکون‌های SVG اختصاصی و رنگ‌پذیر برای کمد لباس و فروشگاه دکور پت
import { h } from "./ui.js";

const SWATCH_HEX = {
  rose: ["#ff7aa8", "#e0507f"], blue: ["#4da3ff", "#2f7fd6"], green: ["#52c47a", "#2f9a58"],
  purple: ["#9a7cff", "#6d55d1"], gold: ["#f0b84f", "#c98d24"], red: ["#e8564a", "#b53328"],
  teal: ["#35c2c2", "#1f8f94"], orange: ["#ff9442", "#d96a16"], black: ["#4a4d5a", "#26282f"], white: ["#f8fafc", "#cbd5e1"],
};

const DEFAULTS = {
  cape: ["#c9384a", "#922230"], hoodie: ["#9a7cff", "#6d55d1"], bowtie: ["#44507a", "#2c3550"],
  overalls: ["#4a78c2", "#2f568f"], cap: ["#f97b22", "#c85a10"], bow: ["#ff6b9d", "#d93f78"],
  w_chair: ["#a8323e", "#7a1f2b"], l_chair: ["#2f7a5f", "#1f5744"],
  rug: ["#8a4b2e", "#d9985f"], w_rug: ["#8e2f3e", "#d9a58a"], l_rug: ["#2f5a4a", "#c8b57a"],
  g_blanket: ["#d9534f", "#ffffff"], b_towel: ["#2fa7c9", "#ffffff"],
};

const MAT_IDS = new Set(["rug", "w_rug", "l_rug", "g_blanket", "b_towel"]);

function svgMarkup(id, c1, c2) {
  switch (id) {
    case "cape":
      return `<svg viewBox="0 0 48 48"><path d="M16 11 Q24 15 32 11 L41 40 Q32 44 24 40 Q16 44 7 40 Z" fill="${c1}" stroke="${c2}" stroke-width="2" stroke-linejoin="round"/><ellipse cx="24" cy="11" rx="9" ry="3.5" fill="${c2}"/><circle cx="24" cy="14" r="3" fill="#ffd23f"/></svg>`;
    case "hoodie":
      return `<svg viewBox="0 0 48 48"><path d="M14 14 Q24 6 34 14 L41 26 L35 29 L33 22 L33 40 L15 40 L15 22 L13 29 L7 26 Z" fill="${c1}" stroke="${c2}" stroke-width="2" stroke-linejoin="round"/><rect x="18" y="29" width="12" height="7" rx="3" fill="${c2}"/><path d="M21 15 V24 M27 15 V24" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    case "bowtie":
      return `<svg viewBox="0 0 48 48"><path d="M21 24 L8 15 Q5 24 8 33 Z M27 24 L40 15 Q43 24 40 33 Z" fill="${c1}" stroke="${c2}" stroke-width="2" stroke-linejoin="round"/><rect x="20" y="19" width="8" height="10" rx="3.5" fill="${c2}"/></svg>`;
    case "overalls":
      return `<svg viewBox="0 0 48 48"><path d="M16 10 H20 V19 H28 V10 H32 V22 H35 V41 H26 V31 H22 V41 H13 V22 H16 Z" fill="${c1}" stroke="${c2}" stroke-width="2" stroke-linejoin="round"/><rect x="19" y="22" width="10" height="6" rx="2" fill="${c2}"/><circle cx="18" cy="19" r="2" fill="#ffd23f"/><circle cx="30" cy="19" r="2" fill="#ffd23f"/></svg>`;
    case "cap":
      return `<svg viewBox="0 0 48 48"><path d="M10 28 C10 15 34 15 36 28 Z" fill="${c1}" stroke="${c2}" stroke-width="2"/><path d="M9 28 Q26 24 43 30 Q36 35 12 31 Z" fill="${c2}"/><circle cx="23" cy="16" r="2.2" fill="${c2}"/></svg>`;
    case "bow":
      return `<svg viewBox="0 0 48 48"><path d="M24 24 C16 12 5 14 7 24 C5 34 16 36 24 24 Z M24 24 C32 12 43 14 41 24 C43 34 32 36 24 24 Z" fill="${c1}" stroke="${c2}" stroke-width="1.8"/><circle cx="24" cy="24" r="4.5" fill="${c2}"/></svg>`;
    case "w_wreath":
      return `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="14" fill="none" stroke="#2d8a4e" stroke-width="8"/><circle cx="24" cy="24" r="14" fill="none" stroke="#45b36b" stroke-width="3" stroke-dasharray="5 4"/><circle cx="15" cy="15" r="2.5" fill="#e8564a"/><circle cx="33" cy="16" r="2.5" fill="#e8564a"/><circle cx="34" cy="30" r="2.5" fill="#ffd23f"/><path d="M24 36 L17 44 L21 38 L24 36 L27 38 L31 44 Z" fill="#e8564a"/><circle cx="24" cy="36" r="3.5" fill="#d23b3b"/></svg>`;
    case "w_chair":
    case "l_chair":
      return `<svg viewBox="0 0 48 48"><rect x="11" y="10" width="26" height="19" rx="6" fill="${c2}"/><rect x="7" y="21" width="8" height="17" rx="4" fill="${c1}"/><rect x="33" y="21" width="8" height="17" rx="4" fill="${c1}"/><rect x="13" y="24" width="22" height="13" rx="4" fill="${c1}"/><path d="M12 38 V42 M36 38 V42" stroke="#5c3d2e" stroke-width="3" stroke-linecap="round"/></svg>`;
    default:
      return "";
  }
}

export function itemIconEl(id, fallbackEmoji, colorKey) {
  const [c1, c2] = SWATCH_HEX[colorKey] || DEFAULTS[id] || ["#cbd5e1", "#94a3b8"];
  if (MAT_IDS.has(id)) {
    const striped = id === "b_towel" || id === "g_blanket";
    const bg = striped
      ? `repeating-linear-gradient(135deg, ${c1} 0 7px, ${c2} 7px 14px)`
      : `radial-gradient(circle, ${c2} 22%, ${c1} 72%)`;
    return h("span", { class: "em pet-mat-swatch", style: { background: bg, "border-color": c2 } });
  }
  const svg = svgMarkup(id, c1, c2);
  if (svg) {
    const el = h("span", { class: "em pet-svg-ic" });
    el.innerHTML = svg;
    return el;
  }
  return h("span", { class: "em" }, fallbackEmoji || "✨");
}
