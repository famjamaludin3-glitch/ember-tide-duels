// ai.js — the opponents of the drowned court. Three minds: the deckhand
// plays whatever glitters, the captain trades efficiently, and the final
// voices hunt for lethal, respect Guard, and hold removal for big threats.
import { attack, canPlay, legalAttackTargets, playCard, strongestMinion, useHeroPower, weakestMinion } from './engine.js';

function cardValue(card) {
  if (card.type === 'minion') {
    return card.atk * 2 + card.hp + card.keywords.length * 2 + (card.keywords.includes('swift') ? 2 : 0);
  }
  const e = card.effect;
  const table = { dmg: 6, dmgAll: 8, dmgBoth: 7, eclipse: 12, freeze: 5, buff: 5, buffAll: 7, drawEnergy: 6, healDraw: 6, healShield: 5, drainSpell: 8, pact: 4 };
  return table[e.kind] ?? 4;
}

function spellTarget(state, card) {
  const foe = state.player;
  const e = card.effect;
  if (!e) return null;
  if (e.kind === 'dmg') {
    // Removal first: kill the biggest threat it can, else go face for lethal pressure.
    const killable = foe.board.filter((m) => m.curHp <= e.n && !m.shieldUp)
      .sort((a, b) => (b.curAtk + b.curHp) - (a.curAtk + a.curHp))[0];
    if (killable && (killable.curAtk >= 3 || state.opponent.ai >= 2)) return { kind: 'minion', who: 'player', uid: killable.uid };
    if (foe.hp <= e.n) return { kind: 'hero', who: 'player' };
    const big = strongestMinion(foe);
    if (big && state.opponent.ai >= 3 && big.curAtk >= 5) return { kind: 'minion', who: 'player', uid: big.uid };
    return { kind: 'hero', who: 'player' };
  }
  if (e.kind === 'freeze' || e.kind === 'drainSpell') {
    const t = strongestMinion(foe);
    return t ? { kind: 'minion', who: 'player', uid: t.uid } : { kind: 'hero', who: 'player' };
  }
  if (e.kind === 'buff') {
    const t = strongestMinion(state.enemy);
    return t ? { kind: 'minion', who: 'enemy', uid: t.uid } : null;
  }
  return null;
}

function shouldHoldSpell(state, card) {
  if (state.opponent.ai < 3 || card.type !== 'spell' || !card.effect) return false;
  const e = card.effect;
  if ((e.kind === 'dmgAll' || e.kind === 'eclipse' || e.kind === 'dmgBoth') && state.player.board.length < 2) return true;
  if (e.kind === 'buff' && state.enemy.board.length === 0) return true;
  if (e.kind === 'healDraw' || e.kind === 'healShield') return state.enemy.hp > state.enemy.maxHp - 6;
  return false;
}

// Plays the whole enemy turn, returning a list of narrated actions so the
// UI can animate them one beat at a time.
export function planEnemyTurn(state) {
  const actions = [];
  const me = state.enemy;
  let guard = 0;
  while (!state.over && guard++ < 30) {
    const playable = me.hand.filter((c) => canPlay(state, 'enemy', c) && !shouldHoldSpell(state, c))
      .sort((a, b) => cardValue(b) / Math.max(1, b.cost) - cardValue(a) / Math.max(1, a.cost));
    if (!playable.length) break;
    const card = playable[0];
    const before = state.log.length;
    const res = playCard(state, 'enemy', card.uid, spellTarget(state, card));
    if (!res.ok) break;
    actions.push({ kind: 'play', name: card.name, log: state.log.slice(0, state.log.length - before) });
  }
  // Hero power when it finishes something or pressures face.
  if (!state.over && me.energy >= 2 && !me.powerUsed) {
    const killable = state.player.board.find((m) => m.curHp <= 2 && !m.shieldUp && m.curAtk >= 3);
    const target = killable ? { kind: 'minion', who: 'player', uid: killable.uid } : { kind: 'hero', who: 'player' };
    if (killable || state.opponent.ai >= 2) {
      useHeroPower(state, 'enemy', target);
      actions.push({ kind: 'power', name: 'dark power' });
    }
  }
  // Attacks: lethal check, favourable trades, then face.
  guard = 0;
  while (!state.over && guard++ < 12) {
    const ready = me.board.filter((m) => m.ready && m.curAtk > 0);
    if (!ready.length) break;
    const legal = legalAttackTargets(state, 'enemy');
    const faceLegal = legal.some((t) => t.kind === 'hero');
    const totalAtk = ready.reduce((s, m) => s + m.curAtk, 0);
    let acted = false;
    // Lethal: send everything face.
    if (faceLegal && totalAtk >= state.player.hp + state.player.shield) {
      const m = ready[0];
      attack(state, 'enemy', m.uid, { kind: 'hero', who: 'player' });
      actions.push({ kind: 'attack', name: m.name, target: 'hero' });
      acted = true;
    } else {
      // Best trade: kill a threat and survive, or trade up.
      let best = null;
      for (const m of ready) {
        for (const t of legal) {
          if (t.kind !== 'minion') continue;
          const def = state.player.board.find((x) => x.uid === t.uid);
          if (!def) continue;
          const kills = m.curAtk >= def.curHp && !def.shieldUp;
          const survives = def.curAtk < m.curHp;
          let score = -1;
          if (kills && survives) score = 10 + def.curAtk;
          else if (kills && def.curAtk >= m.curAtk + 2) score = 6 + def.curAtk;
          else if (def.keywords.includes('guard') && kills) score = 8;
          if (score > (best?.score ?? -1)) best = { m, t, score };
        }
      }
      if (best && best.score >= 0 && state.opponent.ai >= 2) {
        attack(state, 'enemy', best.m.uid, best.t);
        actions.push({ kind: 'attack', name: best.m.name, target: 'minion' });
        acted = true;
      } else if (faceLegal) {
        const m = ready.sort((a, b) => b.curAtk - a.curAtk)[0];
        attack(state, 'enemy', m.uid, { kind: 'hero', who: 'player' });
        actions.push({ kind: 'attack', name: m.name, target: 'hero' });
        acted = true;
      } else {
        // Guard in the way: hit the weakest guard.
        const t = weakestMinion(state.player);
        const m = ready.sort((a, b) => b.curAtk - a.curAtk)[0];
        if (t && m) {
          attack(state, 'enemy', m.uid, { kind: 'minion', who: 'player', uid: t.uid });
          actions.push({ kind: 'attack', name: m.name, target: 'guard' });
          acted = true;
        }
      }
    }
    if (!acted) break;
  }
  return actions;
}
