// One fan chart for both sites: the layout, the SVG and the label fitting.
// Slots are Ahnentafel numbers around the root (slot 1): ring k holds slots
// 2^k .. 2^(k+1)-1, the father of slot s is 2s, the mother 2s+1.
// Angles are radians over the upper half circle; 0 points right (the father's side).
(function (root) {
  const ringOf = (slot) => Math.floor(Math.log2(slot));

  // weighted: a known slot gets room for its own label (at least 1) or for all of
  // its known ancestors, and an unknown deepest slot keeps a thin sliver, so the
  // deep known lines stay readable while the unknown part stays visible as texture.
  // evenRings: the rings up to that number split into equal halves (the father's side
  // and the mother's side stay the same size); the weights apply from the next ring out
  function layout({ has, depth, weighted = true, sliver = 0.16, evenRings = 0 }) {
    const weights = new Map();
    const weight = (slot) => {
      if (weights.has(slot)) return weights.get(slot);
      let w;
      if (!weighted) w = 1;
      else if (ringOf(slot) === depth) w = has(slot) ? 1 : sliver;
      else {
        const parents = weight(2 * slot) + weight(2 * slot + 1);
        w = has(slot) ? Math.max(1, parents) : parents;
      }
      weights.set(slot, w);
      return w;
    };
    const out = new Map();
    const place = (slot, a0, a1) => {
      const ring = ringOf(slot);
      if (ring > 0) out.set(slot, { ring, a0, a1 });
      if (ring === depth) return;
      const even = ring + 1 <= evenRings;
      const father = even ? 1 : weight(2 * slot);
      const mother = even ? 1 : weight(2 * slot + 1);
      const split = a0 + ((a1 - a0) * father) / (father + mother);
      place(2 * slot, a0, split);
      place(2 * slot + 1, split, a1);
    };
    place(1, 0, Math.PI);
    return out;
  }

  const fmt = (n) => Number(n.toFixed(2));
  const esc = (text) =>
    String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function wedgePath(cx, cy, r0, r1, a0, a1) {
    const pt = (r, a) => `${fmt(cx + r * Math.cos(a))},${fmt(cy - r * Math.sin(a))}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${pt(r1, a0)} A${r1},${r1} 0 ${large} 0 ${pt(r1, a1)} L${pt(r0, a1)} A${r0},${r0} 0 ${large} 1 ${pt(r0, a0)} Z`;
  }

  // the text block: name lines, then an optional smaller line (years, "כנראה")
  function labelText({ lines, sub, alt }, x, y, turn, width, height, size) {
    const all = sub ? [...lines, sub] : lines;
    const spans = all
      .map((line, i) => {
        const first = i === 0 ? -((all.length - 1) * 1.1) / 2 : 1.1;
        const cls = sub && i === all.length - 1 ? ' class="fan-sub"' : "";
        return `<tspan x="0" dy="${fmt(first)}em"${cls}>${esc(line)}</tspan>`;
      })
      .join("");
    const short = alt ? ` data-alt="${esc(alt)}"` : "";
    return `<text transform="translate(${fmt(x)} ${fmt(y)}) rotate(${fmt(turn)})" font-size="${size}" data-width="${fmt(width)}" data-height="${fmt(height)}"${short} dominant-baseline="central">${spans}</text>`;
  }

  // options: see the plan (docs/plans/2026-12-25-plan-3-visual-redesign.md, Task 1)
  function svg(options) {
    const {
      depth,
      rings,
      person,
      label,
      tint,
      emptyTint = () => null,
      selected = null,
      center = null,
      weighted = true,
      sliver = 0.16,
      evenRings = 0,
      fontSizes = [],
      pad = 8,
      labelRings = depth,
      tangentRings = 2,
      className = "fan",
      ariaLabel = "",
    } = options;
    const radius = rings[depth];
    const cx = radius + pad;
    const cy = radius + pad;
    const has = (slot) => Boolean(person(slot));
    const spans = layout({ has, depth, weighted, sliver, evenRings });
    let wedges = "";
    let marked = "";
    for (const [slot, { ring, a0, a1 }] of spans) {
      const r0 = rings[ring - 1];
      const r1 = rings[ring];
      const path = `<path d="${wedgePath(cx, cy, r0, r1, a0, a1)}"/>`;
      const p = person(slot);
      const attrs = `data-slot="${slot}" data-ring="${ring}"`;
      if (!p) {
        const fill = emptyTint(slot);
        if (fill) wedges += `<g class="wedge empty" ${attrs} fill="${fill}">${path}</g>`;
        continue;
      }
      const middle = (a0 + a1) / 2;
      const deg = (middle * 180) / Math.PI;
      const mid = (r0 + r1) / 2;
      const x = cx + mid * Math.cos(middle);
      const y = cy - mid * Math.sin(middle);
      const thick = r1 - r0;
      const arc = (a1 - a0) * mid;
      // wide wedges (and the rings up to tangentRings) read along the arc, narrow ones along the radius
      const along = ring <= tangentRings || arc > thick * 1.6;
      let text = "";
      if (ring <= labelRings) {
        const lab = label(p, ring);
        const size = fontSizes[ring] || Math.max(11, 24 - ring * 1.6);
        text = along
          ? labelText(lab, x, y, 90 - deg, Math.min(arc, 2 * mid * Math.sin(Math.min(a1 - a0, Math.PI / 2) / 2)) * 0.86, thick - 12, size)
          : labelText(lab, x, y, deg > 90 ? 180 - deg : -deg, thick - 12, (a1 - a0) * r0 * 0.92, size);
      }
      const cls = `wedge person${p.hyp ? " hyp" : ""}${p.probable ? " probable" : ""}${p.line ? ` line-${p.line}` : ""}`;
      wedges += `<g class="${cls}" ${attrs} data-person="${esc(p.id)}" fill="${tint(slot, p)}" tabindex="0" role="button" aria-label="${esc(p.name)}"><title>${esc(p.name)}</title>${path}${text}</g>`;
      if (slot === selected) marked = `<path class="fan-sel" d="${wedgePath(cx, cy, r0, r1, a0, a1)}"/>`;
    }
    let middle = "";
    if (center) {
      const r = rings[0];
      const shape = `<path d="M${cx + r},${cy} A${r},${r} 0 0 0 ${cx - r},${cy} Z"/>`;
      const text = labelText({ lines: center.lines, sub: center.sub }, cx, cy - r * 0.42, 0, r * 1.5, r * 0.8, center.size || 26);
      const who = center.id
        ? ` data-slot="1" data-person="${esc(center.id)}" tabindex="0" role="button" aria-label="${esc(center.lines.join(" "))}"`
        : "";
      middle = `<g class="fan-center${center.id ? " person" : ""}"${who}>${shape}${text}</g>`;
    }
    const width = 2 * (radius + pad);
    const height = radius + 2 * pad;
    return `<svg class="${className}" viewBox="0 0 ${fmt(width)} ${fmt(height)}" role="group"${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ""}>${wedges}${middle}${marked}</svg>`;
  }

  // shrink each label until it fits the room its wedge has (needs a rendered SVG);
  // a label smaller than 7 SVG units, or than minPx screen pixels when given, is hidden.
  // A label with a shorter form (label().alt) takes it when the full one would shrink below
  // 60% of its size or below the smallest readable size.
  function fit(svgElement, { minPx = 0 } = {}) {
    const toScreen = minPx ? svgElement.getBoundingClientRect().width / svgElement.viewBox.baseVal.width : 1;
    const smallest = Math.max(7, minPx / (toScreen || 1));
    svgElement.querySelectorAll("text[data-width]").forEach((text) => {
      const size = Number(text.dataset.size || text.getAttribute("font-size"));
      text.dataset.size = size;
      text.removeAttribute("visibility");
      const scaleOf = () => {
        const lines = [...text.children];
        const widest = Math.max(...lines.map((line) => line.getComputedTextLength()), 1);
        return Math.min(1, text.dataset.width / widest, text.dataset.height / (lines.length * size * 1.1));
      };
      text.setAttribute("font-size", size);
      let scale = scaleOf();
      if (text.dataset.alt && (scale < 0.6 || size * scale < smallest)) {
        text.firstElementChild.textContent = text.dataset.alt;
        scale = scaleOf();
      }
      text.setAttribute("font-size", fmt(size * scale));
      if (size * scale < smallest) text.setAttribute("visibility", "hidden");
    });
  }

  root.FanChart = { layout, svg, fit, ringOf, wedgePath };
})(typeof window !== "undefined" ? window : globalThis);
