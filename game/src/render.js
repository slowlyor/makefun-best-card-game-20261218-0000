// render.js — drawing the table: duelist panels, hands, lanes, cards.
// Everything is DOM (crisp text at thumbnail size) built from state.
import { SUITS } from './cards.js';
import { START_HP } from './state.js';

const $ = (id) => document.getElementById(id);

/** Portrait medallion: a big suit glyph in a ring, no image files needed. */
function portrait(glyph, className) {
  return `<div class="portrait ${className}">${glyph}</div>`;
}

/** HP bar + shield + deck count for one duelist panel. */
export function renderPanel(el, side, glyph, className) {
  const pct = Math.max(0, (side.hp / side.maxHp) * 100);
  const low = side.hp <= 7 ? ' hp-low' : '';
  el.innerHTML = `
    ${portrait(glyph, className)}
    <div class="duelist-info">
      <div class="duelist-name">${side.name} <span>${side.title}</span></div>
      <div class="hp-bar"><div class="hp-fill${low}" style="width:${pct}%"></div>
        <div class="hp-text">♥ ${side.hp} / ${side.maxHp}${side.shield ? ` &nbsp;🛡 ${side.shield}` : ''}</div>
      </div>
      <div class="duelist-meta">🂠 deck ${side.deck.length} · hand ${side.hand.length}</div>
    </div>`;
}

/** The face of one card: cost gem, suit shape, name, stats, rule text. */
export function cardFace(card, opts = {}) {
  const suit = SUITS[card.suit];
  const stats = card.kind === 'beast'
    ? `<div class="card-stats"><span class="stat-power" title="Power">⚔ ${card.power}</span>
       <span class="stat-health${card.health < card.maxHealth ? ' hurt' : ''}" title="Health">♥ ${card.health}</span></div>`
    : `<div class="card-spell-tag">✦ SPELL</div>`;
  const badges = [
    card.frozen ? '<div class="card-badge frozen">❄ FROZEN</div>' : '',
    card.thorns ? '<div class="card-badge thorns">◆ thorns 1</div>' : '',
    opts.intent ? '<div class="card-badge intent-tag">👁 INTENT</div>' : '',
  ].join('');
  return `
    <div class="card-cost" title="Energy cost">${card.cost}</div>
    <div class="card-art"><span class="card-glyph">${suit.glyph}</span>
      <span class="card-suit-name">${suit.name}</span></div>
    <div class="card-name">${card.name}</div>
    <div class="card-text">${card.text}</div>
    ${stats}${badges}`;
}

/** One card element with the classes the CSS animates. */
export function cardEl(card, opts = {}) {
  const el = document.createElement('div');
  el.className = `card suit-${card.suit} kind-${card.kind}`
    + (opts.small ? ' card-small' : '')
    + (opts.selected ? ' selected' : '')
    + (opts.affordable === false ? ' unaffordable' : '')
    + (opts.intent ? ' intent-card' : '')
    + (card.justPlayed ? ' just-played' : '');
  el.dataset.cardId = card.id;
  el.innerHTML = cardFace(card, opts);
  if (opts.keyHint) el.innerHTML += `<div class="key-hint">${opts.keyHint}</div>`;
  return el;
}

/** Player hand: big cards, affordable ones glow, click handled by main. */
export function renderPlayerHand(state, ui, onPick) {
  const hand = $('player-hand');
  hand.innerHTML = '';
  state.player.hand.forEach((card, i) => {
    const el = cardEl(card, {
      selected: ui.selectedId === card.id,
      affordable: state.phase === 'player' && card.cost <= state.player.energy,
      keyHint: String(i + 1),
    });
    el.style.animationDelay = `${i * 45}ms`;
    el.addEventListener('click', () => onPick(card));
    hand.appendChild(el);
  });
  if (state.player.hand.length === 0) {
    hand.innerHTML = '<div class="empty-hand">Hand empty — clash to draw more</div>';
  }
}

/** Vex's hand, face up: her planned first card wears the INTENT tag. */
export function renderFoeHand(state, intentCardId) {
  const hand = $('opponent-hand');
  hand.innerHTML = '';
  for (const card of state.foe.hand) {
    hand.appendChild(cardEl(card, { small: true, intent: card.id === intentCardId }));
  }
  if (state.foe.hand.length === 0) {
    hand.innerHTML = '<div class="empty-hand">Vex holds nothing…</div>';
  }
}

/** One lane row: three slots, empty ones show where a beast may land. */
export function renderLanes(el, side, ui, onLane) {
  el.innerHTML = '';
  side.board.forEach((beast, lane) => {
    const slot = document.createElement('div');
    const targetable = ui.awaitingLane && !beast && side === ui.state.player;
    slot.className = 'slot' + (beast ? ' filled' : ' empty') + (targetable ? ' targetable' : '');
    slot.dataset.lane = lane;
    if (beast) {
      slot.appendChild(cardEl(beast, { small: true }));
    } else {
      slot.innerHTML = `<div class="slot-ghost">${targetable ? '▼ PLAY HERE' : '· empty lane ·'}</div>`;
    }
    if (onLane) slot.addEventListener('click', () => onLane(lane));
    el.appendChild(slot);
  });
}

/** Energy crystals: filled ◆ for spendable, hollow ◇ for spent. */
export function renderEnergy(state) {
  const p = state.player;
  let gems = '';
  for (let i = 0; i < p.maxEnergy; i++) {
    gems += `<span class="gem${i < p.energy ? ' gem-full' : ''}">◆</span>`;
  }
  const suitsPlayed = p.playedSuits.map((s) => SUITS[s].glyph).join(' ');
  const comboHint = suitsPlayed
    ? `<div class="combo-tracker">combo chain: ${suitsPlayed}</div>` : '';
  $('energy').innerHTML =
    `<span class="energy-label">ENERGY</span> ${gems} <b>${p.energy}/${p.maxEnergy}</b>${comboHint}`;
}

/** Whole-table render from state + ui selection; main owns the callbacks. */
export function renderAll(state, ui, handlers) {
  renderPanel($('player-panel'), state.player, '●', 'portrait-you');
  renderPanel($('opponent-panel'), state.foe, '▲', 'portrait-vex');
  renderFoeHand(state, ui.intentCardId);
  renderPlayerHand(state, ui, handlers.onPick);
  renderLanes($('enemy-lanes'), state.foe, ui, null);
  renderLanes($('player-lanes'), state.player, ui, handlers.onLane);
  renderEnergy(state);
  $('round-banner').textContent = `Round ${state.round}`;
  $('intent').textContent = ui.intentText || '';
  $('banner').textContent = ui.banner || '';
  $('banner').className = ui.bannerClass || '';
  const clash = $('clash-btn');
  clash.disabled = state.phase !== 'player';
  clash.innerHTML = state.phase === 'foe'
    ? '⚔ VEX IS CLASHING…'
    : '⚔ CLASH! <kbd>Enter</kbd>';
}
