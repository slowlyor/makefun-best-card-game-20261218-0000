// main.js — game flow and input: title → play cards → clash → Vex answers →
// next round, until a duelist falls. Mouse and keyboard both drive it.
import { makeRng } from './cards.js';
import {
  newDuel, demoDuel, playBeast, castSpell, resolveClash, beginTurn,
} from './state.js';
import { planTurn, intentText } from './ai.js';
import { renderAll } from './render.js';
import { sfx, floater, shakeTable, confettiBurst, gloomRain, setMuted, isMuted } from './effects.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const params = new URLSearchParams(location.search);

let state;
let ui = freshUi();
let busy = false;

function freshUi() {
  return {
    selectedId: null, awaitingLane: false,
    intentText: '', intentCardId: null, banner: '', bannerClass: '',
    state: null,
  };
}

function render() {
  ui.state = state;
  renderAll(state, ui, { onPick: pickCard, onLane: pickLane });
}

/** Refresh Vex's telegraphed plan (her hand/energy as they will be). */
function refreshIntent() {
  const moves = planTurn(state);
  ui.intentText = intentText(state, moves);
  ui.intentCardId = moves.length ? moves[0].card.id : null;
}

function setBanner(text, className = '') {
  ui.banner = text;
  ui.bannerClass = className;
}

/** Element showing a card right now (hand or lane), for floaters/lunges. */
function cardElement(card) {
  return document.querySelector(`[data-card-id="${card.id}"]`);
}

function panelElement(side) {
  return $(side === state.player ? 'player-panel' : 'opponent-panel');
}

/** Animate the events a rules call produced: floaters, sounds, banners. */
async function playEvents(events, { slow = false } = {}) {
  for (const ev of events) {
    if (ev.type === 'played') { sfx.play(); }
    else if (ev.type === 'cast') { sfx.cast(); setBanner(`✦ ${ev.card.name}!`, 'banner-spell'); render(); }
    else if (ev.type === 'combo') {
      sfx.combo();
      setBanner(`✦ COMBO — ${ev.text}`, 'banner-combo');
      render();
      await wait(slow ? 650 : 420);
    } else if (ev.type === 'face') {
      sfx.face();
      floater(`-${ev.amount} ♥`, panelElement(ev.side), 'floater-face');
      if (ev.amount >= 4) shakeTable();
      render();
      await wait(slow ? 520 : 300);
    } else if (ev.type === 'hit' || ev.type === 'thorns') {
      sfx.hit();
      floater(`-${ev.amount}`, cardElement(ev.card), 'floater-hit');
      render();
      await wait(260);
    } else if (ev.type === 'heal') {
      floater(`+${ev.amount} ♥`, panelElement(ev.side), 'floater-heal');
      render();
      await wait(300);
    } else if (ev.type === 'shield') {
      floater(`+${ev.amount} 🛡`, panelElement(ev.side), 'floater-heal');
      render();
    } else if (ev.type === 'freeze') {
      floater('❄ FROZEN', cardElement(ev.card), 'floater-hit');
      render();
      await wait(300);
    } else if (ev.type === 'death') {
      sfx.death();
      floater('✕ falls', cardElement(ev.card) || panelElement(ev.side), 'floater-hit');
      render();
      await wait(320);
    } else if (ev.type === 'draw') {
      sfx.deal();
    }
  }
  render();
}

/** Lunge animation for one attacking beast before its damage lands. */
async function lunge(card, upward) {
  const el = cardElement(card);
  if (!el) return;
  el.classList.add(upward ? 'lunge-up' : 'lunge-down');
  await wait(300);
  el.classList.remove('lunge-up', 'lunge-down');
}

/** Run a clash with per-attack animation (rules already resolved it). */
async function animateClash(attacker, events) {
  for (const ev of events) {
    if (ev.type === 'attack' || (ev.type === 'face' && ev.card)) {
      await lunge(ev.card, attacker === state.player);
    }
    if (ev.type === 'thaw') {
      setBanner(`❄ ${ev.card.name} is frozen and cannot clash!`);
      render();
      await wait(480);
    }
    await playEvents([ev], { slow: true });
    if (state.winner) break;
  }
}

/** Player clicked (or keyed) a hand card: select beast, or cast spell. */
async function pickCard(card) {
  if (busy || state.phase !== 'player') return;
  if (card.cost > state.player.energy) {
    setBanner(`Not enough energy — ${card.name} costs ◆${card.cost}.`, 'banner-warn');
    render();
    return;
  }
  if (card.kind === 'spell') {
    busy = true;
    ui.selectedId = null;
    ui.awaitingLane = false;
    const events = castSpell(state, state.player, card);
    render();
    if (events) await playEvents(events);
    afterPlayerAction();
    busy = false;
    return;
  }
  if (ui.selectedId === card.id) {
    ui.selectedId = null;
    ui.awaitingLane = false;
    setBanner('Play cards, then CLASH!');
  } else {
    ui.selectedId = card.id;
    ui.awaitingLane = true;
    setBanner(`${card.name}: pick a glowing lane (Q / W / E)`);
    sfx.deal();
  }
  render();
}

/** Player chose a lane for the selected beast. */
async function pickLane(lane) {
  if (busy || state.phase !== 'player' || !ui.awaitingLane) return;
  const card = state.player.hand.find((c) => c.id === ui.selectedId);
  if (!card) return;
  if (state.player.board[lane]) {
    setBanner('That lane is taken — pick an empty one.', 'banner-warn');
    render();
    return;
  }
  busy = true;
  ui.selectedId = null;
  ui.awaitingLane = false;
  const events = playBeast(state, state.player, card, lane);
  render();
  if (events) await playEvents(events);
  afterPlayerAction();
  busy = false;
}

function afterPlayerAction() {
  if (state.winner) return endDuel();
  refreshIntent();
  if (!ui.banner.includes('COMBO') && !ui.banner.includes('✦')) {
    setBanner(state.player.energy > 0
      ? 'Play more, or CLASH! when ready'
      : 'Energy spent — CLASH!');
  }
  render();
}

/** Enter / CLASH button: your beasts strike, then Vex takes her turn. */
async function clash() {
  if (busy || state.phase !== 'player') return;
  busy = true;
  ui.selectedId = null;
  ui.awaitingLane = false;
  setBanner('⚔ YOUR BEASTS CLASH!', 'banner-clash');
  render();
  await wait(380);
  await animateClash(state.player, resolveClash(state, state.player));
  if (state.winner) { busy = false; return endDuel(); }
  await foeTurn();
  busy = false;
}

/** Vex's turn: she executes the telegraphed plan, then clashes back. */
async function foeTurn() {
  state.phase = 'foe';
  beginTurn(state, state.foe);
  setBanner('▲ CAPTAIN VEX ANSWERS…', 'banner-foe');
  render();
  await wait(650);
  // Re-plan with her real (post-draw) hand, executing move by move.
  for (let guard = 0; guard < 8 && !state.winner; guard++) {
    const moves = planTurn(state);
    if (moves.length === 0) break;
    const move = moves[0];
    // planTurn assumes next-turn energy; clamp to what she actually has.
    if (move.card.cost > state.foe.energy) break;
    const events = move.lane >= 0
      ? playBeast(state, state.foe, move.card, move.lane)
      : castSpell(state, state.foe, move.card);
    if (!events) break;
    render();
    await playEvents(events, { slow: true });
    await wait(240);
  }
  if (state.winner) return endDuel();
  setBanner('⚔ VEX CLASHES BACK!', 'banner-foe');
  render();
  await wait(420);
  await animateClash(state.foe, resolveClash(state, state.foe));
  if (state.winner) return endDuel();
  state.round++;
  beginTurn(state, state.player);
  state.phase = 'player';
  refreshIntent();
  setBanner(`Round ${state.round} — your move. Read her intent!`);
  sfx.deal();
  render();
}

/** Win / loss screen with the duel's numbers and a flourish. */
function endDuel() {
  state.phase = 'ended';
  const won = state.winner === 'player';
  $('end-emblem').textContent = won ? '★' : '▲';
  $('end-title').textContent = won ? 'VICTORY!' : 'DEFEAT';
  $('end-title').className = won ? 'end-win' : 'end-lose';
  $('end-text').textContent = won
    ? `Captain Vex's colours strike the deck. The reef is yours in ${state.round} rounds!`
    : `Captain Vex stands over the table, talon raised. The reef keeps its captain… this time.`;
  $('end-stats').innerHTML =
    `<span>♥ You ${state.player.hp}</span><span>♥ Vex ${state.foe.hp}</span>`
    + `<span>🂠 Cards played ${state.stats.played}</span>`
    + `<span>✦ Combos ${state.stats.combos}</span>`
    + `<span>⚔ Damage dealt ${state.stats.damage}</span>`;
  $('end-screen').classList.remove('hidden');
  render();
  if (won) { sfx.win(); confettiBurst(); } else { sfx.lose(); gloomRain(); }
}

/** Start (or restart) a duel; ?seed= makes it reproducible. */
function startDuel() {
  const seed = params.get('seed');
  const rng = seed ? makeRng(Number(seed)) : Math.random;
  state = newDuel(rng);
  state.phase = 'player';
  ui = freshUi();
  $('title-screen').classList.add('hidden');
  $('end-screen').classList.add('hidden');
  refreshIntent();
  setBanner('Round 1 — play cards, then CLASH!');
  render();
  sfx.deal();
}

/** Crafted table for screenshots (?screen=table|win|loss): the real UI. */
function showDemo(screen) {
  state = demoDuel();
  ui = freshUi();
  $('title-screen').classList.add('hidden');
  refreshIntent();
  setBanner('✦ COMBO — EMBER PAIR! +1/+1', 'banner-combo');
  ui.selectedId = state.player.hand[0].id;
  ui.awaitingLane = false;
  render();
  if (screen === 'win' || screen === 'loss') {
    if (screen === 'win') { state.foe.hp = 0; state.player.hp = 9; state.winner = 'player'; }
    else { state.player.hp = 0; state.foe.hp = 11; state.winner = 'foe'; }
    endDuel();
  }
}

function toggleSound() {
  setMuted(!isMuted());
  $('sound-btn').textContent = isMuted() ? '✕ Muted' : '♪ Sound';
}

// ---- wiring -------------------------------------------------------------
$('start-btn').addEventListener('click', startDuel);
$('again-btn').addEventListener('click', startDuel);
$('restart-btn').addEventListener('click', startDuel);
$('clash-btn').addEventListener('click', clash);
$('sound-btn').addEventListener('click', toggleSound);
$('help-btn').addEventListener('click', () => $('help-screen').classList.remove('hidden'));
$('help-close').addEventListener('click', () => $('help-screen').classList.add('hidden'));

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') return toggleSound();
  if (key === 'h') return $('help-screen').classList.toggle('hidden');
  if (key === 'r') return startDuel();
  if (key === ' ' && state.phase === 'title') { event.preventDefault(); return startDuel(); }
  if (state.phase !== 'player' || busy) return;
  if (key === 'enter') return clash();
  const digit = Number(key);
  if (digit >= 1 && digit <= state.player.hand.length) {
    return pickCard(state.player.hand[digit - 1]);
  }
  const lane = { q: 0, w: 1, e: 2 }[key];
  if (lane !== undefined) pickLane(lane);
});

// Boot: title screen over a live table (or a crafted screenshot state).
const screen = params.get('screen');
if (screen === 'table' || screen === 'win' || screen === 'loss') {
  showDemo(screen);
} else {
  state = demoDuel();
  state.phase = 'title';
  ui = freshUi();
  refreshIntent();
  setBanner('Play cards, then CLASH!');
  render();
}
