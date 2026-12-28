// The family arithmetic around a chosen center: fan slots, descendants, the
// "circle" of relatives and the Hebrew word for each one.
// `people` is DATA.people. opts.withHyp: research guesses (hypothesisFather /
// hypothesisMother) fill missing parents, and people marked isHypothesis count.
// centerIds is one person, or a pair that shares both parents.
(function (root) {
  // [father, mother] of p: [id or null, true when it is only a research guess]
  const parentsOf = (people, p, opts) =>
    [
      [p.father, p.hypothesisFather],
      [p.mother, p.hypothesisMother],
    ].map(([parent, guess]) => {
      if (parent && people[parent]) return [parent, false];
      if (opts.withHyp && guess && people[guess]) return [guess, true];
      return [null, false];
    });

  // Ahnentafel slots from rootId (father 2s, mother 2s+1) up to ring `depth`
  function ancestorSlots(people, rootId, depth, opts = {}) {
    const slots = new Map();
    const walk = (pid, slot, viaHyp) => {
      const p = people[pid];
      if (!p || slots.has(slot)) return;
      const hyp = viaHyp || Boolean(p.isHypothesis);
      slots.set(slot, { id: pid, hyp });
      if (Math.floor(Math.log2(slot)) === depth) return;
      parentsOf(people, p, opts).forEach(([parent, guessed], side) => {
        if (parent) walk(parent, 2 * slot + side, hyp || guessed);
      });
    };
    walk(rootId, 1, false);
    return slots;
  }

  // breadth first from the start ids: everyone reached through next(), with the fewest steps
  function reach(people, startIds, next) {
    const steps = new Map();
    let ring = startIds;
    for (let n = 1; ring.length; n++) {
      const found = [];
      for (const id of ring) {
        for (const other of next(people[id])) {
          if (!people[other] || steps.has(other) || startIds.includes(other)) continue;
          steps.set(other, n);
          found.push(other);
        }
      }
      ring = found;
    }
    return steps;
  }

  const descendants = (people, centerIds) => reach(people, centerIds, (p) => p.children);

  const allowedIn = (people, opts) => (id) => Boolean(people[id]) && (opts.withHyp || !people[id].isHypothesis);

  // id -> steps for every ancestor of the center (a pair shares its parents)
  function ancestors(people, centerIds, opts = {}) {
    const allowed = allowedIn(people, opts);
    const up = (p) =>
      parentsOf(people, p, opts)
        .map(([id]) => id)
        .filter((id) => id && allowed(id));
    return reach(people, [centerIds[0]], up);
  }

  // id -> {kind, steps, anchor} for everyone in the circle
  function members(people, centerIds, opts) {
    const allowed = allowedIn(people, opts);
    const out = new Map(centerIds.map((id) => [id, { kind: "self", steps: 0 }]));
    const add = (kind, found) => found.forEach((steps, id) => out.has(id) || out.set(id, { kind, steps }));
    add("ancestor", ancestors(people, centerIds, opts));
    add("descendant", reach(people, centerIds, (p) => p.children.filter(allowed)));
    // spouses and siblings hang on the closest of the people above, ancestors first
    const rank = { self: 0, ancestor: 1, descendant: 2 };
    const anchors = [...out].sort(([, a], [, b]) => a.steps - b.steps || rank[a.kind] - rank[b.kind]);
    for (const [anchor, { steps }] of anchors) {
      for (const [field, tie] of [
        ["spouses", "spouse"],
        ["siblings", "sibling"],
      ]) {
        for (const id of people[anchor][field]) {
          if (allowed(id) && !out.has(id)) out.set(id, { kind: "attached", steps, anchor, tie });
        }
      }
    }
    return out;
  }

  const circle = (people, centerIds, opts = {}) => new Set(members(people, centerIds, opts).keys());

  const RING_WORDS = [
    ["אבא", "אמא"],
    ["סבא", "סבתא"],
    ["סבא-רבא", "סבתא-רבתא"],
    ["סבא-רבא-רבא", "סבתא-רבתא-רבתא"],
  ];
  const DOWN_WORDS = [
    ["בן", "בת"],
    ["נכד", "נכדה"],
    ["נין", "נינה"],
  ];
  const TIE_WORDS = { spouse: ["בעלה של", "אשתו של"], sibling: ["אח של", "אחות של"] };

  // an unknown sex takes the male form
  const form = (sex) => (sex === "F" ? 1 : 0);

  // the ancestor in ring 1 (parents), 2 (grandparents) and so on
  const ringWord = (ring, sex) => (RING_WORDS[ring - 1] ? RING_WORDS[ring - 1][form(sex)] : `דור ${ring + 1}`);

  function word(people, found, pid) {
    const { kind, steps, anchor, tie } = found.get(pid);
    const sex = people[pid].sex;
    if (kind === "self") return "מרכז העץ";
    if (kind === "ancestor") return ringWord(steps, sex);
    if (kind === "descendant") {
      if (DOWN_WORDS[steps - 1]) return DOWN_WORDS[steps - 1][form(sex)];
      return `${["צאצא", "צאצאית"][form(sex)]} מדור ${steps + 1}`;
    }
    const of = found.get(anchor).kind === "self" ? people[anchor].nameHe.split(" ")[0] : word(people, found, anchor);
    return `${TIE_WORDS[tie][form(sex)]} ${of}`;
  }

  // "אשתו של מאיר": the husband or wife of a sibling in the circle, who stays outside it
  function besideSibling(people, found, pid, opts) {
    if (!allowedIn(people, opts)(pid)) return "";
    const sibling = people[pid].spouses.find((id) => found.get(id)?.tie === "sibling");
    return sibling ? `${TIE_WORDS.spouse[form(people[pid].sex)]} ${people[sibling].nameHe.split(" ")[0]}` : "";
  }

  function relation(people, centerIds, pid, opts = {}) {
    const found = members(people, centerIds, opts);
    if (!found.has(pid)) return { kind: null, steps: 0, text: besideSibling(people, found, pid, opts) };
    const { kind, steps, anchor } = found.get(pid);
    const out = { kind, steps, text: word(people, found, pid) };
    if (anchor) Object.assign(out, { anchor, anchorKind: found.get(anchor).kind });
    return out;
  }

  // the generation eyebrow; a spouse or sibling (attached) shares their anchor's
  function genLabel(kind, steps, anchorKind) {
    if (kind === "attached") return genLabel(anchorKind, steps);
    if (kind === "self") return "דור 1";
    if (kind === "ancestor") return `דור ${steps + 1}`;
    if (kind === "descendant") return ["ילדים", "נכדים", "נינים"][steps - 1] || `צאצאים מדור ${steps + 1}`;
    return "";
  }

  root.Kin = { ancestorSlots, ancestors, descendants, circle, relation, genLabel, ringWord };
})(window);
