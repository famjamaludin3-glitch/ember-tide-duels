// main.js — screens and flow for EMBER & TIDE: title and hero choice,
// the eight-duel ladder, battle table, draft rewards, relics, shrines,
// collection gallery, achievements, keyboard play and screenshot staging.
import { ACHIEVEMENTS, CARDS, CARD_BY_ID, HEROES, KEYWORDS, OPPONENTS, RELICS, SUITS } from './data.js';
import {
  attack, canPlay, createDuel, endTurn, heroPowerCost, instantiate, legalAttackTargets,
  makeRng, playCard, shuffle, useHeroPower,
} from './engine.js';
import { planEnemyTurn } from './ai.js';
import { isMuted, setMuted, sfx, startDrone } from './audio.js';
import { burst, floatText, shake, startEmberField } from './fx.js';

const screen = document.getElementById('screen');
const overlayRoot = document.getElementById('overlay-root');
const topStats = document.getElementById('top-stats');

const store = {
  get(key, fallback) { try { const v = localStorage.getItem(`ember-tide-${key}`); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`ember-tide-${key}`, JSON.stringify(value)); } catch { /* private mode */ } },
};

let selectedHero = HEROES[0];
let run = null;          // campaign / quick-duel run state
let duel = null;         // engine state
let selectedAttacker = null;
let armedCard = null;    // hand card waiting for a target
let armedPower = false;
let enemyThinking = false;
let lastEnemyHp = null;
let lastPlayerHp = null;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RARITY_GEM = { common: '○', rare: '◆', epic: '✦', legendary: '★' };

function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.getElementById('toast-root').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function unlockAchievement(id) {
  const got = store.get('achievements', []);
  if (got.includes(id)) return;
  got.push(id);
  store.set('achievements', got);
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (a) toast(`Achievement unlocked: ${a.name} — ${a.text}`);
}

function updateTopStats() {
  if (run && duel) {
    topStats.innerHTML = `Duel <b>${Math.min(run.stage + 1, OPPONENTS.length)} / ${OPPONENTS.length}</b> · Gold <b>${run.gold}</b> · Deck <b>${run.deck.length} cards</b> · Relics <b>${run.relics.length}</b>`;
  } else {
    const best = store.get('best-stage', 0);
    const wins = store.get('total-wins', 0);
    topStats.innerHTML = `36 cards · 3 heroes · 12 relics · 8-duel ladder${best ? ` · Best run <b>${best}/${OPPONENTS.length}</b>` : ''}${wins ? ` · Lifetime wins <b>${wins}</b>` : ''}`;
  }
}

/* ================= card rendering ================= */
export function cardHtml(card, opts = {}) {
  const suit = SUITS[card.suit];
  const atk = card.curAtk ?? card.atk;
  const hp = card.curHp ?? card.hp;
  const hurt = card.curHp !== undefined && card.curHp < card.hp;
  const kw = card.keywords.map((k) => `<span class="kw">${k}</span>`).join('');
  const stats = card.type === 'minion'
    ? `<div class="card-stats"><span class="stat-orb stat-atk" title="Attack">${atk}</span><span class="stat-orb stat-hp${hurt ? ' hurt' : ''}" title="Health">${Math.max(0, hp)}</span></div>`
    : `<div class="card-stats"><span class="spell-tag">✦ spell ✦</span></div>`;
  return `
  <div class="card suit-${card.suit} rarity-${card.rarity} ${opts.cls ?? ''}" ${opts.attrs ?? ''} title="${esc(card.text)}">
    <span class="card-cost" title="Energy cost">${card.cost}</span>
    <span class="card-suit" title="${suit.name}">${suit.glyph}</span>
    <div class="card-art">${card.glyph}</div>
    <div class="card-name">${esc(card.name)}</div>
    <div class="card-type">${RARITY_GEM[card.rarity]} ${card.rarity} ${suit.name} ${card.type}</div>
    <div class="card-text">${esc(card.text)}</div>
    ${opts.key ? `<span class="hand-key">${opts.key}</span>` : ''}
    ${stats}
  </div>`;
}

function minionHtml(m, who) {
  const suit = SUITS[m.suit];
  const hurt = m.curHp < m.hp;
  const kw = m.keywords.map((k) => `<span class="kw">${k}</span>`).join('');
  const classes = ['card', 'minion', `suit-${m.suit}`, `rarity-${m.rarity}`];
  if (who === 'player' && m.ready && duel.active === 'player' && !enemyThinking) classes.push('ready');
  if (selectedAttacker === m.uid) classes.push('selected');
  if (isTargetableMinion(m, who)) classes.push('targetable');
  if (m.frozen) classes.push('frozen');
  return `
  <div class="${classes.join(' ')}" data-minion="${m.uid}" data-who="${who}" title="${esc(m.name)} — ${esc(m.text)}">
    <span class="card-cost">${m.cost}</span>
    <span class="card-suit">${suit.glyph}</span>
    ${m.frozen ? '<span class="frozen-tag">FROZEN</span>' : ''}
    <div class="card-art">${m.glyph}</div>
    <div class="card-name">${esc(m.name)}</div>
    <div class="kw-row">${kw}</div>
    <div class="card-stats"><span class="stat-orb stat-atk">${m.curAtk}</span><span class="stat-orb stat-hp${hurt ? ' hurt' : ''}">${Math.max(0, m.curHp)}</span></div>
  </div>`;
}

function needsTarget(card) {
  if (card.type !== 'spell') return false;
  return ['dmg', 'freeze', 'drainSpell', 'buff'].includes(card.effect.kind);
}
function targetSide(card) {
  return card.effect.kind === 'buff' ? 'player' : 'enemy';
}
function isTargetableMinion(m, who) {
  if (!duel || duel.over || enemyThinking) return false;
  if (armedCard) return who === targetSide(armedCard);
  if (armedPower) return who === 'enemy';
  if (selectedAttacker && who === 'enemy') {
    return legalAttackTargets(duel, 'player').some((t) => t.kind === 'minion' && t.uid === m.uid);
  }
  return false;
}
function heroTargetable(who) {
  if (!duel || duel.over || enemyThinking || who !== 'enemy') return false;
  if (armedCard) return targetSide(armedCard) === 'enemy' && armedCard.effect.kind === 'dmg';
  if (armedPower) return duel.hero.id === 'seraphine';
  if (selectedAttacker) return legalAttackTargets(duel, 'player').some((t) => t.kind === 'hero');
  return false;
}

/* ================= title screen ================= */
function renderTitle() {
  run = null; duel = null;
  updateTopStats();
  const got = store.get('achievements', []);
  screen.innerHTML = `
  <section class="title-hero">
    <h1>EMBER &amp; TIDE</h1>
    <p class="tagline">Card duels of the drowned court — build a deck, climb eight duels, silence the Ninth Tide.</p>
    <p class="suits-line">
      <span class="s-ember">◆ EMBER burns</span> · <span class="s-tide">● TIDE flows</span> ·
      <span class="s-thorn">▲ THORN endures</span> · <span class="s-void">✦ VOID hungers</span>
    </p>
  </section>
  <div class="title-grid">
    <div class="panel">
      <h2>Choose your hero</h2>
      <div class="hero-row">
        ${HEROES.map((h) => `
        <article class="hero-card suit-${h.suit} ${h.id === selectedHero.id ? 'selected' : ''}" data-hero="${h.id}" tabindex="0">
          <div class="hero-portrait">${h.glyph}</div>
          <h3>${h.name}</h3>
          <p class="hero-title">${h.title}</p>
          <p class="hero-hp">♥ ${h.hp} health · 24-card deck</p>
          <p class="hero-passive"><b>Passive:</b> ${h.passive}</p>
          <p class="hero-power"><b>Power:</b> ${h.power}</p>
        </article>`).join('')}
      </div>
      <div class="mode-row">
        <button class="big-btn" id="btn-campaign" type="button">⚔ Begin the Ladder — 8 Duels</button>
        <button class="big-btn secondary" id="btn-quick" type="button">Quick Duel</button>
        <button class="big-btn secondary" id="btn-daily" type="button">Daily Seed</button>
      </div>
      <div class="title-foot">
        <span><b>Draft</b> a card after every win</span>
        <span><b>Relics</b> bend the rules</span>
        <span><b>Shrines</b> bless the bold</span>
        <span>Keyboard: <b>1–9</b> play · <b>E</b> end turn</span>
      </div>
      <h2 style="margin-top:16px">Achievements</h2>
      <div class="ach-row">
        ${ACHIEVEMENTS.map((a) => `<span class="ach ${got.includes(a.id) ? 'unlocked' : ''}" title="${esc(a.text)}">${got.includes(a.id) ? '★' : '☆'} ${a.name}</span>`).join('')}
      </div>
    </div>
    <aside class="panel">
      <h2>The Ladder of the Drowned Court</h2>
      <ol class="ladder-list">
        ${OPPONENTS.map((o, i) => `
        <li><span class="ladder-num">${i + 1}</span>
          <span class="ladder-name">${SUITS[o.suit].glyph} ${o.name}<br><small style="color:var(--muted);font-style:italic">${o.title}</small></span>
          <span class="ladder-hp">♥${o.hp}</span><span class="ladder-gold">${o.gold}g</span></li>`).join('')}
      </ol>
      <p style="color:var(--muted);font-size:12.5px;margin-top:10px;line-height:1.55">
        Win a duel, draft one of three cards into your deck. Every second victory offers a relic.
        Your health carries between duels — spend it wisely, or let the shrines restore it.</p>
    </aside>
  </div>`;
  screen.querySelectorAll('[data-hero]').forEach((el) => {
    el.addEventListener('click', () => {
      selectedHero = HEROES.find((h) => h.id === el.dataset.hero);
      sfx.click();
      renderTitle();
    });
  });
  document.getElementById('btn-campaign').addEventListener('click', () => startRun('campaign'));
  document.getElementById('btn-quick').addEventListener('click', () => startRun('quick'));
  document.getElementById('btn-daily').addEventListener('click', () => startRun('daily'));
}

/* ================= run flow ================= */
function startRun(mode) {
  startDrone();
  const today = new Date();
  const dailySeed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  run = {
    mode,
    hero: selectedHero,
    deck: [...selectedHero.deck],
    relics: [],
    gold: 0,
    stage: mode === 'quick' ? Math.floor(Math.random() * 5) : 0,
    hp: selectedHero.hp,
    maxHp: selectedHero.hp,
    wins: 0,
    seed: mode === 'daily' ? dailySeed : Math.floor(Math.random() * 1e9),
  };
  if (mode === 'daily') toast(`Daily seed ${dailySeed} — same ladder for everyone today.`);
  startDuel();
}

function currentOpponent() {
  const base = OPPONENTS[Math.min(run.stage, OPPONENTS.length - 1)];
  if (run.stage >= OPPONENTS.length) {
    const extra = run.stage - OPPONENTS.length + 1;
    return { ...base, name: `${base.name} +${extra}`, hp: base.hp + extra * 6, gold: base.gold + extra * 40 };
  }
  return base;
}

function startDuel() {
  selectedAttacker = null; armedCard = null; armedPower = false; enemyThinking = false;
  duel = createDuel({
    hero: run.hero,
    opponent: currentOpponent(),
    playerDeck: run.deck,
    relics: run.relics,
    seed: run.seed + run.stage * 7919,
    playerHp: run.hp,
    playerMaxHp: run.maxHp,
  });
  lastEnemyHp = duel.enemy.hp;
  lastPlayerHp = duel.player.hp;
  sfx.draw();
  renderBattle();
}

/* ================= battle screen ================= */
function energyGems(side) {
  let out = '';
  for (let i = 0; i < side.maxEnergy; i++) out += `<span class="${i < side.energy ? '' : 'spent'}">◆</span>`;
  return `<span class="energy-gems" title="Energy">${out}</span> <b>${side.energy}/${side.maxEnergy}</b>`;
}

function heroBar(side, who) {
  const isPlayer = who === 'player';
  const powerCost = heroPowerCost(duel);
  const powerReady = isPlayer && duel.active === 'player' && !side.powerUsed && side.energy >= powerCost && !enemyThinking && !duel.over;
  return `
  <div class="hero-bar ${heroTargetable(who) ? 'targetable' : ''}" data-hero-bar="${who}">
    <div class="hero-face suit-${side.suit}">${side.glyph}</div>
    <div class="hero-meta">
      <div class="name">${esc(side.name)}</div>
      <div class="title">${esc(side.title)}</div>
    </div>
    <div class="vitals">
      <span class="vital-hp" title="Health">♥ ${Math.max(0, side.hp)}/${side.maxHp}</span>
      ${side.shield > 0 ? `<span class="vital-shield" title="Shield absorbs damage">⛨ ${side.shield}</span>` : ''}
      <span>${energyGems(side)}</span>
    </div>
    <div class="pile-info">Deck<br><b>${side.deck.length}</b></div>
    <div class="pile-info">Hand<br><b>${side.hand.length}</b></div>
    ${isPlayer ? `
      <button class="power-btn ${armedPower ? 'armed' : ''}" id="btn-power" type="button" ${powerReady ? '' : 'disabled'}>
        Hero Power · ${powerCost}◆<small>${esc(run.hero.power)}</small>
      </button>
      <button class="end-btn" id="btn-end" type="button" ${duel.active === 'player' && !enemyThinking && !duel.over ? '' : 'disabled'}>
        ${enemyThinking ? 'Enemy thinking…' : 'End Turn ⏎'}
      </button>`
    : `<div class="enemy-hand" title="Enemy hand">${side.hand.map(() => '<span class="card-back">✦</span>').join('')}</div>`}
  </div>`;
}

function hintText() {
  if (duel.over) return '';
  if (enemyThinking) return `${esc(duel.enemy.name)} is plotting…`;
  if (armedCard) return `Choose a target for <b>${esc(armedCard.name)}</b> — click a glowing ${targetSide(armedCard) === 'enemy' ? 'enemy' : 'friendly'} ${armedCard.effect.kind === 'dmg' ? 'minion or the enemy hero' : 'minion'} (Esc to cancel).`;
  if (armedPower) return `Choose a target for your hero power (Esc to cancel).`;
  if (selectedAttacker) {
    const m = duel.player.board.find((x) => x.uid === selectedAttacker);
    return `<b>${esc(m?.name ?? '')}</b> is ready — click a glowing target to attack. Guard minions must be attacked first.`;
  }
  return 'Click a green-rimmed card to play it · click a ready minion, then its target · <b>E</b> ends the turn.';
}

function renderBattle() {
  updateTopStats();
  const p = duel.player;
  const e = duel.enemy;
  const relicChips = run.relics.length
    ? run.relics.map((id) => { const r = RELICS.find((x) => x.id === id); return `<span class="relic-chip" title="${esc(r.text)}">${r.glyph} ${r.name}</span>`; }).join('')
    : '<span style="color:var(--muted);font-size:12.5px">No relics yet — win duels to earn them.</span>';
  screen.innerHTML = `
  <div class="battle-grid">
    <aside class="sidebar">
      <div class="panel">
        <h2>Duel ${Math.min(run.stage + 1, OPPONENTS.length)} of ${OPPONENTS.length}</h2>
        <div class="stat-line"><span>Gold</span><b>${run.gold}g</b></div>
        <div class="stat-line"><span>Wins this run</span><b>${run.wins}</b></div>
        <div class="stat-line"><span>Damage dealt</span><b>${duel.stats.damageDealt}</b></div>
        <div class="stat-line"><span>Minions slain</span><b>${duel.stats.minionsSlain}</b></div>
        <div class="stat-line"><span>Cards played</span><b>${duel.stats.cardsPlayed}</b></div>
        <div class="stat-line"><span>Your deck</span><b>${run.deck.length} cards</b></div>
      </div>
      <div class="panel"><h2>Relics</h2><div class="relic-row">${relicChips}</div></div>
      <div class="panel">
        <h2>Battle Log</h2>
        <ul class="log-list">${duel.log.slice(0, 11).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
      </div>
      <button class="chip-btn" id="btn-concede" type="button">Concede run</button>
    </aside>
    <section class="table" id="table">
      ${heroBar(e, 'enemy')}
      <div class="board-row"><span class="board-label">${esc(e.name)}'s line</span>
        ${e.board.length ? e.board.map((m) => minionHtml(m, 'enemy')).join('') : '<span class="board-empty">— the enemy line is empty —</span>'}
      </div>
      <div class="mid-line"><span class="turn-banner">${duel.over ? 'DUEL OVER' : enemyThinking ? `${esc(e.name).toUpperCase()} IS MOVING` : `TURN ${duel.turn} · YOUR MOVE`}</span></div>
      <div class="board-row"><span class="board-label">Your line</span>
        ${p.board.length ? p.board.map((m) => minionHtml(m, 'player')).join('') : '<span class="board-empty">— play a minion to hold the line —</span>'}
      </div>
      ${heroBar(p, 'player')}
      <p class="hint-line">${hintText()}</p>
      <div class="hand-row">
        ${p.hand.map((c, i) => cardHtml(c, {
          cls: `${canPlay(duel, 'player', c) && !enemyThinking ? 'playable' : 'unplayable'} ${armedCard?.uid === c.uid ? 'armed' : ''}`,
          attrs: `data-hand="${c.uid}"`,
          key: i + 1,
        })).join('') || '<span class="board-empty">Your hand is empty.</span>'}
      </div>
    </section>
  </div>`;
  wireBattle();
  // Damage floaters from the last state change.
  if (lastEnemyHp !== null && e.hp < lastEnemyHp) {
    const bar = screen.querySelector('[data-hero-bar="enemy"]');
    if (bar) floatText(bar, `-${lastEnemyHp - e.hp}`);
  }
  if (lastPlayerHp !== null && p.hp < lastPlayerHp) {
    const bar = screen.querySelector('[data-hero-bar="player"]');
    if (bar) { floatText(bar, `-${lastPlayerHp - p.hp}`); shake(document.getElementById('table')); }
  }
  lastEnemyHp = e.hp;
  lastPlayerHp = p.hp;
}

function afterAction() {
  renderBattle();
  if (duel.over) setTimeout(showResult, 650);
}

function tryPlayHandCard(uid) {
  if (enemyThinking || duel.over || duel.active !== 'player') return;
  const card = duel.player.hand.find((c) => c.uid === uid);
  if (!card) return;
  if (!canPlay(duel, 'player', card)) {
    sfx.error();
    toast(card.cost > duel.player.energy ? `Not enough energy — ${card.name} costs ${card.cost}.` : 'Your board is full (5 minions).');
    return;
  }
  if (needsTarget(card)) {
    const targets = targetSide(card) === 'enemy' ? duel.enemy.board : duel.player.board;
    if (targets.length === 0 && card.effect.kind !== 'dmg') {
      sfx.error();
      toast(`${card.name} needs a ${targetSide(card)} minion to target.`);
      return;
    }
    armedCard = armedCard?.uid === uid ? null : card;
    selectedAttacker = null; armedPower = false;
    sfx.click();
    renderBattle();
    return;
  }
  const res = playCard(duel, 'player', uid);
  if (res.ok) { card.type === 'spell' ? sfx.spell() : sfx.play(); armedCard = null; }
  afterAction();
}

function clickMinion(uid, who) {
  if (enemyThinking || duel.over || duel.active !== 'player') return;
  if (armedCard && who === targetSide(armedCard)) {
    const res = playCard(duel, 'player', armedCard.uid, { kind: 'minion', who, uid });
    if (res.ok) sfx.spell();
    armedCard = null;
    afterAction();
    return;
  }
  if (armedPower && who === 'enemy') {
    const res = useHeroPower(duel, 'player', { kind: 'minion', who, uid });
    if (res.ok) sfx.spell();
    armedPower = false;
    afterAction();
    return;
  }
  if (who === 'player') {
    const m = duel.player.board.find((x) => x.uid === uid);
    if (m && m.ready) {
      selectedAttacker = selectedAttacker === uid ? null : uid;
      armedCard = null; armedPower = false;
      sfx.click();
      renderBattle();
    } else if (m) {
      toast(m.frozen ? `${m.name} is frozen.` : `${m.name} cannot attack yet — Swift minions can.`);
    }
    return;
  }
  if (who === 'enemy' && selectedAttacker) {
    const res = attack(duel, 'player', selectedAttacker, { kind: 'minion', who: 'enemy', uid });
    if (res.ok) { sfx.attack(); selectedAttacker = null; afterAction(); }
    else { sfx.error(); toast(res.reason === 'a Guard blocks the way' ? 'A Guard minion blocks the way — attack it first.' : 'That attack is not possible.'); }
  }
}

function clickEnemyHero() {
  if (enemyThinking || duel.over || duel.active !== 'player') return;
  if (armedCard && armedCard.effect.kind === 'dmg') {
    const res = playCard(duel, 'player', armedCard.uid, { kind: 'hero', who: 'enemy' });
    if (res.ok) sfx.spell();
    armedCard = null;
    afterAction();
    return;
  }
  if (armedPower && duel.hero.id === 'seraphine') {
    const res = useHeroPower(duel, 'player', { kind: 'hero', who: 'enemy' });
    if (res.ok) sfx.spell();
    armedPower = false;
    afterAction();
    return;
  }
  if (selectedAttacker) {
    const res = attack(duel, 'player', selectedAttacker, { kind: 'hero', who: 'enemy' });
    if (res.ok) { sfx.attack(); selectedAttacker = null; afterAction(); }
    else { sfx.error(); toast('A Guard minion blocks the way — attack it first.'); }
  }
}

function playerEndTurn() {
  if (enemyThinking || duel.over || duel.active !== 'player') return;
  selectedAttacker = null; armedCard = null; armedPower = false;
  endTurn(duel, 'player');
  enemyThinking = true;
  renderBattle();
  setTimeout(() => {
    planEnemyTurn(duel);
    enemyThinking = false;
    if (!duel.over) endTurn(duel, 'enemy');
    sfx.hurt();
    afterAction();
  }, 780);
}

function wireBattle() {
  screen.querySelectorAll('[data-hand]').forEach((el) => {
    el.addEventListener('click', () => tryPlayHandCard(Number(el.dataset.hand)));
  });
  screen.querySelectorAll('[data-minion]').forEach((el) => {
    el.addEventListener('click', () => clickMinion(Number(el.dataset.minion), el.dataset.who));
  });
  const enemyBar = screen.querySelector('[data-hero-bar="enemy"]');
  if (enemyBar) enemyBar.addEventListener('click', clickEnemyHero);
  const endBtn = document.getElementById('btn-end');
  if (endBtn) endBtn.addEventListener('click', playerEndTurn);
  const powerBtn = document.getElementById('btn-power');
  if (powerBtn) powerBtn.addEventListener('click', () => {
    if (enemyThinking || duel.over) return;
    if (duel.hero.id === 'bram') {
      const res = useHeroPower(duel, 'player');
      if (res.ok) sfx.heal();
      afterAction();
    } else {
      armedPower = !armedPower;
      armedCard = null; selectedAttacker = null;
      sfx.click();
      renderBattle();
    }
  });
  const concede = document.getElementById('btn-concede');
  if (concede) concede.addEventListener('click', () => { sfx.defeat(); renderTitle(); toast('Run conceded. The court keeps its secrets.'); });
}

/* ================= rewards & results ================= */
function draftChoices(n = 3) {
  const rng = makeRng(run.seed + run.stage * 104729 + run.wins * 31);
  const pool = shuffle(CARDS.filter((c) => c.rarity !== 'common' || rng() < 0.6), rng);
  const picks = [];
  for (const c of pool) {
    if (picks.length >= n) break;
    if (!picks.some((p) => p.id === c.id)) picks.push(c);
  }
  return picks;
}
function relicChoices(n = 3) {
  const rng = makeRng(run.seed + run.stage * 31337);
  return shuffle(RELICS.filter((r) => !run.relics.includes(r.id)), rng).slice(0, n);
}

function showResult() {
  const won = duel.winner === 'player';
  const drew = duel.winner === 'draw';
  run.hp = Math.max(1, duel.player.hp);
  if (won) {
    run.wins += 1;
    store.set('total-wins', store.get('total-wins', 0) + 1);
    store.set('best-stage', Math.max(store.get('best-stage', 0), run.wins));
    unlockAchievement('first-blood');
    if (run.wins >= 4) unlockAchievement('ladder-climber');
    if (run.stage >= OPPONENTS.length - 1) unlockAchievement('court-champion');
    if (duel.player.hp >= 20) unlockAchievement('overkill');
    if (duel.turn <= 6) unlockAchievement('glass-cannon');
    sfx.victory(); sfx.coin();
    burst(window.innerWidth / 2, 220, '#ffd27a', 26);
  } else {
    sfx.defeat();
  }
  const opp = currentOpponent();
  const goldGain = won ? Math.round(opp.gold * (run.relics.includes('gilded-coin') ? 1.5 : 1)) : 0;
  if (won) run.gold += goldGain;
  const isFinal = run.stage >= OPPONENTS.length - 1;
  const relicDue = won && run.mode !== 'quick' && (run.stage + 1) % 2 === 0 && run.relics.length < RELICS.length;
  const shrineDue = won && run.mode !== 'quick' && [2, 5].includes(run.stage);
  let pickedCard = run.mode === 'quick' || !won;
  let pickedRelic = !relicDue;
  let pickedShrine = !shrineDue;

  const statsHtml = `
    <div class="result-stats">
      <div class="rs"><b>${duel.turn}</b><span>turns</span></div>
      <div class="rs"><b>${duel.stats.damageDealt}</b><span>damage dealt</span></div>
      <div class="rs"><b>${duel.stats.minionsSlain}</b><span>minions slain</span></div>
      <div class="rs"><b>${Math.max(0, duel.player.hp)}</b><span>health left</span></div>
      ${won ? `<div class="rs"><b>+${goldGain}g</b><span>gold earned</span></div>` : ''}
    </div>`;

  function maybeEnableContinue() {
    const btn = document.getElementById('btn-continue');
    if (btn) btn.disabled = !(pickedCard && pickedRelic && pickedShrine);
  }

  overlayRoot.innerHTML = `
  <div class="overlay-backdrop">
    <div class="overlay-card pop-in">
      <h2 class="${won ? 'win' : 'lose'}">${won ? (isFinal && run.mode !== 'quick' ? '★ COURT CHAMPION ★' : 'VICTORY') : drew ? 'DRAW' : 'DEFEAT'}</h2>
      <p class="overlay-sub">${won
        ? `${esc(opp.name)} bows to ${esc(run.hero.name)}. ${isFinal && run.mode !== 'quick' ? 'The Ninth Tide falls silent — the court is yours.' : `Duel ${run.stage + 1} of ${OPPONENTS.length} won.`}`
        : `${esc(opp.name)} keeps the court… this time. Your run ends at duel ${run.stage + 1}.`}</p>
      ${statsHtml}
      ${!won ? `<p class="choice-title">The court remembers your ${run.wins} victor${run.wins === 1 ? 'y' : 'ies'}</p>
      <div class="ach-row" style="justify-content:center">
        ${OPPONENTS.map((o, i) => `<span class="ach ${i < run.wins ? 'unlocked' : ''}">${i < run.wins ? '★' : i === run.stage ? '✦' : '☆'} ${o.name}</span>`).join('')}
      </div>
      <p class="overlay-sub" style="margin-top:14px">Court wisdom: Guard minions must fall first · save board-clearing spells for a full enemy line · a drafted Epic beats a skipped draft.</p>` : ''}
      ${won && run.mode !== 'quick' ? `
        <p class="choice-title">Draft one card into your deck (${run.deck.length} cards)</p>
        <div class="choice-row" id="draft-row">
          ${draftChoices().map((c) => cardHtml(c, { attrs: `data-draft="${c.id}"` })).join('')}
        </div>
        <button class="chip-btn" id="btn-skip-draft" type="button">Skip draft · +25 gold</button>
        ${relicDue ? `
        <p class="choice-title">Choose a relic</p>
        <div class="choice-row" id="relic-row">
          ${relicChoices().map((r) => `
            <button class="relic-choice" data-relic="${r.id}" type="button">
              <div class="glyph">${r.glyph}</div><h4>${r.name}</h4><p>${r.text}</p>
            </button>`).join('')}
        </div>` : ''}
        ${shrineDue ? `
        <p class="choice-title">A shrine of the drowned court — choose a blessing</p>
        <div class="choice-row" id="shrine-row">
          <button class="relic-choice" data-shrine="heal" type="button"><div class="glyph">●</div><h4>Shrine of Tides</h4><p>Restore 12 health before the next duel.</p></button>
          <button class="relic-choice" data-shrine="maxhp" type="button"><div class="glyph">▲</div><h4>Shrine of Thorns</h4><p>+6 maximum health and heal 6.</p></button>
          <button class="relic-choice" data-shrine="epic" type="button"><div class="glyph">✦</div><h4>Shrine of the Void</h4><p>Add a random Epic card to your deck.</p></button>
        </div>` : ''}
      ` : ''}
      <div class="overlay-actions">
        ${won && run.mode !== 'quick' ? `<button class="big-btn" id="btn-continue" type="button" disabled>${isFinal ? 'Continue — Endless Tide' : `Next Duel: ${esc(OPPONENTS[Math.min(run.stage + 1, OPPONENTS.length - 1)].name)}`}</button>` : ''}
        ${won && run.mode === 'quick' ? '<button class="big-btn" id="btn-again" type="button">Another Quick Duel</button>' : ''}
        <button class="big-btn secondary" id="btn-home" type="button">${won ? 'Return to Title' : 'Try Again'}</button>
      </div>
    </div>
  </div>`;

  overlayRoot.querySelectorAll('[data-draft]').forEach((el) => {
    el.addEventListener('click', () => {
      if (pickedCard) return;
      pickedCard = true;
      run.deck.push(el.dataset.draft);
      el.style.boxShadow = '0 0 0 3px var(--gold-bright)';
      toast(`${CARD_BY_ID[el.dataset.draft].name} added to your deck.`);
      sfx.coin();
      maybeEnableContinue();
    });
  });
  const skip = document.getElementById('btn-skip-draft');
  if (skip) skip.addEventListener('click', () => {
    if (pickedCard) return;
    pickedCard = true;
    run.gold += 25;
    toast('+25 gold instead of a card.');
    sfx.coin();
    maybeEnableContinue();
  });
  overlayRoot.querySelectorAll('[data-relic]').forEach((el) => {
    el.addEventListener('click', () => {
      if (pickedRelic) return;
      pickedRelic = true;
      run.relics.push(el.dataset.relic);
      if (el.dataset.relic === 'seed-vault') { run.maxHp += 6; run.hp += 6; }
      el.style.borderColor = 'var(--gold-bright)';
      const r = RELICS.find((x) => x.id === el.dataset.relic);
      toast(`Relic claimed: ${r.name}.`);
      if (run.relics.length >= 3) unlockAchievement('collector');
      sfx.coin();
      maybeEnableContinue();
    });
  });
  overlayRoot.querySelectorAll('[data-shrine]').forEach((el) => {
    el.addEventListener('click', () => {
      if (pickedShrine) return;
      pickedShrine = true;
      const kind = el.dataset.shrine;
      if (kind === 'heal') { run.hp = Math.min(run.maxHp, run.hp + 12); toast('The shrine restores 12 health.'); sfx.heal(); }
      if (kind === 'maxhp') { run.maxHp += 6; run.hp += 6; toast('+6 maximum health.'); sfx.heal(); }
      if (kind === 'epic') {
        const epics = CARDS.filter((c) => c.rarity === 'epic' || c.rarity === 'legendary');
        const pick = epics[Math.floor(Math.random() * epics.length)];
        run.deck.push(pick.id);
        toast(`The void grants ${pick.name}.`);
        sfx.spell();
      }
      el.style.borderColor = 'var(--gold-bright)';
      maybeEnableContinue();
    });
  });
  const cont = document.getElementById('btn-continue');
  if (cont) cont.addEventListener('click', () => {
    overlayRoot.innerHTML = '';
    run.stage += 1;
    run.hp = Math.min(run.maxHp, run.hp + 4); // catch your breath between duels
    startDuel();
  });
  const again = document.getElementById('btn-again');
  if (again) again.addEventListener('click', () => { overlayRoot.innerHTML = ''; startRun('quick'); });
  document.getElementById('btn-home').addEventListener('click', () => { overlayRoot.innerHTML = ''; renderTitle(); });
  maybeEnableContinue();
}

/* ================= overlays: help & collection ================= */
function showHelp() {
  overlayRoot.innerHTML = `
  <div class="overlay-backdrop"><div class="overlay-card pop-in">
    <button class="close-x" id="btn-close" type="button">✕</button>
    <h2 style="font-size:30px">HOW TO PLAY</h2>
    <div class="help-body">
      <p>Reduce the enemy hero to <b>0 health</b> before they do the same to you. Climb all
      <b>eight duels</b> of the drowned court in one run — your health, deck and relics carry over.</p>
      <h3>Your turn</h3>
      <ul>
        <li>You gain <b>energy</b> each turn (◆ gems). Cards cost energy; unspent energy is lost.</li>
        <li>Click a green-rimmed card in your hand to play it. Aimed spells then ask for a target.</li>
        <li>Minions cannot attack the turn they are played — unless they have <b>Swift</b>.</li>
        <li>Click a ready (green-rimmed) minion, then click its target. Defenders strike back.</li>
        <li>Your <b>hero power</b> costs 2 energy, once per turn.</li>
      </ul>
      <h3>Keywords</h3>
      <ul>${Object.entries(KEYWORDS).map(([k, v]) => `<li><b>${k[0].toUpperCase() + k.slice(1)}</b> — ${v.split('— ')[1]}</li>`).join('')}</ul>
      <h3>The four suits</h3>
      <ul>${Object.values(SUITS).map((s) => `<li><b>${s.glyph} ${s.name}</b> — ${s.motto}</li>`).join('')}</ul>
      <h3>Between duels</h3>
      <ul>
        <li><b>Draft</b> one of three cards into your deck after every victory.</li>
        <li>Every second victory offers a <b>relic</b> that bends the rules for the whole run.</li>
        <li><b>Shrines</b> appear twice per run: heal, grow, or take a gift from the void.</li>
        <li>Run out of deck and <b>fatigue</b> will finish you — draw wisely.</li>
      </ul>
      <h3>Keyboard</h3>
      <ul><li><b>1–9</b> play a hand card · <b>E</b> end turn · <b>Esc</b> cancel targeting</li></ul>
    </div>
    <div class="overlay-actions"><button class="big-btn" id="btn-close2" type="button">To the Table</button></div>
  </div></div>`;
  const close = () => { overlayRoot.innerHTML = ''; };
  document.getElementById('btn-close').addEventListener('click', close);
  document.getElementById('btn-close2').addEventListener('click', close);
}

function showCollection() {
  overlayRoot.innerHTML = `
  <div class="overlay-backdrop"><div class="overlay-card pop-in" style="max-width:1080px">
    <button class="close-x" id="btn-close" type="button">✕</button>
    <h2 style="font-size:30px">THE COLLECTION</h2>
    <p class="overlay-sub">All ${CARDS.length} cards of the drowned court — ◆ Ember · ● Tide · ▲ Thorn · ✦ Void</p>
    <div class="collection-grid">${CARDS.map((c) => cardHtml(c)).join('')}</div>
    <div class="overlay-actions"><button class="big-btn" id="btn-close2" type="button">Back</button></div>
  </div></div>`;
  const close = () => { overlayRoot.innerHTML = ''; };
  document.getElementById('btn-close').addEventListener('click', close);
  document.getElementById('btn-close2').addEventListener('click', close);
}

/* ================= screenshot staging ================= */
function stageShot(kind) {
  store.set('achievements', ACHIEVEMENTS.map((a) => a.id));
  if (kind === 'title') { renderTitle(); return; }
  selectedHero = HEROES[0];
  run = {
    mode: 'campaign', hero: selectedHero, deck: [...selectedHero.deck, 'void-reaper', 'maelstrom'],
    relics: ['ember-heart', 'pearl-compass', 'siphon-chalice'], gold: 215, stage: 4,
    hp: 24, maxHp: 30, wins: 4, seed: 424242,
  };
  startDuel();
  // Build a rich mid-duel table from the game's own cards and rules.
  const put = (side, id, opts = {}) => {
    const m = instantiate(id);
    m.curAtk = m.atk + (opts.atk ?? 0);
    m.curHp = opts.hp ?? m.hp;
    m.ready = opts.ready ?? true;
    m.frozen = opts.frozen ?? false;
    if (opts.shield) m.shieldUp = true;
    side.board.push(m);
    return m;
  };
  duel.enemy.board = [];
  duel.player.board = [];
  put(duel.enemy, 'mirror-wraith', { shield: true });
  put(duel.enemy, 'void-reaper');
  put(duel.enemy, 'cult-acolyte', { hp: 2 });
  put(duel.enemy, 'shade', { frozen: true });
  put(duel.player, 'ember-duelist', { atk: 2 });
  put(duel.player, 'briar-knight');
  put(duel.player, 'pyre-hound', { hp: 2 });
  put(duel.player, 'oracle-of-pearls');
  duel.player.hand = ['phoenix-herald', 'wildfire', 'spark-bolt', 'storm-eel', 'renewal', 'starless-arrow'].map(instantiate);
  duel.enemy.hand = ['eclipse', 'shade', 'dark-pact', 'void-reaper'].map(instantiate);
  duel.turn = 6;
  duel.player.energy = 5; duel.player.maxEnergy = 8;
  duel.enemy.energy = 0; duel.enemy.maxEnergy = 8;
  duel.player.hp = 24; duel.player.shield = 4;
  duel.enemy.hp = 17; duel.enemy.shield = 0;
  duel.stats = { damageDealt: 21, cardsPlayed: 9, minionsSlain: 5, spellsCast: 3 };
  duel.log = [
    'Ember Duelist (5) trades with Mirror Wraith (4/4).',
    'The Soul Broker plays Void Reaper.',
    'Seraphine plays Oracle of Pearls and draws deep.',
    'Pyre Hound strikes The Soul Broker for 4.',
    'Soul Siphon drains Briar Knight — the Broker heals.',
    'Turn 6: the court holds its breath.',
  ];
  lastEnemyHp = duel.enemy.hp;
  lastPlayerHp = duel.player.hp;
  renderBattle();
  if (kind === 'victory' || kind === 'defeat') {
    duel.over = true;
    duel.winner = kind === 'victory' ? 'player' : 'enemy';
    if (kind === 'victory') { duel.enemy.hp = 0; duel.player.hp = 18; }
    else { duel.player.hp = 0; duel.enemy.hp = 9; }
    renderBattle();
    showResult();
  }
}

/* ================= boot ================= */
document.getElementById('btn-help').addEventListener('click', showHelp);
document.getElementById('btn-collection').addEventListener('click', showCollection);
document.getElementById('btn-mute').addEventListener('click', (ev) => {
  setMuted(!isMuted());
  ev.target.textContent = isMuted() ? 'Sound off' : 'Sound on';
  if (!isMuted()) startDrone();
});
document.addEventListener('keydown', (ev) => {
  if (!duel || overlayRoot.innerHTML) return;
  if (ev.key === 'Escape') { armedCard = null; armedPower = false; selectedAttacker = null; renderBattle(); }
  if (ev.key.toLowerCase() === 'e') playerEndTurn();
  const n = Number(ev.key);
  if (n >= 1 && n <= 9) {
    const card = duel.player.hand[n - 1];
    if (card) tryPlayHandCard(card.uid);
  }
});
startEmberField(document.getElementById('ember-field'));
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
else renderTitle();
