// cards.js — the card pool: four suits told apart by colour AND shape, beast
// and spell templates, and deck building. No game state lives here.

export const SUITS = {
  ember: { name: 'Ember', glyph: '▲', trait: 'Burn: 1 damage to the foe' },
  tide:  { name: 'Tide',  glyph: '●', trait: 'Flow: draw a card' },
  thorn: { name: 'Thorn', glyph: '◆', trait: 'Guard: +2 health, thorns 1' },
  star:  { name: 'Star',  glyph: '★', trait: 'Ward: gain 2 shield' },
};

// Beast template: cost, power (attack), health, and a one-line flavour rule.
const BEASTS = [
  ['Emberfox',      'ember', 1, 2, 1, 'Quick paws, quicker sparks.'],
  ['Cinder Imp',    'ember', 2, 3, 2, 'Burns brighter than it lasts.'],
  ['Magma Hound',   'ember', 3, 4, 3, 'Its bark is a small eruption.'],
  ['Phoenix Cub',   'ember', 4, 5, 4, 'Ashes are just a costume.'],
  ['Tide Serpent',  'tide',  2, 2, 4, 'It knows every current by name.'],
  ['Mist Jelly',    'tide',  1, 1, 3, 'Mostly weather, partly sting.'],
  ['Coral Knight',  'tide',  3, 3, 5, 'Sworn to the slow reef.'],
  ['Abyss Leviathan','tide', 5, 6, 7, 'The deep sends its regards.'],
  ['Thornback',     'thorn', 2, 2, 5, 'Hugs are strongly discouraged.'],
  ['Bramble Wolf',  'thorn', 3, 4, 4, 'It hunts by rustling.'],
  ['Moss Golem',    'thorn', 4, 3, 8, 'Patient as a hillside.'],
  ['Snapvine',      'thorn', 1, 2, 2, 'Mind the garden path.'],
  ['Star Roc',      'star',  5, 7, 5, 'It nests above the weather.'],
  ['Comet Cat',     'star',  2, 3, 3, 'Nine lives, all of them fast.'],
  ['Moon Moth',     'star',  1, 1, 2, 'Drawn to every lantern.'],
  ['Astral Stag',   'star',  4, 4, 6, 'Antlers full of constellations.'],
  ['Worldshell',    'thorn', 6, 5, 11, 'An island that decided to walk.'],
  ['Solar Kirin',   'star',  6, 8, 6, 'Dawn, with hooves.'],
];

// Spell template: cost, effect kind, amount, and the words on the card.
const SPELLS = [
  ['Spark Bolt',   'ember', 2, 'bolt',   3, 'Deal 3 to a foe beast, or 2 to her face.'],
  ['Second Wind',  'tide',  2, 'heal',   5, 'Heal your duelist for 5.'],
  ['Wild Surge',   'thorn', 3, 'surge',  2, 'Your beasts gain +2 power.'],
  ['Frost Net',    'star',  2, 'freeze', 0, 'Freeze her strongest beast for a clash.'],
  ['Starfall',     'star',  4, 'starfall', 2, 'Deal 2 to every foe beast.'],
  ['Ember Rain',   'ember', 3, 'rain',   2, 'Deal 2 to her face, draw a card.'],
];

let nextId = 1;

/** One fresh card instance from a beast template row. */
function makeBeast([name, suit, cost, power, health, text]) {
  return {
    id: nextId++, kind: 'beast', name, suit, cost, power, health,
    maxHealth: health, text, frozen: false, thorns: suit === 'thorn' ? 1 : 0,
    justPlayed: false,
  };
}

/** One fresh card instance from a spell template row. */
function makeSpell([name, suit, cost, effect, amount, text]) {
  return { id: nextId++, kind: 'spell', name, suit, cost, effect, amount, text };
}

/** The full 34-card duel deck: every beast once, key beasts and spells twice. */
export function buildDeck() {
  const deck = [];
  for (const row of BEASTS) deck.push(makeBeast(row));
  for (const row of BEASTS) if (row[2] <= 3) deck.push(makeBeast(row));
  for (const row of SPELLS) deck.push(makeSpell(row));
  for (const row of SPELLS) if (row[2] <= 2) deck.push(makeSpell(row));
  return deck;
}

/** Look a template up by name (used for the crafted screenshot table). */
export function cardByName(name) {
  const beast = BEASTS.find((row) => row[0] === name);
  if (beast) return makeBeast(beast);
  const spell = SPELLS.find((row) => row[0] === name);
  if (spell) return makeSpell(spell);
  throw new Error(`unknown card ${name}`);
}

/** Seeded shuffle so a ?seed= table is reproducible. */
export function shuffle(deck, rng) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Small deterministic PRNG (mulberry32) for seeded duels and screenshots. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
