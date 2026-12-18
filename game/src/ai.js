// ai.js — Captain Vex: a readable opponent. Her plan is computed openly
// (planTurn) so the UI can telegraph her intent card and lane, and the
// player can counter it. She plays greedily but with lane sense: block a
// lane that would hit her face, hunt a beast she can kill, else go face.

/** Score one beast-in-lane placement from Vex's point of view. */
function laneScore(state, card, lane) {
  const foe = state.foe;
  const yours = state.player.board[lane];
  let score = card.power * 2 + card.health;
  if (!yours) score += 6;                       // open lane = face damage
  if (yours && card.power >= yours.health) score += 5 + yours.power; // clean kill
  if (yours && yours.power >= card.health) score -= 3;               // trades down
  if (foe.hp <= 8 && !yours) score += 4;        // desperate: race
  if (card.suit === 'ember') score += 1;        // burn chip
  if (card.suit === 'tide' && foe.hand.length < 4) score += 2;
  return score;
}

/** Is this spell worth casting right now, and how much? */
function spellScore(state, card) {
  const foe = state.foe;
  const yourBeasts = state.player.board.filter(Boolean);
  if (card.effect === 'bolt') return yourBeasts.some((b) => b.health <= 3) ? 9 : 4;
  if (card.effect === 'heal') return foe.hp <= 12 ? 10 : 1;
  if (card.effect === 'surge') return foe.board.filter(Boolean).length * 4;
  if (card.effect === 'freeze') return yourBeasts.some((b) => b.power >= 4) ? 8 : 2;
  if (card.effect === 'starfall') return yourBeasts.length >= 2 ? 11 : 3;
  if (card.effect === 'rain') return 6;
  return 0;
}

/**
 * Vex's whole plan for her coming turn, as a list of moves:
 * {card, lane} for beasts, {card, lane:-1} for spells. Pure: it simulates
 * energy and lanes without touching the real state.
 */
export function planTurn(state) {
  const foe = state.foe;
  let energy = Math.min(6, foe.maxEnergy + 1);
  const lanesTaken = foe.board.map(Boolean);
  const hand = [...foe.hand];
  const moves = [];
  // Repeat: always take the best affordable move until nothing scores.
  for (let guard = 0; guard < 8; guard++) {
    let best = null;
    for (const card of hand) {
      if (card.cost > energy) continue;
      if (card.kind === 'spell') {
        const score = spellScore(state, card);
        if (score >= 4 && (!best || score > best.score)) best = { card, lane: -1, score };
      } else {
        for (let lane = 0; lane < 3; lane++) {
          if (lanesTaken[lane]) continue;
          const score = laneScore(state, card, lane);
          if (!best || score > best.score) best = { card, lane, score };
        }
      }
    }
    if (!best) break;
    moves.push(best);
    energy -= best.card.cost;
    if (best.lane >= 0) lanesTaken[best.lane] = true;
    hand.splice(hand.indexOf(best.card), 1);
  }
  return moves;
}

const LANE_NAMES = ['WEST', 'CENTRE', 'EAST'];

/** The telegraph line shown to the player before Vex acts. */
export function intentText(state, moves) {
  if (moves.length === 0) return '👁 Vex has no play — she will only clash. Punish her!';
  const first = moves[0];
  const where = first.lane >= 0
    ? ` in the ${LANE_NAMES[first.lane]} lane`
    : ' (a spell — brace yourself)';
  const extra = moves.length > 1 ? ` (+${moves.length - 1} more)` : '';
  const threat = first.lane >= 0 && !state.player.board[first.lane]
    ? ' — that lane is OPEN to your face!' : '';
  return `👁 Vex intends: ${first.card.name}${where}${extra}${threat}`;
}
