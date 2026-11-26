# Cycle ranges + calendar fix (2026-11)

## 1. Calendar bug (some months broken)
Cause: the current-day cell used the generic class `today` (styled for the Home page: padding/margin/grid), which blew up the column widths — only the month containing today broke.
Fix: class renamed to `is-today`, grid columns `minmax(0,1fr)`, cells `min-width:0`, width capped on wide screens. Verified on 14 months at 360/390/1100 px.

## 2. User-entered ranges (migration V22, automatic)
Settings now hold `cycle_min/cycle_max` and `period_min/period_max` (0 = unset). `avg_cycle/avg_period` always follow the midpoint (old code keeps working). One-sided input becomes min=max; swapped input is corrected; out of 18–60 (cycle) / 2–10 (period) → 400.

## 3. Statistical model (`elysium/cycle_model.py`)
Distribution over cycle length = recency-weighted history + user range as a prior (fades with each logged cycle: 3·e^(−n/2.5) virtual cycles, floor 0.3) + sequence pattern (alternating / repeating / trend). Conditioned on "no period yet by day d". Next-cycle range = 80% interval; point = mean. Horizon via convolution (later cycles get wider). Calendar shows per-day start probability (shading, tap for %), soft period-length range, insights card with the distribution and "use my observed range" suggestion.
Safety: regular history (narrow posterior) keeps the old algorithm; the range prior only takes over when it matters (wide posterior, or the old estimate is already contradicted). Simulation: 80% interval coverage ≈ 0.79–0.90 with the prior vs 0.36–0.61 without it for ≤2 cycles.

Limits: calendar estimates, not medical advice; no hormone/BBT data.
