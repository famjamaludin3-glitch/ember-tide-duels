// engine.js — the duel rules of EMBER & TIDE: energy, hands, boards,
// keywords, spell resolution, hero powers, relic hooks and win checks.
// Pure state transitions; render.js draws whatever this module produces.
import { CARD_BY_ID } from './data.js';

let uidCounter = 1;

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function shuffle(deck, rng) {
  const a = [...deck];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function instantiate(cardId) {
  const c = CARD_BY_ID[cardId];
  return { ...c, uid: uidCounter++, curHp: c.hp, curAtk: c.atk, ready: false, frozen: false, shieldUp: c.keywords.includes('shield') };
}

function makeSide(name, title, suit, glyph, hp, deckIds, rng) {
  return {
    name, title, suit, glyph, hp, maxHp: hp, shield: 0,
    energy: 0, maxEnergy: 0, deck: shuffle(deckIds, rng), hand: [], board: [],
    fatigue: 0, powerUsed: false,
  };
}

export function createDuel({ hero, opponent, playerDeck, relics = [], seed = 1, playerHp = null, playerMaxHp = null }) {
  const rng = makeRng(seed);
  const player = makeSide(hero.name, hero.title, hero.suit, hero.glyph, playerMaxHp ?? hero.hp, playerDeck, rng);
  if (playerHp !== null) player.hp = playerHp;
  const enemy = makeSide(opponent.name, opponent.title, opponent.suit, '✦', opponent.hp, opponent.deck, rng);
  const state = {
    hero, opponent, player, enemy, relics: new Set(relics), rng,
    turn: 0, active: 'player', over: false, winner: null,
    log: [], stats: { damageDealt: 0, cardsPlayed: 0, minionsSlain: 0, spellsCast: 0 },
    firstCardEchoUsed: false,
  };
  // Relic + passive setup.
  if (hero.id === 'bram') player.shield += 5;
  if (state.relics.has('bark-amulet')) player.shield += 6;
  drawCards(state, 'player', 5 + (state.relics.has('pearl-compass') ? 1 : 0));
  drawCards(state, 'enemy', 5);
  log(state, `${opponent.name} — ${opponent.title}. The duel begins.`);
  startTurn(state, 'player');
  return state;
}

export function log(state, text) {
  state.log.unshift(text);
  if (state.log.length > 40) state.log.pop();
}

export function sideOf(state, who) { return who === 'player' ? state.player : state.enemy; }
export function foeOf(state, who) { return who === 'player' ? state.enemy : state.player; }

export function drawCards(state, who, n) {
  const side = sideOf(state, who);
  for (let i = 0; i < n; i++) {
    if (side.deck.length === 0) {
      side.fatigue += 1;
      damageHero(state, who, side.fatigue, 'fatigue');
      log(state, `${side.name} is out of cards — fatigue ${side.fatigue}.`);
      continue;
    }
    if (side.hand.length >= 10) { log(state, `${side.name}'s hand is full; a card burns away.`); side.deck.pop(); continue; }
    side.hand.push(instantiate(side.deck.pop()));
  }
}

export function startTurn(state, who) {
  const side = sideOf(state, who);
  state.active = who;
  if (who === 'player') state.turn += 1;
  side.maxEnergy = Math.min(10, 2 + Math.ceil((state.turn + (who === 'enemy' ? 0 : 0)) / 1));
  side.maxEnergy = Math.min(10, 2 + state.turn);
  side.energy = side.maxEnergy;
  if (who === 'player' && state.turn === 1 && state.relics.has('war-drum')) side.energy += 1;
  side.powerUsed = false;
  for (const m of side.board) {
    if (m.frozen) { m.frozen = false; m.ready = false; }
    else m.ready = true;
  }
  if (!(who === 'player' && state.turn === 1)) {
    drawCards(state, who, 1);
    if (who === 'player' && state.hero.id === 'marisol' && state.turn % 3 === 0) {
      drawCards(state, 'player', 1);
      log(state, 'Deep Current: Marisol draws an extra card.');
    }
  }
}

export function endTurn(state, who) {
  if (state.over) return;
  log(state, `${sideOf(state, who).name} ends the turn.`);
  startTurn(state, who === 'player' ? 'enemy' : 'player');
}

function atkBonus(state, who, card) {
  let bonus = 0;
  if (who === 'player') {
    if (state.hero.id === 'seraphine' && card.suit === 'ember') bonus += 1;
    if (state.relics.has('ember-heart') && card.suit === 'ember') bonus += 1;
  }
  return bonus;
}

export function canPlay(state, who, card) {
  const side = sideOf(state, who);
  if (state.over || state.active !== who) return false;
  if (card.cost > side.energy) return false;
  if (card.type === 'minion' && side.board.length >= 5) return false;
  return true;
}

// target: { kind:'hero'|'minion', who, uid? } — required only for aimed spells.
export function playCard(state, who, uid, target = null) {
  const side = sideOf(state, who);
  const foe = foeOf(state, who);
  const idx = side.hand.findIndex((c) => c.uid === uid);
  if (idx < 0) return { ok: false, reason: 'card not in hand' };
  const card = side.hand[idx];
  if (!canPlay(state, who, card)) return { ok: false, reason: 'cannot play' };
  side.hand.splice(idx, 1);
  side.energy -= card.cost;
  if (who === 'player') state.stats.cardsPlayed += 1;
  log(state, `${side.name} plays ${card.name}.`);

  if (card.type === 'minion') {
    card.curAtk = card.atk + atkBonus(state, who, card);
    if (who === 'player' && state.relics.has('storm-banner') && card.keywords.includes('swift')) {
      card.curAtk += 1; card.curHp += 1;
    }
    card.ready = card.keywords.includes('swift');
    side.board.push(card);
    if (card.effect?.kind === 'onPlayDraw') drawCards(state, who, card.effect.n);
    if (card.keywords.includes('echo') && side.hand.length < 10) {
      side.hand.push(instantiate(card.id));
      log(state, `${card.name} Echoes into ${side.name}'s hand.`);
    }
  } else {
    if (who === 'player') state.stats.spellsCast += 1;
    resolveSpell(state, who, card, target);
  }
  if (who === 'player' && state.relics.has('mirror-shard') && !state.firstCardEchoUsed) {
    state.firstCardEchoUsed = true;
    if (side.hand.length < 10) { side.hand.push(instantiate(card.id)); log(state, 'Mirror Shard Echoes the card.'); }
  }
  cleanup(state);
  return { ok: true, card };
}

function spellBonus(state, who) {
  return who === 'player' && state.relics.has('void-lens') ? 1 : 0;
}

export function resolveSpell(state, who, card, target) {
  const side = sideOf(state, who);
  const foeWho = who === 'player' ? 'enemy' : 'player';
  const foe = foeOf(state, who);
  const e = card.effect;
  const bonus = spellBonus(state, who);
  switch (e.kind) {
    case 'dmg': hitTarget(state, who, target ?? { kind: 'hero', who: foeWho }, e.n + bonus); break;
    case 'freeze': {
      const t = target && target.kind === 'minion' ? target : weakestMinion(foe);
      if (t) { const m = foe.board.find((x) => x.uid === (t.uid ?? t)); if (m) { m.frozen = true; m.ready = false; damageMinion(state, foeWho, m, e.n + bonus, who); } }
      break;
    }
    case 'dmgAll': for (const m of [...foe.board]) damageMinion(state, foeWho, m, e.n + bonus, who); break;
    case 'dmgBoth':
      for (const m of [...foe.board]) damageMinion(state, foeWho, m, e.n + bonus, who);
      for (const m of [...side.board]) damageMinion(state, who, m, e.n, who);
      break;
    case 'eclipse':
      for (const m of [...foe.board]) damageMinion(state, foeWho, m, e.n + bonus, who);
      damageHero(state, foeWho, e.n + bonus, who);
      break;
    case 'buff': {
      const t = target && target.kind === 'minion' ? side.board.find((m) => m.uid === target.uid) : strongestMinion(side);
      if (t) { t.curAtk += e.atk; t.curHp += e.hp; log(state, `${t.name} surges to ${t.curAtk}/${t.curHp}.`); }
      break;
    }
    case 'buffAll': for (const m of side.board) { m.curAtk += e.atk; m.curHp += e.hp; } log(state, `${side.name}'s whole line grows.`); break;
    case 'drawEnergy': drawCards(state, who, e.n); side.energy += 1; break;
    case 'healDraw': healHero(state, who, e.n); drawCards(state, who, 1); break;
    case 'healShield': healHero(state, who, e.n); side.shield += e.shield; break;
    case 'drainSpell': {
      const t = target && target.kind === 'minion' ? foe.board.find((m) => m.uid === target.uid) : strongestMinion(foe);
      if (t) { damageMinion(state, foeWho, t, e.n + bonus, who); healHero(state, who, e.n); }
      else damageHero(state, foeWho, e.n + bonus, who);
      break;
    }
    case 'pact': damageHero(state, who, e.n, who); drawCards(state, who, 2); break;
    default: break;
  }
}

export function weakestMinion(side) {
  if (!side.board.length) return null;
  const m = [...side.board].sort((a, b) => a.curHp - b.curHp)[0];
  return { kind: 'minion', uid: m.uid };
}
export function strongestMinion(side) {
  if (!side.board.length) return null;
  return [...side.board].sort((a, b) => (b.curAtk + b.curHp) - (a.curAtk + a.curHp))[0];
}

export function hitTarget(state, fromWho, target, n) {
  if (target.kind === 'hero') { damageHero(state, target.who, n, fromWho); return; }
  const side = sideOf(state, target.who);
  const m = side.board.find((x) => x.uid === target.uid);
  if (m) damageMinion(state, target.who, m, n, fromWho);
}

export function damageHero(state, who, n, fromWho) {
  const side = sideOf(state, who);
  let left = n;
  if (side.shield > 0) { const absorbed = Math.min(side.shield, left); side.shield -= absorbed; left -= absorbed; }
  side.hp -= left;
  if (fromWho === 'player' && who === 'enemy') state.stats.damageDealt += left;
  log(state, `${side.name} takes ${left} damage (${Math.max(0, side.hp)} health left).`);
  checkOver(state);
}

export function healHero(state, who, n) {
  const side = sideOf(state, who);
  side.hp = Math.min(side.maxHp, side.hp + n);
  log(state, `${side.name} restores health to ${side.hp}.`);
}

export function damageMinion(state, ownerWho, minion, n, fromWho, opts = {}) {
  if (minion.shieldUp && n > 0) {
    minion.shieldUp = false;
    log(state, `${minion.name}'s Shield absorbs the blow.`);
    return 0;
  }
  minion.curHp -= n;
  if (opts.venom && n > 0) minion.curHp = Math.min(minion.curHp, 0);
  if (fromWho === 'player' && ownerWho === 'enemy') state.stats.damageDealt += n;
  return n;
}

export function legalAttackTargets(state, who) {
  const foe = foeOf(state, who);
  const guards = foe.board.filter((m) => m.keywords.includes('guard'));
  if (guards.length) return guards.map((m) => ({ kind: 'minion', who: who === 'player' ? 'enemy' : 'player', uid: m.uid }));
  return [
    { kind: 'hero', who: who === 'player' ? 'enemy' : 'player' },
    ...foe.board.map((m) => ({ kind: 'minion', who: who === 'player' ? 'enemy' : 'player', uid: m.uid })),
  ];
}

export function attack(state, who, attackerUid, target) {
  const side = sideOf(state, who);
  const foeWho = who === 'player' ? 'enemy' : 'player';
  const foe = foeOf(state, who);
  const attacker = side.board.find((m) => m.uid === attackerUid);
  if (!attacker || !attacker.ready || state.over || state.active !== who) return { ok: false };
  const legal = legalAttackTargets(state, who);
  const isLegal = legal.some((t) => t.kind === target.kind && t.uid === target.uid);
  if (!isLegal) return { ok: false, reason: 'a Guard blocks the way' };
  attacker.ready = false;
  let dealt = 0;
  if (target.kind === 'hero') {
    dealt = attacker.curAtk;
    damageHero(state, foeWho, dealt, who);
    log(state, `${attacker.name} strikes ${foe.name} for ${dealt}.`);
    if (foeWho === 'player' && state.relics.has('thorn-circlet')) damageMinion(state, who, attacker, 1, foeWho);
  } else {
    const defender = foe.board.find((m) => m.uid === target.uid);
    if (!defender) return { ok: false };
    const hpBefore = defender.curHp;
    dealt = damageMinion(state, foeWho, defender, attacker.curAtk, who, { venom: attacker.keywords.includes('venom') });
    damageMinion(state, who, attacker, defender.curAtk, foeWho, { venom: defender.keywords.includes('venom') });
    if (defender.keywords.includes('thorns')) damageMinion(state, who, attacker, 2, foeWho);
    if (attacker.keywords.includes('pierce') && defender.curHp < 0) {
      damageHero(state, foeWho, -defender.curHp, who);
      log(state, `${attacker.name} Pierces through for ${-defender.curHp}.`);
    }
    log(state, `${attacker.name} (${attacker.curAtk}) trades with ${defender.name} (${defender.curAtk}/${Math.max(0, hpBefore)}).`);
    if (foeWho === 'player' && state.relics.has('thorn-circlet')) damageMinion(state, who, attacker, 1, foeWho);
  }
  if (attacker.keywords.includes('drain') && dealt > 0) healHero(state, who, dealt);
  cleanup(state);
  return { ok: true };
}

export function heroPowerCost(state) {
  return Math.max(0, 2 - (state.relics.has('tide-bell') ? 1 : 0));
}

export function useHeroPower(state, who, target = null) {
  const side = sideOf(state, who);
  const foeWho = who === 'player' ? 'enemy' : 'player';
  const cost = heroPowerCost(state);
  if (state.over || state.active !== who || side.powerUsed || side.energy < cost) return { ok: false };
  side.energy -= cost;
  side.powerUsed = true;
  if (who === 'player') {
    if (state.hero.id === 'seraphine') { hitTarget(state, who, target ?? { kind: 'hero', who: foeWho }, 2); log(state, 'Seraphine lashes out with flame.'); }
    else if (state.hero.id === 'marisol') {
      const foe = foeOf(state, who);
      const t = target && target.kind === 'minion' ? foe.board.find((m) => m.uid === target.uid) : strongestMinion(foe);
      if (t) { t.frozen = true; t.ready = false; damageMinion(state, foeWho, t, 1, who); log(state, `Riptide freezes ${t.name}.`); }
      else damageHero(state, foeWho, 1, who);
    } else { healHero(state, who, 4); log(state, 'Bram drinks in the sunlight.'); }
  } else {
    hitTarget(state, who, target ?? { kind: 'hero', who: foeWho }, 2);
    log(state, `${side.name} unleashes a dark power.`);
  }
  cleanup(state);
  return { ok: true };
}

export function cleanup(state) {
  for (const who of ['player', 'enemy']) {
    const side = sideOf(state, who);
    const dead = side.board.filter((m) => m.curHp <= 0);
    for (const m of dead) {
      log(state, `${m.name} falls.`);
      if (who === 'enemy') {
        state.stats.minionsSlain += 1;
        if (state.relics.has('siphon-chalice')) healHero(state, 'player', 2);
      }
    }
    side.board = side.board.filter((m) => m.curHp > 0);
  }
  checkOver(state);
}

export function checkOver(state) {
  if (state.over) return;
  if (state.enemy.hp <= 0 && state.player.hp <= 0) { state.over = true; state.winner = 'draw'; }
  else if (state.enemy.hp <= 0) { state.over = true; state.winner = 'player'; log(state, `${state.enemy.name} is defeated.`); }
  else if (state.player.hp <= 0) { state.over = true; state.winner = 'enemy'; log(state, `${state.player.name} has fallen.`); }
}

export function boardPower(side) {
  return side.board.reduce((sum, m) => sum + m.curAtk * 2 + m.curHp, 0);
}
