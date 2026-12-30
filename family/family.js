// The family story site. Works offline, opened straight from disk.
const DATA = window.FAMILY_DATA;
const THIS_YEAR = new Date().getFullYear();

const esc = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// a number range keeps its order inside a right-to-left line
const ltrRanges = (text) => text.replace(/\d+(?:\s*[–\/-]\s*\d+)+/g, '<bdi dir="ltr">$&</bdi>');

// without "(nickname)" and "לבית ..." so it fits a wedge or a step; the full name stays elsewhere
const shortName = (name) => name.replace(/\([^)]*\)/g, "").replace(/ לבית .*/, "").trim();

// one word per line, at most three lines
function nameLines(name) {
  const words = shortName(name).split(/\s+/);
  return words.length > 3 ? [words[0], words[1], words.slice(2).join(" ")] : words;
}

function initials(person) {
  // "הזקן" (the elder) and memorial marks like ז"ל are not part of the name
  const words = shortName(person.name).split(/\s+/).filter((word) => word !== "הזקן" && !word.includes('"'));
  return words[0][0] + (words.length > 1 ? words.at(-1)[0] : "");
}

const childrenNames = () => DATA.children.map((id) => DATA.people[id].name).join(" ו");

// ---------- generations ----------

// ids of the people g generations above the children (Ahnentafel slots 2^g .. 2^(g+1)-1),
// on the chosen side
function generationIds(g, chosen = sideNow) {
  if (g === 0) return DATA.children;
  return Object.entries(DATA.fan)
    .filter(([slot]) => Number(slot) >= 2 ** g && Number(slot) < 2 ** (g + 1) && onSide(slotSide(Number(slot)), chosen))
    .map(([, id]) => id);
}

function yearsOf(people, field) {
  return people.flatMap((person) =>
    (person[field].match(/\d{4}/g) || []).map((year) => ({
      year: Number(year),
      unsure: person.probable || /כנראה|ייתכן|סביב|שנות|–/.test(person[field]),
      id: person.id,
    })),
  );
}

function earliest(years) {
  return years.sort((a, b) => a.year - b.year || a.unsure - b.unsure)[0];
}

// a person's earliest birth year; with only a death year, they reach "until" that year
function reach(person) {
  if (!person) return null;
  const born = earliest(yearsOf([person], "born"));
  const found = born || earliest(yearsOf([person], "died"));
  return found ? { ...found, until: !born } : null;
}

const reachOf = ({ year, unsure, until }) => `${unsure ? "כנראה " : ""}${until ? "עד " : ""}${year}`;

function generationName(g) {
  const near = [childrenNames(), "אבא ואמא", "סבים וסבתות", "סבים וסבתות רבא"];
  return near[g] || `${g} דורות אחורה`;
}

// depth above the children and side, from the person's fan slot; null for people not in the fan
function fanPlace(id) {
  const slot = Number(Object.keys(DATA.fan).find((key) => DATA.fan[key] === id));
  return slot ? { slot, depth: Math.floor(Math.log2(slot)), father: slot % 2 === 0 } : null;
}

function relationOf(id) {
  const place = fanPlace(id);
  if (!place) return null;
  const { depth, father } = place;
  if (depth === 1) return father ? "אבא" : "אמא";
  const grand = father ? "סבא" : "סבתא";
  if (depth === 2) return grand;
  if (depth === 3) return `${grand} רבא`;
  return `${grand} מלפני ${depth} דורות`;
}

// the relation as a card shows it; a sibling's husband or wife is named through the sibling
const relationWord = (person) => relationOf(person.id) || person.spouseLine;

// which side a person sits on, said the way the switch above the stairs says it
const sideWord = (person) => ({ father: "מצד אבא", mother: "מצד אמא" })[person.side] || "";

// and as a page says it, from the children: "סבא רבא של יואב וגלי, מצד אבא". Dad and mum
// themselves are nobody's side, so they are said without one.
function relationLine(person) {
  const relation = relationOf(person.id);
  if (!relation) return person.spouseLine;
  const side = fanPlace(person.id).depth > 1 ? sideWord(person) : "";
  return `${relation} של ${childrenNames()}${side ? `, ${side}` : ""}`;
}

// people outside the fan sit one generation below a parent who is in it, beside a spouse or
// a sibling, one generation above a child or below a parent placed that way; null (inner call) or the oldest group when none helps
function generationOf(person, viaFamily = true, seen = null) {
  const own = fanPlace(person.id);
  if (own) return own.depth;
  const parent = fanPlace(person.father) || fanPlace(person.mother);
  if (parent) return parent.depth - 1;
  if (!viaFamily) return null;
  // children are followed down any number of steps, so the parents of a fan person's spouse
  // (Mindl, Yaakov's first wife, and the Frysz family) still get a generation
  const top = !seen;
  seen = seen || new Set();
  if (seen.has(person.id)) return null;
  seen.add(person.id);
  // a sibling with no parents in the tree (Chava, Mina's sister) sits beside the sibling
  for (const id of [...(person.spouses || []), ...(person.siblings || [])]) {
    const g = DATA.people[id] ? generationOf(DATA.people[id], false) : null;
    if (g !== null) return g;
  }
  for (const id of person.children) {
    const g = DATA.people[id] ? generationOf(DATA.people[id], true, seen) : null;
    if (g !== null) return g + 1;
  }
  // and parents up, so a cousin's child (Maor, Dubi's son) sits one generation below the parent
  for (const id of [person.father, person.mother]) {
    const g = DATA.people[id] ? generationOf(DATA.people[id], true, seen) : null;
    if (g !== null) return g - 1;
  }
  return top ? DATA.generations : null;
}

// ---------- shared pieces ----------

// a face to show in a circle: the person's own photo, or the marked face in a group photo
function faceOf(person) {
  if (person.photo) return { src: person.photo, x: 50, y: 50, zoom: 1 };
  const marked = person.pictures.find((picture) => picture.kind === "photo" && picture.marker);
  return marked ? { src: marked.src, x: Number(marked.marker.x), y: Number(marked.marker.y), zoom: 6 } : null;
}

// a monogram circle, or the face when we have one; "one" keeps a single letter (the first name's)
function medallion(person, size = "", one = false) {
  const face = faceOf(person);
  if (face) {
    return `<span class="medallion face ${size} line-${person.line}" aria-hidden="true"><img src="${esc(face.src)}" alt="" style="--x:${face.x};--y:${face.y};--zoom:${face.zoom}" /></span>`;
  }
  const letters = one ? initials(person)[0] : initials(person);
  return `<span class="medallion ${size} line-${person.line}" aria-hidden="true"><span class="initials">${letters}</span></span>`;
}

function avatar(person) {
  return medallion(person, "small");
}

// a living person's page shows only their name and photos, so it exists only when there are photos
const hasPage = (person) => !person.living || Boolean(person.photo || person.pictures.length);

function personLink(id) {
  const person = DATA.people[id];
  if (!person) return "";
  return !hasPage(person)
    ? `<span class="chip">${person.name}</span>`
    : `<a class="chip" href="#story/${id}">${person.name}</a>`;
}

const unsureOf = (value, probable) => probable || /כנראה|בערך|ייתכן|סביב|שנות|–/.test(value);

function factLine(label, value, probable) {
  if (!value) return "";
  const unsure = probable && !value.includes("כנראה") ? "כנראה " : "";
  // "נספה בשואה" and the like already say what happened
  const prefix = /^(נספ|נפטר)/.test(value) ? "" : `${label}: `;
  return `<p class="fact">${prefix}${unsure}${ltrRanges(value)}</p>`;
}

function contextCard({ fromYear, toYear, place, textHe }, open = false) {
  const when = fromYear === toYear ? fromYear : `${fromYear}–${toYear}`;
  return `<details class="context"${open ? " open" : ""}><summary>${place}, ${ltrRanges(String(when))}</summary><p>${ltrRanges(textHe)}</p></details>`;
}

// pictures of the places in a person's "מה קרה אז?" cards (then or today): the first picture of
// each card in time order, then the next ones, three at most so the open book stays balanced
const PLACE_PICTURES = 3;
function placePicturesHtml(cards) {
  const rounds = Math.max(0, ...cards.map((card) => (card.pictures || []).length));
  const picked = [];
  for (let r = 0; r < rounds; r++) cards.forEach((card) => card.pictures?.[r] && picked.push(card.pictures[r]));
  const figures = picked
    .slice(0, PLACE_PICTURES)
    .map(
      (picture) =>
        `<figure class="place-pic"><button type="button" class="zoom" data-caption="${esc(picture.caption)}"><img src="${esc(picture.src)}" alt="${esc(picture.caption)}" /></button><figcaption>${esc(picture.caption)}<small>${esc(picture.credit)}</small></figcaption></figure>`,
    )
    .join("");
  return figures && section("המקומות בסיפור", `<div class="place-pics">${figures}</div>`, "place-block");
}

function section(title, content, cls = "") {
  return content ? `<div class="block ${cls}"><h3>${title}</h3>${content}</div>` : "";
}

const ARROW = {
  // drawn, so the direction never flips with the text direction
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
};

// ---------- the side switch: all the family, dad's side or mom's side ----------

const SIDES = [
  ["all", "כל המשפחה"],
  ["father", "הצד של אבא"],
  ["mother", "הצד של אמא"],
];
const SIDE_KEY = "familySide";

// storage can be blocked or hold anything, and the page works without it
function savedSide() {
  try {
    const saved = localStorage.getItem(SIDE_KEY);
    return SIDES.some(([side]) => side === saved) ? saved : "all";
  } catch {
    return "all";
  }
}
let sideNow = savedSide();

const sideSwitchHtml = () =>
  `<div class="sides" role="group" aria-label="איזה צד להציג">${SIDES.map(
    ([side, label]) => `<button type="button" data-side="${side}" aria-pressed="${side === sideNow}">${label}</button>`,
  ).join("")}</div>`;

const slotSide = (slot) => (onMotherSide(slot) ? "mother" : "father");
// "both" belongs to either side
const onSide = (side, chosen = sideNow) => chosen === "all" || side === chosen || side === "both";

// ---------- home: the generations staircase ----------

// the children's monogram: the first letters of their names
const CHILDREN_MONO = `<span class="medallion line-neutral" aria-hidden="true"><span class="initials">${DATA.children
  .map((id) => DATA.people[id].name[0])
  .join("")}</span></span>`;

// the staircase walks one line, each step a parent of the step above: from the children
// down to the oldest known ancestor, the deepest fan slot with the earliest year
// (a birth year before a death-only year, then the lower slot)
function stairPath(side = sideNow) {
  const slots = Object.keys(DATA.fan)
    .map(Number)
    .filter((slot) => DATA.people[DATA.fan[slot]] && onSide(slotSide(slot), side));
  if (!slots.length) return [];
  const deepest = Math.max(...slots.map(FanChart.ringOf));
  const key = (slot) => {
    const found = reach(DATA.people[DATA.fan[slot]]);
    return found ? [found.until ? 1 : 0, found.year, found.unsure ? 1 : 0, slot] : [2, 0, 0, slot];
  };
  const order = (a, b) => {
    const [ka, kb] = [key(a), key(b)];
    const i = ka.findIndex((x, j) => x !== kb[j]);
    return ka[i] - kb[i];
  };
  const end = slots.filter((slot) => FanChart.ringOf(slot) === deepest).sort(order)[0];
  // ring g of the path is the end slot's ancestor g generations above the children
  return Array.from({ length: deepest + 1 }, (_, g) => end >> (deepest - g));
}

function stairStep(g, path, side) {
  const living = g === 0 || generationIds(g, side).some((id) => DATA.people[id]?.living);
  const who = g === 0 ? null : DATA.people[DATA.fan[path[g]]] || null;
  return { g, living, found: living ? null : reach(who), who };
}

// a living generation says who they are instead of a year
const nearWord = (g, who) => (g > 0 && g <= 2 && who && relationOf(who.id)) || "היום";

// a step's name fits one line: the first and the last name ("וולף הזקן", "צפורה ברנבלט")
function stepName(person) {
  const words = shortName(person.name).split(/\s+/);
  return words.length > 2 ? `${words[0]} ${words.at(-1)}` : words.join(" ");
}

function stepHtml({ g, living, found, who }, last) {
  const name = g === 0 ? childrenNames() : who ? stepName(who) : "";
  const mono = who ? medallion(who, "", true) : CHILDREN_MONO;
  let year;
  if (living) year = nearWord(g, who);
  else if (found) {
    // an unsure year is "~1760" (the legend under the stairs says "~ = כנראה", and a screen
    // reader hears the word); a death-only year says "עד"
    const until = found.until ? "<small>עד</small>" : "";
    const unsure = found.unsure ? '<span class="sr">כנראה </span><span class="about" aria-hidden="true">~</span>' : "";
    year = `${until}<bdi dir="ltr">${unsure}${found.year}</bdi>`;
  } else year = "?";
  return `<li><button type="button" class="step${last ? " last" : ""}${living ? " living" : ""}" data-gen="${g}"${who ? ` data-person="${esc(who.id)}"` : ""} aria-pressed="false" style="--i:${g}"><span class="shade"></span><span class="yr">${year}</span>${mono}<span class="nm">${name}</span></button></li>`;
}

function stairCard({ g, living, found, who }) {
  if (!who) {
    return `<div class="card-in">${CHILDREN_MONO}<div><p class="rel">היום</p><h3>${childrenNames()}</h3><p>כאן מתחילים, ויורדים במדרגות אל העבר.</p></div></div>`;
  }
  const when = living ? nearWord(g, who) : found ? reachOf(found) : "";
  const relation = relationOf(who.id);
  const first = who.story ? who.story.split(/(?<=\.)\s/)[0] : "";
  return `<div class="card-in">${medallion(who)}<div>
    <p class="rel">${g} דורות אחורה${when ? ` · ${ltrRanges(when)}` : ""}</p>
    <h3>${shortName(who.name)}</h3>
    ${relation ? `<p class="card-relation">${relationLine(who)}</p>` : ""}
    ${first ? `<p>${ltrRanges(first)}</p>` : ""}
    ${hasPage(who) ? `<a class="go-story" href="#story/${who.id}">${who.living ? "לתמונות" : "לסיפור"}</a>` : ""}
  </div></div>`;
}

// how many years back the bottom step reaches; a death-only year says so
function yearsBack(steps) {
  const step = steps.findLast((one) => one.found);
  if (!step) return null;
  const { year, unsure, until } = step.found;
  const name = shortName(step.who.name);
  return { years: THIS_YEAR - year, unsure, to: until ? `עד ${name}, שנפטר/ה ב-${year}` : `עד ${name}` };
}

// "כל המשפחה" shows both sides, each its own staircase, counter and card; one side shows one
const STAIR_SIDES = { father: "הצד של אבא", mother: "הצד של אמא" };

function renderStairs() {
  const two = sideNow === "all";
  const sides = two ? ["father", "mother"] : [sideNow];
  const box = document.getElementById("stairsSides");
  box.classList.toggle("two", two);
  box.innerHTML = sides
    .map(
      (side) =>
        `<div class="stairs-side" data-stairs="${side}">${two ? `<h3 class="stairs-side-title">${STAIR_SIDES[side]}</h3><div class="counter"></div>` : ""}<ol class="stairs"></ol><div class="stair-card" aria-live="polite"></div></div>`,
    )
    .join("");
  let unsure = false;
  for (const side of sides) {
    const column = box.querySelector(`[data-stairs="${side}"]`);
    const path = stairPath(side);
    const steps = Array.from({ length: Math.max(1, path.length) }, (_, g) => stairStep(g, path, side));
    const list = column.querySelector(".stairs");
    list.style.setProperty("--steps", steps.length);
    list.innerHTML = steps.map((step, i) => stepHtml(step, i === steps.length - 1)).join("");
    const card = column.querySelector(".stair-card");
    const choose = (g) => {
      list.querySelectorAll(".step").forEach((el) => el.setAttribute("aria-pressed", String(Number(el.dataset.gen) === g)));
      card.innerHTML = stairCard(steps[g]);
    };
    list.addEventListener("click", (event) => {
      const step = event.target.closest(".step");
      if (step) choose(Number(step.dataset.gen));
    });
    choose(steps.length - 1);
    unsure ||= steps.some((step) => step.found?.unsure);

    const back = yearsBack(steps);
    (two ? column.querySelector(".counter") : document.getElementById("counter")).innerHTML = back
      ? `<span class="num">${back.years}</span><span class="lbl"><b>שנים אחורה${back.unsure ? ", כנראה" : ""}</b>${back.to}</span>`
      : "";
  }
  // the two sides have a counter each
  if (two) document.getElementById("counter").innerHTML = "";
  document.getElementById("stairsLegend").hidden = !unsure;
}

// ---------- fan chart ----------

// warm tints per family line, and a darker ring for the monograms
const FAN_TINTS = {
  barenblat: "#E3CFAE",
  gurtler: "#C6D3BA",
  cohen: "#C2CEDB",
  marko: "#C2CEDB",
  hasid: "#BFD9D6",
  kleiman: "#DBC3D1",
  neutral: "#ECE5D8",
};
const EMPTY_TINT = "#F3ECDF";
// places still to find are drawn only this close to the middle; further out they would be noise
const EMPTY_RINGS = 3;
// outer radius of each ring (index 0 is the middle), per number of generations shown
const FAN_RINGS = {
  3: [66, 166, 262, 350],
  5: [84, 172, 262, 350, 432, 508],
  9: [72, 150, 228, 302, 370, 432, 488, 538, 582, 622],
};
const FAN_FONTS = {
  3: [0, 34, 32, 30],
  5: [0, 34, 30, 26, 22, 19],
  9: [0, 26, 24, 22, 20, 18, 16, 15, 14, 13],
};
const LINE_LEGEND = [
  ["barenblat", "ברנבלט"],
  ["gurtler", "גורטלר"],
  ["cohen", "כהן ומרקו"],
  ["hasid", "חסיד"],
  ["kleiman", "קליימן"],
];

let fanDepth = null;
const isPhone = () => window.innerWidth < 700;
// a phone shows 3 generations, big enough to read, and lists the deeper ones below the fan
const fanDepths = () => (isPhone() ? [3] : [3, 5, 9]);
// a label smaller than this on screen is hidden; its wedge still opens the card
const fanMinPx = () => (isPhone() ? 12 : 9);

// the name on a wedge: one line, never one word per line. Parents and grandparents go by
// their role and first name (or nickname) ("סבא מוטי"); the inner rings by two names, with
// the first name alone when two do not fit; the outer rings by the first name
function fanLabel(person, ring, withRole) {
  const words = shortName(person.name).split(/\s+/);
  if (withRole && ring <= 2) {
    const nick = (person.name.match(/\(([\u0590-\u05FF'"]+)\)/) || [])[1];
    const role = relationOf(person.id);
    return { lines: [`${role ? `${role} ` : ""}${nick || words[0]}`] };
  }
  if (ring <= 3 && words.length > 1) return { lines: [words.slice(0, 2).join(" ")], alt: words[0] };
  return { lines: [words[0]] };
}

// a relative slot on the mother's side of the chart
const onMotherSide = (rel) => rel >> (FanChart.ringOf(rel) - 1) === 3;

// while none of the mother's ancestors is known, her side beyond her own wedge is one calm
// hatched area, "the next chapter", instead of rows of empty places
function motherUnknown(depth, personAt) {
  if (depth < 2 || !personAt(3)) return false;
  for (let rel = 6; rel < 2 ** (depth + 1); rel++) if (onMotherSide(rel) && personAt(rel)) return false;
  return true;
}

function nextChapter(rings, depth) {
  const pad = 8;
  const c = rings[depth] + pad;
  const area = FanChart.wedgePath(c, c, rings[1], rings[depth], Math.PI / 2, Math.PI);
  const r = (rings[1] + rings[depth]) / 2;
  const angle = (3 * Math.PI) / 4;
  const x = (c + r * Math.cos(angle)).toFixed(1);
  const y = (c - r * Math.sin(angle)).toFixed(1);
  const size = Math.round(Math.max(22, rings[depth] * 0.045));
  // along the arc, like the names
  return `<defs><pattern id="fan-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="12" height="12" fill="#F7F0E3"/><line x1="0" y1="0" x2="0" y2="12" stroke="#EEE2CD" stroke-width="3"/></pattern></defs>
    <g class="next-chapter-area"><path d="${area}" fill="url(#fan-hatch)"/>
    <text transform="translate(${x} ${y}) rotate(-45)" text-anchor="middle" dominant-baseline="central"><tspan class="chapter-of" x="0" dy="-0.7em" font-size="${Math.round(size * 0.72)}">המשפחה של אמא</tspan><tspan class="next-chapter" x="0" dy="1.3em" font-size="${size}">הפרק הבא</tspan></text></g>`;
}
let fanRoot = 1;

function relSlotToAbs(root, rel) {
  const ring = FanChart.ringOf(rel);
  return root * 2 ** ring + (rel - 2 ** ring);
}

function fanCard(person, slot) {
  const relation = slot === 1 ? "" : relationOf(person.id);
  const facts = person.living
    ? ""
    : `${factLine("לידה", person.born, person.probable)}${factLine("פטירה", person.died, person.probable)}`;
  return `<button type="button" class="card-x" aria-label="סגירה">×</button>
    ${relation ? `<p class="eyebrow">${relation}</p>` : ""}
    <h3>${person.name}</h3>
    ${facts}
    ${hasPage(person) ? `<a class="go-story" href="#story/${person.id}">${person.living ? "לתמונות" : "לסיפור"}</a>` : ""}`;
}

// the generations the fan does not show, one list per generation
function deepList(depth) {
  const rows = [];
  for (let g = depth + 1; g < DATA.generations; g++) {
    const items = generationIds(g)
      .map((id) => DATA.people[id])
      .filter(Boolean)
      .map((person) => {
        const year = (person.born.match(/\d{4}/) || [""])[0];
        const when = year ? `${unsureOf(person.born, person.probable) ? "כנראה " : ""}${year}` : person.probable ? "כנראה" : "";
        return `<li><i class="swatch line-${person.line}"></i><a href="#story/${person.id}">${shortName(person.name)}</a><span>${when}</span></li>`;
      })
      .join("");
    if (items) rows.push(`<div class="deep-gen"><h4>${generationName(g)}</h4><ul>${items}</ul></div>`);
  }
  return rows.length
    ? `<section class="deep"><h3>ועוד אחורה בזמן</h3><p>המניפה מראה ${depth} דורות. כאן כל השאר, דור אחרי דור.</p><div class="deep-gens">${rows.join("")}</div></section>`
    : "";
}

function renderFan(rootSlot = 1, depth) {
  const body = document.querySelector('[data-view="fan"] .view-body');
  const offered = fanDepths();
  fanDepth = depth || fanDepth || (isPhone() ? 3 : 9);
  if (!offered.includes(fanDepth)) fanDepth = offered.at(-1);
  const root = DATA.people[DATA.fan[rootSlot]] ? rootSlot : 1;
  fanRoot = root;
  const rootPerson = root > 1 ? DATA.people[DATA.fan[root]] : null;
  const personAt = (rel) => {
    const abs = relSlotToAbs(root, rel);
    const person = DATA.people[DATA.fan[abs]];
    return person ? { ...person, line: DATA.lineOfSlot[abs] || person.line } : null;
  };
  const hatch = root === 1 && motherUnknown(fanDepth, personAt);
  const svg = FanChart.svg({
    depth: fanDepth,
    rings: FAN_RINGS[fanDepth],
    fontSizes: FAN_FONTS[fanDepth],
    // a whole unknown branch weighs no more than one thin sliver, so the known people get the room
    sliver: 0.16 / 2 ** (fanDepth - 2),
    // the father's side and the mother's side are always the same size
    evenRings: 1,
    // the inner rings read along the arc, like the words of a rainbow
    tangentRings: 3,
    person: personAt,
    label: (person, ring) => fanLabel(person, ring, root === 1),
    tint: (slot, person) => FAN_TINTS[person.line] || FAN_TINTS.neutral,
    // the places still to find show faintly near the middle only, and not under the next chapter
    emptyTint: (rel) => (FanChart.ringOf(rel) > EMPTY_RINGS || (hatch && onMotherSide(rel)) ? null : EMPTY_TINT),
    center: rootPerson
      ? { lines: nameLines(rootPerson.name), id: rootPerson.id, size: 24 }
      : { lines: DATA.children.map((id, i) => (i ? "ו" : "") + DATA.people[id].name), size: 28 },
    className: "fan",
    ariaLabel: "מניפת האבות והאמהות",
  });
  const chapter = hatch ? nextChapter(FAN_RINGS[fanDepth], fanDepth) : "";
  const depthButtons =
    offered.length < 2
      ? ""
      : offered
          .map((d) => `<button type="button" data-depth="${d}" aria-pressed="${d === fanDepth}">${d === 9 ? "כל 9" : `${d} דורות`}</button>`)
          .join("");
  const legend = LINE_LEGEND.map(([line, name]) => `<li><i class="swatch line-${line}"></i>${name}</li>`).join("");
  body.innerHTML = `
    <header class="view-head center">
      <p class="eyebrow">העץ</p>
      <h1>המניפה של המשפחה</h1>
      <p class="sub">כל קשת היא דור. ככל שמתרחקים מהמרכז, חוזרים אחורה בזמן. לוחצים על שם כדי לפגוש אותו.</p>
      ${depthButtons && `<div class="gens" role="group" aria-label="כמה דורות להציג">${depthButtons}</div>`}
      ${sideSwitchHtml()}
    </header>
    <p class="fan-sides">אבא בצד ימין, אמא בצד שמאל</p>
    <div class="fan-stage">
      <div class="fan-scroll">${svg.replace(/<g class="fan-center/, `${chapter}$&`)}</div>
      <aside class="fan-card" hidden aria-live="polite"></aside>
    </div>
    <div class="fan-tools">
      <button type="button" id="recenter" aria-pressed="false">להתקרב לאדם</button>
      ${root > 1 ? '<a class="fan-full" href="#fan">למניפה המלאה</a>' : ""}
    </div>
    <p class="fan-hint" aria-live="polite"></p>
    <ul class="legend">${legend}<li><i class="swatch empty"></i>עוד לא מצאנו</li></ul>
    ${root === 1 ? deepList(fanDepth) : ""}`;

  const chart = body.querySelector("svg.fan");
  // the chart numbers slots around its own middle; the page uses the children's numbering
  // a fan opened on someone of the other side stays whole: dimming it would dim everything
  const dimming = root === 1 || onSide(slotSide(root));
  chart.querySelectorAll("[data-slot]").forEach((el) => {
    const slot = relSlotToAbs(root, Number(el.dataset.slot));
    el.dataset.slot = slot;
    if (dimming && slot > 1 && !onSide(slotSide(slot))) el.classList.add("is-other-side");
  });
  FanChart.fit(chart, { minPx: fanMinPx() });
  // the next chapter stays readable on a small screen
  const toScreen = chart.getBoundingClientRect().width / chart.viewBox.baseVal.width || 1;
  chart.querySelectorAll(".next-chapter-area tspan").forEach((span) => {
    const least = (span.matches(".next-chapter") ? 16 : 13) / toScreen;
    if (Number(span.getAttribute("font-size")) < least) span.setAttribute("font-size", least.toFixed(1));
  });
  if (document.fonts) document.fonts.ready.then(() => chart.isConnected && FanChart.fit(chart, { minPx: fanMinPx() }));

  body.querySelectorAll("[data-depth]").forEach((button) =>
    button.addEventListener("click", () => renderFan(fanRoot, Number(button.dataset.depth))),
  );

  const card = body.querySelector(".fan-card");
  const closeCard = () => {
    card.hidden = true;
    chart.querySelectorAll(".chosen").forEach((el) => el.classList.remove("chosen"));
  };
  card.addEventListener("click", (event) => event.target.closest(".card-x") && closeCard());

  const recenter = body.querySelector("#recenter");
  let recentering = false;
  recenter.addEventListener("click", () => {
    recentering = !recentering;
    recenter.setAttribute("aria-pressed", String(recentering));
    body.querySelector(".fan-hint").textContent = recentering ? "עכשיו לוחצים על מישהו במניפה" : "";
  });

  const choose = (event) => {
    const target = event.target.closest(".person");
    if (!target) return;
    if (target.matches(".fan-center")) return openStory(target.dataset.person);
    if (recentering) return showView("fan", target.dataset.slot);
    closeCard();
    target.classList.add("chosen");
    card.innerHTML = fanCard(DATA.people[target.dataset.person], Number(target.dataset.slot));
    card.hidden = false;
  };
  chart.addEventListener("click", choose);
  chart.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    choose(event);
  });
}

// ---------- stories: the book ----------

// the book's pages: people with a story, from the children outward along the fan, then the rest
function pageOrder() {
  const seen = new Set();
  const order = [];
  const add = (person) => {
    if (person && !person.living && person.story && !seen.has(person.id)) {
      seen.add(person.id);
      order.push(person.id);
    }
  };
  Object.keys(DATA.fan)
    .map(Number)
    .sort((a, b) => a - b)
    .forEach((slot) => add(DATA.people[DATA.fan[slot]]));
  Object.values(DATA.people)
    .filter((person) => !seen.has(person.id))
    .sort((a, b) => generationOf(a) - generationOf(b))
    .forEach(add);
  return order;
}

function frame(picture, cls) {
  const marker = picture.marker
    ? `<span class="marker" style="left:${Number(picture.marker.x)}%;top:${Number(picture.marker.y)}%"><i></i><b>${esc(picture.marker.label)}</b></span>`
    : "";
  return `<figure class="frame ${cls} ${picture.kind}"><span class="tape ${cls === "small" ? "l" : "r"}"></span><div class="pic"><button type="button" class="zoom" data-caption="${esc(picture.caption)}"><img src="${esc(picture.src)}" alt="${esc(picture.caption)}" /></button>${marker}</div>${picture.caption ? `<figcaption>${esc(picture.caption)}</figcaption>` : ""}</figure>`;
}

// a person's pictures across the spreads of their book: the first spread keeps the pages at a
// normal height (the pile of two), the rest go on album spreads, four each; a single
// picture left over stays on the first spread rather than open a spread of its own
const FIRST_SPREAD = 2;
const PER_SPREAD = 4;
function albumOf(person) {
  const all = [
    ...(person.photo ? [{ src: person.photo, kind: "photo", caption: "" }] : []),
    ...person.pictures.filter((picture) => picture.kind === "photo"),
    ...person.pictures.filter((picture) => picture.kind === "document"),
  ];
  const first = all.length === FIRST_SPREAD + 1 ? all.length : FIRST_SPREAD;
  const leaves = [];
  for (let i = first; i < all.length; i += PER_SPREAD) leaves.push(all.slice(i, i + PER_SPREAD));
  return { first: all.slice(0, first), leaves };
}

const spreadCount = (person) => 1 + albumOf(person).leaves.length;

// the spreads the arrows walk: the whole book for a person in it, else only the person's own
function bookSpreads(person) {
  const order = pageOrder();
  const ids = order.includes(person.id) ? order : [person.id];
  return ids.flatMap((id) => Array.from({ length: spreadCount(DATA.people[id]) }, (_, i) => ({ id, n: i + 1 })));
}

// faces before documents: photos first, else a monogram, then the documents
function picturesHtml(person, pictures = albumOf(person).first) {
  const photos = pictures.filter((picture) => picture.kind === "photo");
  const documents = pictures.filter((picture) => picture.kind === "document");
  const first = photos.length
    ? `<div class="photos${photos.length > 1 ? " two" : ""}">${photos
        .slice(0, 2)
        .reverse()
        .map((picture, i, list) => frame(picture, list.length > 1 && i === 0 ? "small" : "main"))
        .join("")}</div>${photos.slice(2).map((picture) => frame(picture, "main")).join("")}`
    : `<div class="medallion-wrap">${medallion(person, "large")}</div>`;
  return `<div class="pictures">${first}${documents.map((picture) => frame(picture, "doc")).join("")}</div>`;
}

function stamp(label, value, probable) {
  if (!value) return "";
  const year = (value.match(/\d{4}/) || [])[0];
  const big = year ? `<b>${unsureOf(value, probable) ? "<small>כנראה</small>" : ""}${year}</b>` : "";
  return `<div class="stamp">${big}${factLine(label, value, probable)}</div>`;
}

// an album spread: two pages of pictures, each with the person's name as a running head
function albumHtml(person, pictures) {
  const pageOf = (pics) =>
    `<section class="page album-page">${
      pics.length ? `<p class="running-head">${person.name}</p>${pics.map((picture) => frame(picture, picture.kind === "document" ? "doc" : "main")).join("")}` : ""
    }</section>`;
  const half = Math.ceil(pictures.length / 2);
  return `<div class="book album">${pageOf(pictures.slice(0, half))}${pageOf(pictures.slice(half))}</div>`;
}

function spreadHtml(person, n = 1) {
  const id = person.id;
  const spreads = bookSpreads(person);
  const index = spreads.findIndex((spread) => spread.id === id && spread.n === n);
  const relation = relationLine(person);
  const g = generationOf(person);
  // a living person's page has no generation count: it would be the only number on it
  const eyebrow = person.living ? "" : [g > 0 && g < DATA.generations ? `${g} דורות אחורה` : "", person.places[0] || ""].filter(Boolean).join(" · ");
  const places = person.places.map((place) => `<span class="chip">${place}</span>`).join("");
  const relatives = (ids) => {
    const links = ids.map(personLink).join("");
    return links && `<div class="chips">${links}</div>`;
  };
  const word = person.newWord
    ? `<aside class="new-word"><span class="tag">מילה חדשה</span><p><b>${person.newWord.word}</b> · ${ltrRanges(person.newWord.meaning)}</p></aside>`
    : "";
  // the first "מה קרה אז?" card is open, the others open on a tap
  const contexts = DATA.timeContext.filter((card) => card.people.includes(id));
  const cards = contexts.map((card, i) => contextCard(card, i === 0)).join("");
  const pager =
    spreads.length < 2
      ? ""
      : `<nav class="pager" aria-label="דפדוף בספר">
      <button type="button" class="prev" aria-label="העמוד הקודם" ${index === 0 ? "disabled" : ""}>${ARROW.right}</button>
      <div class="pager-mid"><span class="count">עמוד ${index + 1} מתוך ${spreads.length}</span><span class="progress"><i style="width:${((index + 1) / spreads.length) * 100}%"></i></span></div>
      <button type="button" class="next" aria-label="העמוד הבא" ${index === spreads.length - 1 ? "disabled" : ""}>${ARROW.left}</button>
    </nav>`;
  const leaf = n > 1 ? albumHtml(person, albumOf(person).leaves[n - 2]) : "";
  return `
    <div class="spread-wrap">
      ${leaf || `<div class="book">
        <article class="page page-text story">
          ${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ""}
          <h2>${person.name}</h2>
          ${relation ? `<p class="relation">${relation}</p>` : ""}
          ${person.story ? `<p class="story-text lead">${ltrRanges(person.story)}</p>` : ""}
          ${word}
          ${section("מה קרה אז?", cards, "contexts")}
        </article>
        <aside class="page page-art">
          ${picturesHtml(person)}
          <div class="stamps">${stamp("לידה", person.born, person.probable)}${stamp("פטירה", person.died, person.probable)}</div>
          ${places && `<div class="chips places">${places}</div>`}
          ${placePicturesHtml(contexts)}
          <div class="relatives">
            ${section("ההורים", relatives([person.father, person.mother]))}
            ${section("הילדים", relatives(person.children))}
          </div>
        </aside>
      </div>`}
      ${pager}
      <p class="to-list"><a class="all-stories" href="#stories">לכל הסיפורים</a></p>
    </div>`;
}

// the spread on show, so the arrows know where they are even after a hand-typed page number
let current = null;

function renderStory(id, n = 1) {
  const body = document.querySelector('[data-view="story"] .view-body');
  const person = id && Object.hasOwn(DATA.people, id) ? DATA.people[id] : null;
  current = null;
  if (!person) return renderStoryList(body);
  if (!hasPage(person)) {
    body.innerHTML = `<h2 class="living-name">${person.name}</h2>`;
    return;
  }
  current = { id, n: Math.min(Math.max(1, n), spreadCount(person)) };
  body.innerHTML = spreadHtml(person, current.n);
  if (current.n === 1) balancePages(body);
  body.querySelector(".prev")?.addEventListener("click", () => turnPage(-1));
  body.querySelector(".next")?.addEventListener("click", () => turnPage(1));
}

// on an open book (two pages side by side) the parents and children go on the page that keeps
// the two pages closest in length; once the pictures have their size
function balancePages(body) {
  const book = body.querySelector(".book");
  const [text, art] = [book.querySelector(".page-text"), book.querySelector(".page-art")];
  const family = book.querySelector(".relatives");
  const length = (page) => page.lastElementChild.getBoundingClientRect().bottom - page.getBoundingClientRect().top;
  const place = () => {
    if (!family.isConnected || getComputedStyle(book).display !== "grid") return;
    art.append(family);
    const here = Math.abs(length(art) - length(text));
    text.append(family);
    const there = Math.abs(length(art) - length(text));
    if (here <= there) art.append(family);
  };
  place();
  Promise.all([...book.querySelectorAll("img")].map((img) => img.decode().catch(() => {}))).then(place);
}

// the id of the open spread, or null when the story view shows something else
function openSpreadId() {
  const view = document.querySelector('[data-view="story"]');
  if (view.hidden || !view.querySelector(".book")) return null;
  return location.hash.slice(1).split("/")[1] || null;
}

const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");
let turning = false;

function turnPage(delta) {
  if (turning || !current || !openSpreadId()) return;
  const spreads = bookSpreads(DATA.people[current.id]);
  const index = spreads.findIndex((spread) => spread.id === current.id && spread.n === current.n);
  const next = spreads[index + delta];
  if (!next) return;
  // on an open book the page turns over the spine; on a phone the new page just slides in
  const oldBook = document.querySelector('[data-view="story"] .book');
  const before = !REDUCED_MOTION.matches && getComputedStyle(oldBook).display === "grid" ? oldBook.cloneNode(true) : null;
  openStory(next.id, next.n);
  const after = document.querySelector('[data-view="story"] .book');
  if (before && after) flip(before, after, delta);
}

// the turning leaf: forward (to the left, as in a Hebrew book) the left page lifts over the
// spine with the old page on its front and the new right page on its back; backward mirrors it.
// The old page it uncovers stays in place under the leaf until the turn ends.
function flip(oldBook, newBook, delta) {
  const [oldRight, oldLeft] = oldBook.children;
  const [newRight, newLeft] = newBook.children;
  const face = (page, cls) => {
    const el = document.createElement("div");
    el.className = `leaf-face ${cls}`;
    el.append(page.cloneNode(true));
    return el;
  };
  const forward = delta > 0;
  const still = face(forward ? oldRight : oldLeft, `still ${forward ? "right" : "left"}`);
  const leaf = document.createElement("div");
  leaf.className = `leaf ${forward ? "left" : "right"}`;
  leaf.append(face(forward ? oldLeft : oldRight, "front"), face(forward ? newRight : newLeft, "back"));
  newBook.classList.add("turned");
  newBook.append(still, leaf);
  turning = true;
  const done = () => {
    still.remove();
    leaf.remove();
    turning = false;
  };
  leaf
    .animate([{ transform: "rotateY(0deg)" }, { transform: `rotateY(${forward ? 180 : -180}deg)` }], { duration: 650, easing: "ease-in-out" })
    .finished.then(done, done);
}

function storyCard(person, hidden = false) {
  const relation = relationWord(person);
  return `<a class="story-card" href="#story/${person.id}"${hidden ? " hidden" : ""}>${avatar(person)}<span class="who"><span class="nm">${person.name}</span>${
    relation ? `<span class="relation">${relation}</span>` : ""
  }</span></a>`;
}

// the picture a person's card shows: a face first, else their first picture
function cardPicture(person) {
  if (person.photo) return { src: person.photo, caption: "" };
  return person.pictures.find((picture) => picture.kind === "photo") || person.pictures[0] || null;
}

// one card per picture: a couple who share a headstone or a wedding record share a card
function featureCard(people) {
  const picture = cardPicture(people[0]);
  const names = people
    .map((person) => {
      const relation = relationWord(person);
      return `<a class="who" href="#story/${person.id}"><span class="nm">${shortName(person.name)}</span>${
        relation ? `<span class="relation">${relation}</span>` : ""
      }</a>`;
    })
    .join("");
  return `<div class="story-feature${picture.kind === "photo" ? " face" : ""}"><a class="pic" href="#story/${people[0].id}" tabindex="-1" aria-hidden="true"><img src="${esc(picture.src)}" alt="" loading="lazy"${picture.marker ? ` style="object-position:${Number(picture.marker.x)}% ${Number(picture.marker.y)}%"` : ""} /></a><div class="names">${names}</div></div>`;
}

// a long generation shows this many cards and a button for the rest
const groupShown = () => (isPhone() ? 4 : 8);

function renderStoryList(body) {
  const groups = new Map();
  const isAncestor = (person) => Boolean(fanPlace(person.id));
  const dead = Object.values(DATA.people).filter((person) => !person.living);
  dead
    .sort((a, b) => isAncestor(b) - isAncestor(a))
    .forEach((person) => {
      const g = generationOf(person);
      groups.set(g, [...(groups.get(g) || []), person]);
    });
  // faces first: the people we have a picture of, the ones with a photo before the ones with a document
  const pictured = dead
    .filter(cardPicture)
    .sort((a, b) => (cardPicture(b).kind === "photo") - (cardPicture(a).kind === "photo") || generationOf(a) - generationOf(b));
  const byPicture = new Map();
  pictured.forEach((person) => {
    const { src } = cardPicture(person);
    byPicture.set(src, [...(byPicture.get(src) || []), person]);
  });
  const featured = byPicture.size
    ? `<section class="featured"><h2>עם תמונות</h2><div class="feature-list">${[...byPicture.values()].map(featureCard).join("")}</div></section>`
    : "";
  const sections = [...groups]
    .sort(([a], [b]) => a - b)
    .map(([g, people]) => {
      const title = g < 4 ? `הדור של ${generationName(g)}` : generationName(g);
      // one more card than the limit is shown rather than a button for a single card
      const fold = people.length > groupShown() + 1;
      const cards = people.map((person, i) => storyCard(person, fold && i >= groupShown())).join("");
      const more = fold
        ? `<button type="button" class="more" aria-expanded="false">ועוד ${people.length - groupShown()}</button>`
        : "";
      return `<section class="group" data-gen="${g}"><h2>${title}</h2><div class="story-list">${cards}</div>${more}</section>`;
    })
    .join("");
  body.innerHTML = `
    <header class="view-head">
      <p class="eyebrow">תוכן העניינים</p>
      <h1>הסיפורים</h1>
      <p class="sub">כל עמוד בספר הוא אדם אחד. מתחילים קרוב, אצל סבא וסבתא, ויורדים אחורה בזמן.</p>
    </header>
    ${featured}${sections}`;
  // "ועוד N" opens the rest of the generation and moves the focus to the first card it showed
  const unfold = (button, focus) => {
    const hidden = [...button.closest(".group").querySelectorAll(".story-card[hidden]")];
    hidden.forEach((card) => card.removeAttribute("hidden"));
    button.setAttribute("aria-expanded", "true");
    button.hidden = true;
    if (focus) hidden[0]?.focus();
  };
  body.querySelectorAll(".more").forEach((button) => button.addEventListener("click", () => unfold(button, true)));
  // remember where we were, for the way back
  body.querySelectorAll(".story-card, .story-feature a").forEach((card) =>
    card.addEventListener("click", () =>
      history.replaceState({ scroll: window.scrollY, open: [...body.querySelectorAll('.more[aria-expanded="true"]')].map((b) => b.closest(".group").dataset.gen) }, ""),
    ),
  );
  // coming back, the generations that were open are open again
  (history.state?.open || []).forEach((g) => {
    const button = body.querySelector(`.group[data-gen="${g}"] .more`);
    if (button) unfold(button, false);
  });
}

// arrow keys and a sideways swipe turn the pages; the next page lies to the left, as in a Hebrew book
document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (document.body.classList.contains("lightbox-open")) return;
  if (!openSpreadId()) return;
  if (event.key === "ArrowLeft") turnPage(1);
  if (event.key === "ArrowRight") turnPage(-1);
});

let swipeStart = null;
document.addEventListener(
  "touchstart",
  (event) => {
    swipeStart = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  },
  { passive: true },
);
document.addEventListener("touchend", (event) => {
  if (!swipeStart || !openSpreadId()) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipeStart.x;
  const dy = touch.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) turnPage(dx > 0 ? 1 : -1);
});

// ---------- journeys map ----------

// equirectangular, lon 0..45 and lat 28..58, squeezed for the middle latitude
const MAP_WIDTH = 670;
const MAP_HEIGHT = 600;
const project = (lat, lon) => [(lon * MAP_WIDTH) / 45, ((58 - lat) * MAP_HEIGHT) / 30];

// the part of the map the journeys use (projected units): France and the Baltic down to Israel
const MAP_VIEW = [30, 30, 596, 558];

// plain country and sea names, roughly where they are
const MAP_COUNTRIES = [
  ["צרפת", 46.6, 4.2],
  ["ברית המועצות", 53.4, 34],
  ["רומניה", 46.3, 27.5],
  ["הים התיכון", 33.9, 24],
  ["הים השחור", 42.8, 35.5],
  ["ישראל", 30.5, 35.9],
];

// a simple hand-drawn coastline, [lon, lat] points: the seas over a land background, then the
// islands over the seas. Rough on purpose, only so the routes cross land and sea where they did
const MAP_SEAS = [
  // the Mediterranean, the Adriatic and the Aegean
  [[10, 37.3], [10, 34], [11, 33.2], [12.5, 32.8], [15.2, 32.3], [15.5, 31], [17, 30.6], [19, 30.3], [20.1, 31.2],
    [20, 32.1], [21.5, 32.9], [23, 32.6], [25, 31.6], [27.2, 31.3], [29.9, 31.2], [31, 31.6], [32.3, 31.2], [33.5, 31.1],
    [34.2, 31.3], [34.6, 31.8], [34.9, 32.4], [35, 32.8], [35.1, 33.1], [35.5, 33.9], [35.9, 34.9], [35.8, 35.8],
    [35.9, 36.3], [36.2, 36.6], [35.6, 36.6], [34.6, 36.8], [34, 36.3], [32.8, 36], [32, 36.5], [30.6, 36.85],
    [30.4, 36.2], [29.1, 36.6], [28, 36.8], [27.4, 37.3], [27.2, 38], [26.8, 38.4], [26.3, 38.7], [26.8, 39.3],
    [26.1, 39.5], [26.2, 40], [26.7, 40.4], [26, 40.7], [25, 40.9], [24, 40.8], [23.7, 40.3], [22.9, 40.6],
    [22.6, 40], [23, 39.3], [22.9, 38.9], [24, 38.2], [23.7, 37.9], [23.2, 37.5], [22.8, 36.5], [22.5, 36.4],
    [22.1, 36.9], [21.7, 36.8], [21.6, 37.6], [21.1, 37.9], [21.3, 38.3], [20.7, 38.8], [20.2, 39.6], [19.4, 40.4],
    [19.4, 41.8], [18.5, 42.5], [17, 43.2], [15.9, 43.6], [15.2, 44.2], [14.5, 45.2], [13.6, 45.6], [12.4, 45.4],
    [12.3, 44.5], [13.6, 43.5], [14.3, 42.4], [16, 41.5], [17.2, 40.9], [18.5, 40.1], [18.3, 39.8], [17.2, 40.4],
    [16.6, 39.6], [17.1, 39], [16.5, 38.4], [15.7, 37.9], [16, 38.7], [15.6, 40], [14.3, 40.8], [13, 41.2],
    [12, 41.9], [11, 42.4], [10.5, 43], [10.2, 43.9], [10, 44], [8.8, 44.4], [7.5, 43.8], [6.2, 43.1], [5.3, 43.3],
    // the Gulf of Lion, the coast of Spain and back along Africa
    [4.4, 43.4], [3.7, 43.4], [3.1, 43], [3.2, 42.4], [2.9, 41.9], [2.2, 41.4], [0.9, 41], [0.7, 40.6], [-0.3, 39.5],
    [0.2, 38.8], [-1, 37.6], [-1, 35.6], [0.3, 36], [1.5, 36.5], [3, 36.8], [5, 36.7], [6.5, 37], [8, 36.9], [9.7, 37.3]],
  // the Black Sea
  [[29.1, 41.2], [28, 41.9], [27.9, 42.7], [28, 43.4], [28.6, 43.8], [28.8, 44.5], [29.6, 45.2], [30.6, 46.5],
    [31.6, 46.6], [32.5, 46.1], [33.6, 45.9], [32.6, 45.4], [33.6, 44.5], [34.5, 44.5], [35.5, 45], [36.6, 45.2],
    [37.5, 44.7], [38.5, 44.3], [39.7, 43.5], [41.6, 41.6], [41, 41], [39.7, 41], [37.9, 41], [36.3, 41.3],
    [35, 42], [33.3, 42], [31.5, 41.3], [30, 41.1]],
  // the Baltic
  [[10, 54.4], [11, 54], [12.2, 54.2], [13.4, 54.6], [14.2, 53.9], [16, 54.3], [17.5, 54.8], [18.6, 54.4],
    [19.6, 54.4], [21.1, 55.7], [21, 56.6], [21.6, 57.5], [22.6, 57.75], [23.3, 57], [24.1, 57], [24.4, 58],
    [16.7, 58], [16.6, 57], [16, 56.2], [14.4, 56], [14.2, 55.4], [12.9, 55.4], [12.5, 56], [11.8, 58],
    [10.6, 57.7], [10.3, 57], [10.9, 56.4], [10.2, 55.6], [10, 55]],
  // the North Sea and the Channel, up to the coast of England
  [[-1, 58], [8, 58], [8.2, 56.6], [8.1, 55.5], [8.6, 54.9], [8.8, 54.3], [8.9, 53.9], [8, 53.6], [7, 53.5],
    [5.5, 53.3], [4.7, 52.8], [4.3, 52], [3.6, 51.4], [2.5, 51.1], [1.6, 50.9], [1.5, 50.2], [0.2, 49.7], [-1, 49.6],
    [-1, 50.7], [0.3, 50.8], [1, 51], [1.4, 51.4], [1.7, 52.7], [0.3, 53.1], [0, 53.6], [-0.5, 54.4], [-1, 54.6]],
  // the gulfs of Suez and Aqaba
  [[32.55, 29.95], [32.7, 29.6], [33.3, 28.6], [33.7, 28], [33.9, 28], [33.2, 28.95], [32.75, 29.9]],
  [[34.4, 28], [34.9, 29.5], [35, 29.45], [34.7, 28]],
];
const MAP_ISLANDS = [
  // Cyprus, Crete, Sicily, Sardinia, Corsica
  [[32.3, 35.1], [32.9, 35.4], [33.6, 35.35], [34.6, 35.7], [34, 35], [33, 34.6], [32.5, 34.7]],
  [[23.5, 35.3], [24.5, 35.4], [26.3, 35.3], [26.1, 35], [24.7, 34.95], [23.6, 35.2]],
  [[12.4, 37.8], [13.3, 38.2], [15.6, 38.3], [15.1, 37.3], [15.1, 36.7], [14.3, 37], [12.6, 37.6]],
  [[8.4, 39.1], [8.2, 40.6], [9.2, 41.25], [9.8, 40.5], [9.6, 39.2], [9, 39]],
  [[8.6, 41.6], [8.6, 42.4], [9.3, 43], [9.55, 42.1], [9.2, 41.4]],
];
const shapePath = (points) =>
  `M${points.map(([lon, lat]) => project(lat, lon).map((n) => n.toFixed(1)).join(",")).join("L")}Z`;

// where a stop's name sits next to its dot, so names do not cover each other; a name used at two
// places (Germany) is told apart by its coordinates
const STOP_LABEL_OFFSETS = {
  "גרמניה 51.2,10.4": [-58, 6],
  "גרמניה 53.9288,10.8081": [58, 6],
  חיפה: [-84, 4],
  טבריה: [30, -32],
  בוקרשט: [64, 0],
  קפריסין: [-62, 4],
  קרסנוברוד: [0, 48],
  // 18 ק"מ מקרסנוברוד, והנקודות כמעט נוגעות: השם יורד נמוך יותר ונסוג שמאלה
  "טומשוב לובלסקי": [-60, 86],
  אפיקים: [56, 8],
  "סט, צרפת": [36, 52],
  לוצק: [44, 26],
};

const validStops = (journey) =>
  journey.stops.filter((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lon));

// one leg of a route, bent to the side; the way back bends to the other side
function leg(from, to, bend) {
  const [px, py] = project(from.lat, from.lon);
  const [x, y] = project(to.lat, to.lon);
  const length = Math.hypot(x - px, y - py) || 1;
  const cx = (px + x) / 2 + (bend * (y - py)) / length;
  const cy = (py + y) / 2 - (bend * (x - px)) / length;
  return `Q${cx},${cy} ${x},${y}`;
}

const turnedBack = (stops, i) => i > 0 && stops[i - 1].turnedBack;

// each journey bends by a different amount, so shared legs stay apart; the leg after a stop
// where the ship was turned back is left out, and drawn by backPaths. A secondStart stop is where
// the other traveller set out: no line runs to it, and both starts lead to the stop after it
function routePath(stops, bend) {
  const moveTo = (stop) => `M${project(stop.lat, stop.lon)}`;
  return stops
    .map((stop, i) => {
      if (!i || turnedBack(stops, i) || stop.secondStart) return moveTo(stop);
      const step = leg(stops[i - 1], stop, bend);
      return stops[i - 1].secondStart ? `${step} ${moveTo(stops[i - 2])} ${leg(stops[i - 2], stop, bend)}` : step;
    })
    .join(" ");
}

function backPaths(journey, bend) {
  const stops = validStops(journey);
  return stops
    .map((stop, i) => {
      if (!turnedBack(stops, i)) return "";
      const [x, y] = project(stops[i - 1].lat, stops[i - 1].lon);
      return `<path class="route-back" data-journey="${journey.id}" marker-end="url(#back-arrow)" d="M${x},${y} ${leg(stops[i - 1], stop, bend)}"/>`;
    })
    .join("");
}

// every place a journey stops at, named at its true position; one name can mark two places
function stopPlaces(journeys) {
  const places = new Map(journeys.flatMap(validStops).map((stop) => [`${stop.placeHe}@${stop.lat},${stop.lon}`, stop]));
  return [...places.values()]
    .map(({ placeHe: name, lat, lon }) => {
      const [x, y] = project(lat, lon);
      const [dx, dy] = STOP_LABEL_OFFSETS[`${name} ${lat},${lon}`] || STOP_LABEL_OFFSETS[name] || [0, -30];
      return `<g class="place" data-place="${name}"><circle cx="${x}" cy="${y}" r="5"/><text x="${x + dx}" y="${y + dy}">${name}</text></g>`;
    })
    .join("");
}

// Haifa's marker sits to the left of its dot (in marker spacings), so the Tiberias and Afikim
// markers fit on their own dots beside it
const MARKER_OFFSETS = { חיפה: -0.85 };

// numbered markers, larger on a phone where the wide map is drawn small; a second visit to a
// place sits under the first, and one that would cover an earlier one moves aside
function stopMarkers(stops) {
  const r = matchMedia("(max-width: 640px)").matches ? 20 : 14;
  const space = 2 * r + 4;
  const placed = [];
  return stops
    .map((stop, i) => {
      let [x, y] = project(stop.lat, stop.lon);
      x += (MARKER_OFFSETS[stop.placeHe] || 0) * space;
      if (stops.findIndex((other) => other.lat === stop.lat && other.lon === stop.lon) < i) y += space;
      while (placed.some(([px, py]) => Math.hypot(x - px, y - py) < space)) x += space;
      placed.push([x, y]);
      return `<g class="stop"><circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y}">${i + 1}</text></g>`;
    })
    .join("");
}

// the side all of a journey's travellers share, else it belongs to both
function journeySide(journey) {
  const sides = new Set(journey.people.map((id) => DATA.people[id]?.side));
  return sides.size === 1 ? [...sides][0] || "both" : "both";
}

function renderJourneys() {
  const body = document.querySelector('[data-view="journeys"] .view-body');
  const countries = MAP_COUNTRIES.map(([name, lat, lon]) => {
    const [x, y] = project(lat, lon);
    return `<text class="country" x="${x}" y="${y}">${name}</text>`;
  }).join("");
  const bendOf = (i) => (i - (DATA.journeys.length - 1) / 2) * 30;
  const shown = DATA.journeys.filter((journey) => onSide(journeySide(journey)));
  // the bend comes from the place in the whole list, so a route looks the same on every side
  const routes = DATA.journeys
    .map((journey, i) =>
      shown.includes(journey)
        ? `<path class="route" data-journey="${journey.id}" d="${routePath(validStops(journey), bendOf(i))}"/>${backPaths(journey, bendOf(i))}`
        : "",
    )
    .join("");
  const buttons = shown
    .map((journey) => `<button type="button" data-journey="${journey.id}">${journey.titleHe}</button>`)
    .join("");
  body.innerHTML = `
    <header class="view-head">
      <p class="eyebrow">המסע</p>
      <h1>מפת המסעות</h1>
      <p class="sub">לוחצים על מסע ורואים את התחנות.</p>
      ${sideSwitchHtml()}
    </header>
    <div class="journey-layout">
      <div class="map-card">
        <svg class="map" viewBox="${MAP_VIEW.join(" ")}" role="img" aria-label="מפה של המסעות">
          <defs>${["back-arrow", "back-arrow-chosen"].map((id) => `<marker id="${id}" viewBox="0 0 10 10" refX="26" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0L10,5L0,10Z"/></marker>`).join("")}</defs>
          <rect class="land" x="-200" y="-200" width="${MAP_WIDTH + 400}" height="${MAP_HEIGHT + 400}"/>
          ${MAP_SEAS.map((sea) => `<path class="sea" d="${shapePath(sea)}"/>`).join("")}
          ${MAP_ISLANDS.map((island) => `<path class="island" d="${shapePath(island)}"/>`).join("")}
          ${countries}${routes}${stopPlaces(shown)}<g class="stops"></g>
        </svg>
      </div>
      <div class="journey-side">
        <div class="journey-buttons">${buttons}</div>
        <div class="journey-info" aria-live="polite"></div>
      </div>
    </div>`;

  const select = (id) => {
    const journey = DATA.journeys.find((item) => item.id === id);
    if (!journey) return;
    const stops = validStops(journey);
    body.querySelectorAll("[data-journey]").forEach((el) => {
      const chosen = el.dataset.journey === id;
      el.classList.toggle("chosen", chosen);
      if (el.tagName === "BUTTON") el.setAttribute("aria-pressed", String(chosen));
    });
    body.querySelector(".stops").innerHTML = stopMarkers(stops);
    const items = stops
      .map(
        (stop) =>
          `<li>${stop.probable ? "כנראה " : ""}${stop.placeHe}${stop.year ? `, ${stop.year}` : ""}${stop.note ? `<span class="stop-note">${stop.note}</span>` : ""}</li>`,
      )
      .join("");
    body.querySelector(".journey-info").innerHTML =
      `<ol class="stop-list">${items}</ol><h3>מי נסע?</h3><div class="chips people">${journey.people.map(personLink).join("")}</div>`;
  };
  body.querySelectorAll("[data-journey]").forEach((el) =>
    el.addEventListener("click", () => select(el.dataset.journey)),
  );
  if (shown.length) select(shown[0].id);
}

// ---------- home: one open page of the book ----------

// the first page of the book with a photo: an open spread under the opening, a taste of the book.
// A side with no photos yet opens its first page, with a monogram
// on "כל המשפחה" the teaser takes turns, a page from dad's side on one visit and from mom's
// on the next; storage can be blocked, and then it is dad's side
const TEASER_KEY = "familyTeaserSide";
function nextTeaserSide() {
  try {
    const side = localStorage.getItem(TEASER_KEY) === "father" ? "mother" : "father";
    localStorage.setItem(TEASER_KEY, side);
    return side;
  } catch {
    return "father";
  }
}
const teaserSide = nextTeaserSide();

function renderTeaser() {
  const section = document.getElementById("teaser");
  const onTeaserSide = (pid) => (sideNow === "all" ? DATA.people[pid].side === teaserSide : onSide(DATA.people[pid].side));
  const pages = pageOrder().filter(onTeaserSide);
  const id = pages.find((pid) => DATA.people[pid].pictures.some((picture) => picture.kind === "photo")) || pages[0];
  section.hidden = !id;
  if (!id) return;
  const person = DATA.people[id];
  const relation = relationLine(person);
  const photos = person.pictures.filter((picture) => picture.kind === "photo");
  const word = person.newWord
    ? `<aside class="new-word"><span class="tag">מילה חדשה</span><p><b>${person.newWord.word}</b> · ${ltrRanges(person.newWord.meaning)}</p></aside>`
    : "";
  section.innerHTML = `
    <div class="teaser-head">
      <div>
        <p class="eyebrow">סיפורים מהספר</p>
        <h2 id="teaserTitle">מי היו האנשים במשפחה?</h2>
      </div>
      <p class="sub">כל עמוד בספר הוא אדם אחד.</p>
    </div>
    <a class="book teaser-book" href="#story/${id}" aria-label="${esc(shortName(person.name))}">
      <div class="page page-text story">
        ${person.places[0] ? `<p class="eyebrow">${person.places[0]}</p>` : ""}
        <h3>${person.name}</h3>
        ${relation ? `<p class="relation">${relation}</p>` : ""}
        <p class="story-text lead">${ltrRanges(person.story)}</p>
        ${word}
      </div>
      <div class="page page-art">
        ${picturesHtml(person, photos.slice(0, 2))}
        <div class="stamps">${stamp("לידה", person.born, person.probable)}${stamp("פטירה", person.died, person.probable)}</div>
      </div>
    </a>
    <div class="teaser-go">
      <a class="btn btn-solid" href="#story/${id}">לסיפור</a>
      <a class="btn btn-ghost open-book" href="#stories">לפתוח את הספר</a>
    </div>`;
}

// ---------- home ----------

// the parts of the home page that follow the side switch
function renderHome() {
  document.getElementById("homeSides").innerHTML = sideSwitchHtml();
  renderTeaser();
  const firstPage = pageOrder()[0];
  if (firstPage) document.querySelectorAll(".open-book").forEach((link) => link.setAttribute("href", `#story/${firstPage}`));
  renderStairs();
}

// Yoav's slides: the strip scrolls by itself, the buttons and the count follow it
{
  const strip = document.getElementById("slides");
  const buttons = [...document.querySelectorAll("[data-slide]")];
  const total = strip.children.length;
  let shown = 0;
  let goal = 0; // where the buttons are heading, so quick clicks add up while the strip still moves
  let settle;
  const update = () => {
    document.getElementById("slideCount").textContent = `${shown + 1} מתוך ${total}`;
    buttons.forEach((b) => (b.disabled = b.dataset.slide === "1" ? shown === total - 1 : shown === 0));
  };
  strip.addEventListener("scroll", () => {
    if (!strip.clientWidth) return;
    shown = Math.round(strip.scrollLeft / strip.clientWidth);
    update();
    clearTimeout(settle);
    settle = setTimeout(() => (goal = shown), 200);
  });
  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      goal = Math.min(total - 1, Math.max(0, goal + Number(b.dataset.slide)));
      strip.scrollTo({ left: goal * strip.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }),
  );
  update();
}

// ---------- the picture, big ----------

// A picture opens over the page, never in a new tab: a child who taps a photo should not
// land on a bare image file with no way back to the book.
let lightbox = null;
let zoomedFrom = null;

function lightboxEl() {
  if (lightbox) return lightbox;
  lightbox = document.createElement("div");
  lightbox.className = "lightbox";
  lightbox.hidden = true;
  lightbox.innerHTML = `<button type="button" class="lb-close" aria-label="סגירה">×</button><figure><img alt="" /><figcaption></figcaption></figure>`;
  // the backdrop and the × close it; the picture itself does not
  lightbox.addEventListener("click", (event) => {
    if (event.target.closest(".lb-close") || !event.target.closest("figure")) closeLightbox();
  });
  document.body.append(lightbox);
  return lightbox;
}

function openLightbox(src, caption) {
  const box = lightboxEl();
  const img = box.querySelector("img");
  img.src = src;
  img.alt = caption;
  const figcaption = box.querySelector("figcaption");
  figcaption.textContent = caption;
  figcaption.hidden = !caption;
  box.hidden = false;
  document.body.classList.add("lightbox-open");
  box.querySelector(".lb-close").focus();
}

function closeLightbox() {
  if (!lightbox || lightbox.hidden) return;
  lightbox.hidden = true;
  document.body.classList.remove("lightbox-open");
  // back to the picture that was tapped, so the page does not jump
  zoomedFrom?.focus({ preventScroll: true });
}

document.addEventListener("click", (event) => {
  const zoom = event.target.closest(".zoom");
  if (!zoom) return;
  zoomedFrom = zoom;
  const img = zoom.querySelector("img");
  openLightbox(img.currentSrc || img.src, zoom.dataset.caption || "");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeLightbox();
});

// one listener for the switch wherever it is drawn
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-side]");
  if (!button) return;
  sideNow = button.dataset.side;
  try {
    localStorage.setItem(SIDE_KEY, sideNow);
  } catch {
    // no storage: the choice lasts until the page is closed
  }
  const view = button.closest("[data-view]").dataset.view;
  renderHome();
  if (view === "fan") renderFan(fanRoot);
  if (view === "journeys") renderJourneys();
  // the switch was drawn again, so the focus goes back to it
  document.querySelector(`[data-view="${view}"] .sides [data-side="${sideNow}"]`).focus({ preventScroll: true });
  // a photo in the opening shows its side of the family, which starts under it
  if (button.matches(".hero-half")) document.getElementById("homeSides").scrollIntoView();
});

// ---------- views and routing ----------

// One renderer per view; "stories" is the story view's contents list.
const VIEWS = {
  home: () => {},
  fan: (slot) => renderFan(Number(slot) || 1),
  story: (id, part) => renderStory(id, Number(part) || 1),
  stories: () => renderStory(null),
  journeys: () => renderJourneys(),
};

function render(name, arg, part) {
  const route = Object.hasOwn(VIEWS, name) ? name : "home";
  const view = route === "stories" ? "story" : route;
  document.querySelectorAll("[data-view]").forEach((section) => {
    section.hidden = section.dataset.view !== view;
  });
  document.querySelectorAll("[data-nav]").forEach((link) => {
    if (link.dataset.nav === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  VIEWS[route](arg, part);
  window.scrollTo(0, 0);
}

function renderHash() {
  const [name, arg, part] = location.hash.slice(1).split("/");
  render(name, arg, part);
}

function showView(name, arg, part) {
  const hash = `#${name}${arg ? `/${arg}` : ""}${part > 1 ? `/${part}` : ""}`;
  if (hash !== location.hash) history.pushState(null, "", hash);
  render(name, arg, part);
}

// a person's book opens on its first spread; #story/<id>/<n> is spread n
function openStory(id, n = 1) {
  showView("story", id, n);
}

// popstate covers back/forward, link clicks and hand-typed hashes
window.addEventListener("popstate", () => {
  renderHash();
  if (history.state?.scroll) window.scrollTo(0, history.state.scroll);
});

renderHome();
renderHash();
