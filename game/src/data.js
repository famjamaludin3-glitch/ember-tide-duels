// data.js — every card, hero, opponent, relic and shrine blessing in
// EMBER & TIDE, an original card duel of the drowned court.
// Four suits wage the war: Ember burns, Tide flows, Thorn endures, Void hungers.

export const SUITS = {
  ember: { name: 'Ember', glyph: '◆', color: '#ff7a3c', deep: '#7a2408', motto: 'Burn first, ask the ashes.' },
  tide:  { name: 'Tide',  glyph: '●', color: '#39c2d7', deep: '#0a3d5c', motto: 'The sea always collects.' },
  thorn: { name: 'Thorn', glyph: '▲', color: '#7dd069', deep: '#1e4d1a', motto: 'Grow through the wound.' },
  void:  { name: 'Void',  glyph: '✦', color: '#b98cff', deep: '#341257', motto: 'Every light owes a shadow.' },
};

export const KEYWORDS = {
  guard:  'Guard — enemies must attack this first.',
  swift:  'Swift — can attack the turn it is played.',
  shield: 'Shield — ignores the first damage it takes.',
  drain:  'Drain — heals your hero for the damage it deals.',
  pierce: 'Pierce — excess damage spills onto the enemy hero.',
  venom:  'Venom — destroys any minion it damages.',
  echo:   'Echo — when played, add a copy to your hand.',
  thorns: 'Thorns — attackers take 2 damage back.',
};

// [id, name, suit, cost, atk, hp, rarity, keywords, text, effect]
// effect codes are resolved by engine.js: dmg, dmgAll, heal, draw, buff,
// freeze, burnHero, shieldHero, summon, drainSpell, energy, buffAll.
const RAW_CARDS = [
  // ---- EMBER: aggression, burn, sacrifice ----
  ['cinder-imp', 'Cinder Imp', 'ember', 1, 2, 1, 'common', ['swift'], 'Swift. It giggles as it burns.', null],
  ['ash-squire', 'Ash Squire', 'ember', 2, 2, 3, 'common', ['guard'], 'Guard. Holds the line with a borrowed shield.', null],
  ['pyre-hound', 'Pyre Hound', 'ember', 3, 4, 3, 'common', ['swift'], 'Swift. Bred from the coals of a fallen kennel.', null],
  ['ember-duelist', 'Ember Duelist', 'ember', 3, 3, 4, 'rare', ['pierce'], 'Pierce. Her blade finds the gap in every guard.', null],
  ['magma-golem', 'Magma Golem', 'ember', 6, 7, 8, 'epic', ['guard'], 'Guard. A mountain that learned to walk downhill.', null],
  ['phoenix-herald', 'Phoenix Herald', 'ember', 7, 6, 6, 'legendary', ['swift', 'drain'], 'Swift, Drain. Death is merely its intermission.', null],
  ['spark-bolt', 'Spark Bolt', 'ember', 1, 0, 0, 'common', [], 'Deal 3 damage to any target.', { kind: 'dmg', n: 3 }],
  ['wildfire', 'Wildfire', 'ember', 4, 0, 0, 'rare', [], 'Deal 3 damage to ALL enemy minions.', { kind: 'dmgAll', n: 3 }],
  ['forge-rage', 'Forge Rage', 'ember', 2, 0, 0, 'common', [], 'Give a friendly minion +3/+1.', { kind: 'buff', atk: 3, hp: 1 }],
  // ---- TIDE: draw, freeze, control ----
  ['tide-sprite', 'Tide Sprite', 'tide', 1, 1, 2, 'common', ['echo'], 'Echo. One splash, two ripples.', null],
  ['reef-warden', 'Reef Warden', 'tide', 3, 2, 6, 'common', ['guard', 'shield'], 'Guard, Shield. The reef remembers every ship.', null],
  ['storm-eel', 'Storm Eel', 'tide', 4, 5, 4, 'rare', ['swift'], 'Swift. Lightning with a heartbeat.', null],
  ['oracle-of-pearls', 'Oracle of Pearls', 'tide', 4, 3, 5, 'rare', [], 'When played, draw 2 cards.', { kind: 'onPlayDraw', n: 2 }],
  ['leviathan', 'The Ninth Leviathan', 'tide', 8, 9, 10, 'legendary', ['guard'], 'Guard. The tide that ended the old court.', null],
  ['frost-lance', 'Frost Lance', 'tide', 2, 0, 0, 'common', [], 'Deal 2 damage and Freeze a minion.', { kind: 'freeze', n: 2 }],
  ['second-wind', 'Second Wind', 'tide', 2, 0, 0, 'common', [], 'Draw 2 cards and gain 1 energy.', { kind: 'drawEnergy', n: 2 }],
  ['healing-rain', 'Healing Rain', 'tide', 3, 0, 0, 'rare', [], 'Restore 8 health to your hero and draw 1.', { kind: 'healDraw', n: 8 }],
  ['maelstrom', 'Maelstrom', 'tide', 5, 0, 0, 'epic', [], 'Deal 4 damage to all minions, both sides.', { kind: 'dmgBoth', n: 4 }],
  // ---- THORN: growth, thorns, endurance ----
  ['sproutling', 'Sproutling', 'thorn', 1, 1, 3, 'common', ['thorns'], 'Thorns. Small, green, and deeply offended.', null],
  ['briar-knight', 'Briar Knight', 'thorn', 3, 3, 5, 'common', ['guard', 'thorns'], 'Guard, Thorns. His armour grows back. So does he.', null],
  ['venom-asp', 'Venom Asp', 'thorn', 2, 2, 2, 'rare', ['venom'], 'Venom. One bite settles any argument.', null],
  ['elder-treant', 'Elder Treant', 'thorn', 6, 5, 11, 'epic', ['guard', 'thorns'], 'Guard, Thorns. It was old when the court drowned.', null],
  ['bloom-druid', 'Bloom Druid', 'thorn', 4, 4, 5, 'rare', ['drain'], 'Drain. Every wound she closes opens a flower.', null],
  ['overgrowth', 'Overgrowth', 'thorn', 3, 0, 0, 'rare', [], 'Give all friendly minions +1/+2.', { kind: 'buffAll', atk: 1, hp: 2 }],
  ['seed-bomb', 'Seed Bomb', 'thorn', 2, 0, 0, 'common', [], 'Deal 2 damage to all enemy minions.', { kind: 'dmgAll', n: 2 }],
  ['renewal', 'Renewal', 'thorn', 2, 0, 0, 'common', [], 'Restore 6 health. Gain 4 Shield.', { kind: 'healShield', n: 6, shield: 4 }],
  ['thorn-queen', 'The Thorn Queen', 'thorn', 7, 7, 9, 'legendary', ['thorns', 'drain'], 'Thorns, Drain. Her crown is a warning.', null],
  // ---- VOID: drain, sacrifice, dread ----
  ['shade', 'Gutter Shade', 'void', 2, 3, 2, 'common', ['swift'], 'Swift. It was a person once. Briefly.', null],
  ['cult-acolyte', 'Cult Acolyte', 'void', 2, 2, 3, 'common', ['drain'], 'Drain. The tithe is always paid in red.', null],
  ['void-reaper', 'Void Reaper', 'void', 5, 6, 5, 'epic', ['venom', 'drain'], 'Venom, Drain. It harvests what the light abandons.', null],
  ['dread-colossus', 'Dread Colossus', 'void', 8, 10, 9, 'legendary', ['pierce'], 'Pierce. Bells toll in towns it has never visited.', null],
  ['soul-siphon', 'Soul Siphon', 'void', 3, 0, 0, 'rare', [], 'Deal 4 damage to a minion. Heal for that much.', { kind: 'drainSpell', n: 4 }],
  ['dark-pact', 'Dark Pact', 'void', 1, 0, 0, 'rare', [], 'Take 3 damage. Draw 2 cards.', { kind: 'pact', n: 3 }],
  ['eclipse', 'Eclipse', 'void', 6, 0, 0, 'epic', [], 'Deal 5 damage to ALL enemy minions and their hero.', { kind: 'eclipse', n: 5 }],
  ['mirror-wraith', 'Mirror Wraith', 'void', 4, 4, 4, 'rare', ['shield', 'echo'], 'Shield, Echo. It wears your face better than you do.', null],
  ['starless-arrow', 'Starless Arrow', 'void', 3, 0, 0, 'common', [], 'Deal 5 damage to any target.', { kind: 'dmg', n: 5 }],
];

export const CARDS = RAW_CARDS.map(([id, name, suit, cost, atk, hp, rarity, keywords, text, effect]) => ({
  id, name, suit, cost, atk, hp, rarity, keywords, text, effect,
  type: effect && atk === 0 ? 'spell' : 'minion',
  glyph: SUITS[suit].glyph,
}));
export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

export const HEROES = [
  {
    id: 'seraphine', name: 'Seraphine', title: 'Ember Knight of the Ashen Court', suit: 'ember',
    hp: 30, glyph: '◆', passive: 'Kindling Heart — your Ember minions have +1 Attack.',
    power: 'Flame Lash (2 energy): deal 2 damage to any target.',
    deck: ['cinder-imp', 'cinder-imp', 'ash-squire', 'ash-squire', 'pyre-hound', 'pyre-hound', 'ember-duelist', 'ember-duelist',
      'spark-bolt', 'spark-bolt', 'forge-rage', 'wildfire', 'shade', 'cult-acolyte', 'sproutling', 'briar-knight',
      'tide-sprite', 'frost-lance', 'starless-arrow', 'magma-golem', 'seed-bomb', 'second-wind', 'venom-asp', 'phoenix-herald'],
  },
  {
    id: 'marisol', name: 'Marisol', title: 'Tide Oracle, Keeper of Pearls', suit: 'tide',
    hp: 30, glyph: '●', passive: 'Deep Current — draw an extra card every third turn.',
    power: 'Riptide (2 energy): Freeze an enemy minion and deal 1 damage.',
    deck: ['tide-sprite', 'tide-sprite', 'reef-warden', 'reef-warden', 'storm-eel', 'storm-eel', 'oracle-of-pearls', 'oracle-of-pearls',
      'frost-lance', 'frost-lance', 'second-wind', 'second-wind', 'healing-rain', 'maelstrom', 'sproutling', 'briar-knight',
      'cinder-imp', 'spark-bolt', 'bloom-druid', 'cult-acolyte', 'mirror-wraith', 'overgrowth', 'ash-squire', 'leviathan'],
  },
  {
    id: 'bram', name: 'Bram', title: 'Thorn Warden of the Sunken Grove', suit: 'thorn',
    hp: 34, glyph: '▲', passive: 'Barkskin — your hero starts each duel with 5 Shield.',
    power: 'Photosynthesis (2 energy): restore 4 health to your hero.',
    deck: ['sproutling', 'sproutling', 'briar-knight', 'briar-knight', 'venom-asp', 'venom-asp', 'bloom-druid', 'bloom-druid',
      'overgrowth', 'overgrowth', 'seed-bomb', 'renewal', 'renewal', 'ash-squire', 'reef-warden', 'cult-acolyte',
      'tide-sprite', 'forge-rage', 'healing-rain', 'elder-treant', 'pyre-hound', 'frost-lance', 'mirror-wraith', 'thorn-queen'],
  },
];

export const OPPONENTS = [
  { id: 'pip', name: 'Pip the Deckhand', title: 'He shuffles. He hopes.', suit: 'tide', hp: 22, ai: 1, gold: 40,
    deck: ['tide-sprite', 'cinder-imp', 'sproutling', 'ash-squire', 'spark-bolt', 'shade', 'cult-acolyte', 'briar-knight', 'pyre-hound', 'frost-lance', 'seed-bomb', 'reef-warden'] },
  { id: 'sister-ash', name: 'Sister Ash', title: 'Confessor of the Pyre', suit: 'ember', hp: 26, ai: 1, gold: 55,
    deck: ['cinder-imp', 'cinder-imp', 'ash-squire', 'pyre-hound', 'ember-duelist', 'spark-bolt', 'forge-rage', 'wildfire', 'shade', 'cult-acolyte', 'magma-golem', 'starless-arrow'] },
  { id: 'captain-reef', name: 'Captain Reef', title: 'Admiral of a Sunken Fleet', suit: 'tide', hp: 28, ai: 2, gold: 70,
    deck: ['tide-sprite', 'reef-warden', 'reef-warden', 'storm-eel', 'oracle-of-pearls', 'frost-lance', 'second-wind', 'healing-rain', 'briar-knight', 'ash-squire', 'maelstrom', 'mirror-wraith'] },
  { id: 'mother-briar', name: 'Mother Briar', title: 'She prunes the unworthy', suit: 'thorn', hp: 29, ai: 2, gold: 85,
    deck: ['sproutling', 'sproutling', 'briar-knight', 'venom-asp', 'bloom-druid', 'overgrowth', 'seed-bomb', 'renewal', 'elder-treant', 'cult-acolyte', 'reef-warden', 'bloom-druid'] },
  { id: 'the-broker', name: 'The Soul Broker', title: 'Every debt comes due', suit: 'void', hp: 30, ai: 2, gold: 100,
    deck: ['shade', 'shade', 'cult-acolyte', 'mirror-wraith', 'void-reaper', 'soul-siphon', 'dark-pact', 'starless-arrow', 'eclipse', 'ember-duelist', 'storm-eel', 'venom-asp'] },
  { id: 'twin-heralds', name: 'The Twin Heralds', title: 'Fire above, flood below', suit: 'ember', hp: 34, ai: 3, gold: 120,
    deck: ['cinder-imp', 'pyre-hound', 'ember-duelist', 'phoenix-herald', 'storm-eel', 'oracle-of-pearls', 'wildfire', 'maelstrom', 'spark-bolt', 'frost-lance', 'magma-golem', 'leviathan'] },
  { id: 'thorn-queen-boss', name: 'The Thorn Queen', title: 'Her crown is a warning', suit: 'thorn', hp: 34, ai: 3, gold: 150,
    deck: ['sproutling', 'briar-knight', 'briar-knight', 'venom-asp', 'bloom-druid', 'elder-treant', 'thorn-queen', 'overgrowth', 'seed-bomb', 'renewal', 'void-reaper', 'seed-bomb'] },
  { id: 'ninth-tide', name: 'Voice of the Ninth Tide', title: 'Final duel of the drowned court', suit: 'void', hp: 44, ai: 3, gold: 250,
    deck: ['shade', 'cult-acolyte', 'mirror-wraith', 'void-reaper', 'dread-colossus', 'eclipse', 'soul-siphon', 'dark-pact', 'leviathan', 'phoenix-herald', 'maelstrom', 'starless-arrow'] },
];

export const RELICS = [
  { id: 'ember-heart', name: 'Ember Heart', glyph: '◆', text: 'Your Ember minions have +1 Attack.' },
  { id: 'pearl-compass', name: 'Pearl Compass', glyph: '●', text: 'Draw an extra card at the start of each duel.' },
  { id: 'bark-amulet', name: 'Bark Amulet', glyph: '▲', text: 'Start each duel with 6 Shield.' },
  { id: 'void-lens', name: 'Void Lens', glyph: '✦', text: 'Your spells deal +1 damage.' },
  { id: 'war-drum', name: 'War Drum', glyph: '◆', text: 'Start each duel with +1 energy on turn one.' },
  { id: 'siphon-chalice', name: 'Siphon Chalice', glyph: '✦', text: 'Heal 2 whenever an enemy minion dies.' },
  { id: 'tide-bell', name: 'Tide Bell', glyph: '●', text: 'Your hero power costs 1 less.' },
  { id: 'seed-vault', name: 'Seed Vault', glyph: '▲', text: '+6 maximum health.' },
  { id: 'gilded-coin', name: 'Gilded Coin', glyph: '◆', text: 'Earn 50% more gold from victories.' },
  { id: 'mirror-shard', name: 'Mirror Shard', glyph: '✦', text: 'The first card you play each duel Echoes.' },
  { id: 'storm-banner', name: 'Storm Banner', glyph: '●', text: 'Your minions with Swift have +1/+1.' },
  { id: 'thorn-circlet', name: 'Thorn Circlet', glyph: '▲', text: 'Enemy attackers take 1 damage.' },
];

export const SHRINES = [
  { id: 'shrine-flame', name: 'Shrine of Flame', text: 'Gain the Ember Heart relic, or heal 10.' },
  { id: 'shrine-tide', name: 'Shrine of Tides', text: 'Draw from the deep: add a random Epic card to your deck.' },
  { id: 'shrine-thorn', name: 'Shrine of Thorns', text: '+6 maximum health and heal to full.' },
];

export const ACHIEVEMENTS = [
  { id: 'first-blood', name: 'First Blood', text: 'Win your first duel.' },
  { id: 'ladder-climber', name: 'Ladder Climber', text: 'Defeat four opponents in one run.' },
  { id: 'court-champion', name: 'Court Champion', text: 'Defeat the Voice of the Ninth Tide.' },
  { id: 'collector', name: 'Collector', text: 'Hold three relics at once.' },
  { id: 'overkill', name: 'Overkill', text: 'Win with 20 or more health remaining.' },
  { id: 'glass-cannon', name: 'Glass Cannon', text: 'Win a duel in 6 turns or fewer.' },
];
