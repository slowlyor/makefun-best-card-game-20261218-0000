// state.js — duel state and the rules engine: playing cards, suit traits,
// combos, spells and the lane clash. Pure logic; rendering lives elsewhere.
import { buildDeck, shuffle, cardByName } from './cards.js';

export const START_HP = 24;
export const LANES = 3;

function makeDuelist(name, title) {
  return {
    name, title, hp: START_HP, maxHp: START_HP, shield: 0,
    energy: 0, maxEnergy: 0, deck: [], hand: [],
    board: [null, null, null], playedSuits: [], comboDone: new Set(),
  };
}

/** A fresh duel: shuffled decks, five cards each, round 1 energy. */
export function newDuel(rng) {
  const state = {
    round: 1, phase: 'title', winner: null, log: [],
    player: makeDuelist('You', 'Tidecaller'),
    foe: makeDuelist('Captain Vex', 'Talon of the Reef'),
    stats: { played: 0, combos: 0, damage: 0 },
  };
  for (const side of [state.player, state.foe]) {
    side.deck = shuffle(buildDeck(), rng);
    drawCards(state, side, 5);
    side.maxEnergy = 3;
    side.energy = 3;
  }
  // Vex is the house champion: extra health, a starting ward and one more
  // energy than you, to offset your first move each round.
  state.foe.hp = START_HP + 6;
  state.foe.maxHp = START_HP + 6;
  state.foe.shield = 3;
  state.foe.maxEnergy = 4;
  state.foe.energy = 4;
  return state;
}

/** Draw n cards; an empty deck reshuffles a fresh one (duels never stall). */
export function drawCards(state, side, n, rng = Math.random) {
  for (let i = 0; i < n; i++) {
    if (side.deck.length === 0) side.deck = shuffle(buildDeck(), rng);
    if (side.hand.length < 7) side.hand.push(side.deck.pop());
  }
}

export function foeOf(state, side) {
  return side === state.player ? state.foe : state.player;
}

/** Face damage soaks into shield first; returns HP actually lost. */
export function hurtDuelist(state, side, amount) {
  const soaked = Math.min(side.shield, amount);
  side.shield -= soaked;
  const through = amount - soaked;
  side.hp = Math.max(0, side.hp - through);
  if (side === state.foe) state.stats.damage += through;
  if (side.hp <= 0 && !state.winner) {
    state.winner = side === state.player ? 'foe' : 'player';
    state.phase = 'ended';
  }
  return through;
}

function log(state, text) {
  state.log.push(text);
  if (state.log.length > 4) state.log.shift();
}

/** Suit trait that fires the moment a beast lands in a lane. */
function applyTrait(state, side, card, events) {
  const foe = foeOf(state, side);
  if (card.suit === 'ember') {
    hurtDuelist(state, foe, 1);
    events.push({ type: 'face', side: foe, amount: 1, why: '▲ burn' });
  } else if (card.suit === 'tide') {
    drawCards(state, side, 1);
    events.push({ type: 'draw', side });
  } else if (card.suit === 'thorn') {
    card.health += 2;
    card.maxHealth += 2;
    events.push({ type: 'buff', card, why: '◆ guard +2♥' });
  } else if (card.suit === 'star') {
    side.shield += 2;
    events.push({ type: 'shield', side, amount: 2 });
  }
}

/** Combo check after each card: same-suit pair, or three different suits. */
function applyCombos(state, side, events) {
  const counts = {};
  for (const suit of side.playedSuits) counts[suit] = (counts[suit] || 0) + 1;
  for (const [suit, count] of Object.entries(counts)) {
    const key = `pair-${suit}`;
    if (count >= 2 && !side.comboDone.has(key)) {
      side.comboDone.add(key);
      for (const beast of side.board) {
        if (beast && beast.suit === suit) { beast.power += 1; beast.health += 1; beast.maxHealth += 1; }
      }
      if (side === state.player) state.stats.combos++;
      events.push({ type: 'combo', side, text: `${suit.toUpperCase()} PAIR! +1/+1` });
      log(state, `${side.name}: ${suit} pair combo!`);
    }
  }
  const distinct = Object.keys(counts).length;
  if (distinct >= 3 && !side.comboDone.has('rainbow')) {
    side.comboDone.add('rainbow');
    side.hp = Math.min(side.maxHp, side.hp + 3);
    drawCards(state, side, 1);
    if (side === state.player) state.stats.combos++;
    events.push({ type: 'combo', side, text: 'THREE SUITS! Heal 3, draw 1' });
    log(state, `${side.name}: three-suit combo!`);
  }
}

/** Play a beast from hand into a lane. Returns events, or null if illegal. */
export function playBeast(state, side, card, lane) {
  if (side.energy < card.cost || side.board[lane]) return null;
  side.energy -= card.cost;
  side.hand = side.hand.filter((c) => c.id !== card.id);
  card.justPlayed = true;
  side.board[lane] = card;
  side.playedSuits.push(card.suit);
  if (side === state.player) state.stats.played++;
  const events = [{ type: 'played', side, card, lane }];
  applyTrait(state, side, card, events);
  applyCombos(state, side, events);
  log(state, `${side.name} played ${card.name}.`);
  return events;
}

/** Cast a spell. Bolt auto-targets the strongest foe beast (or the face). */
export function castSpell(state, side, card) {
  if (side.energy < card.cost) return null;
  const foe = foeOf(state, side);
  side.energy -= card.cost;
  side.hand = side.hand.filter((c) => c.id !== card.id);
  side.playedSuits.push(card.suit);
  if (side === state.player) state.stats.played++;
  const events = [{ type: 'cast', side, card }];
  const foeBeasts = foe.board.filter(Boolean);
  if (card.effect === 'bolt') {
    const target = foeBeasts.sort((a, b) => b.power - a.power)[0];
    if (target) { target.health -= card.amount; events.push({ type: 'hit', card: target, amount: card.amount }); }
    else { hurtDuelist(state, foe, 2); events.push({ type: 'face', side: foe, amount: 2, why: '⚡ bolt' }); }
  } else if (card.effect === 'heal') {
    side.hp = Math.min(side.maxHp, side.hp + card.amount);
    events.push({ type: 'heal', side, amount: card.amount });
  } else if (card.effect === 'surge') {
    for (const beast of side.board) if (beast) beast.power += card.amount;
    events.push({ type: 'combo', side, text: 'WILD SURGE! +2 power' });
  } else if (card.effect === 'freeze') {
    const target = foeBeasts.sort((a, b) => b.power - a.power)[0];
    if (target) { target.frozen = true; events.push({ type: 'freeze', card: target }); }
  } else if (card.effect === 'starfall') {
    for (const beast of foeBeasts) { beast.health -= card.amount; events.push({ type: 'hit', card: beast, amount: card.amount }); }
  } else if (card.effect === 'rain') {
    hurtDuelist(state, foe, card.amount);
    drawCards(state, side, 1);
    events.push({ type: 'face', side: foe, amount: card.amount, why: '▲ rain' });
  }
  sweepDead(state, events);
  applyCombos(state, side, events);
  log(state, `${side.name} cast ${card.name}.`);
  return events;
}

/** Remove beasts at 0 health, reporting each death as an event. */
export function sweepDead(state, events) {
  for (const side of [state.player, state.foe]) {
    side.board = side.board.map((beast) => {
      if (beast && beast.health <= 0) {
        events.push({ type: 'death', side, card: beast });
        log(state, `${beast.name} falls!`);
        return null;
      }
      return beast;
    });
  }
}

/**
 * The clash: each of the attacker's beasts strikes the lane opposite.
 * An empty lane means face damage; thorns bite back; frozen beasts skip.
 * Returns ordered attack events so the UI can animate them one by one.
 */
export function resolveClash(state, attacker) {
  const defender = foeOf(state, attacker);
  const events = [];
  for (let lane = 0; lane < LANES; lane++) {
    const beast = attacker.board[lane];
    if (!beast || state.winner) continue;
    if (beast.frozen) {
      beast.frozen = false;
      events.push({ type: 'thaw', side: attacker, card: beast, lane });
      continue;
    }
    const target = defender.board[lane];
    if (target) {
      target.health -= beast.power;
      events.push({ type: 'attack', side: attacker, card: beast, lane, target, amount: beast.power });
      if (target.thorns > 0) {
        beast.health -= target.thorns;
        events.push({ type: 'thorns', card: beast, amount: target.thorns });
      }
    } else {
      hurtDuelist(state, defender, beast.power);
      events.push({ type: 'face', side: defender, card: beast, lane, amount: beast.power, why: beast.name });
    }
    sweepDead(state, events);
  }
  for (const beast of attacker.board) if (beast) beast.justPlayed = false;
  return events;
}

/** Start a side's turn: energy refills and grows, draw, combo memory wipes. */
export function beginTurn(state, side) {
  side.maxEnergy = Math.min(6, side.maxEnergy + 1);
  side.energy = side.maxEnergy;
  side.playedSuits = [];
  side.comboDone = new Set();
  drawCards(state, side, 2);
}

/** A crafted mid-duel table for screenshots: rich board, both hands full. */
export function demoDuel() {
  const state = newDuel(() => 0.42);
  const p = state.player;
  const f = state.foe;
  state.round = 4;
  state.phase = 'player';
  p.hp = 17; p.shield = 2; p.energy = 4; p.maxEnergy = 5;
  f.hp = 13; f.shield = 0; f.energy = 5; f.maxEnergy = 5;
  p.board = [cardByName('Emberfox'), cardByName('Coral Knight'), cardByName('Comet Cat')];
  p.board[0].power += 1; p.board[0].health += 1; p.board[0].maxHealth += 1;
  f.board = [cardByName('Thornback'), null, cardByName('Bramble Wolf')];
  f.board[2].health = 3;
  p.playedSuits = ['ember', 'ember'];
  p.comboDone = new Set(['pair-ember']);
  p.hand = ['Magma Hound', 'Spark Bolt', 'Mist Jelly', 'Astral Stag', 'Second Wind'].map(cardByName);
  f.hand = ['Abyss Leviathan', 'Cinder Imp', 'Frost Net', 'Moon Moth'].map(cardByName);
  state.stats = { played: 9, combos: 2, damage: 11 };
  state.log = ['You: ember pair combo!', 'Captain Vex played Bramble Wolf.'];
  return state;
}
