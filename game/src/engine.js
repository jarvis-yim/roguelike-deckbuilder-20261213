// Ember Spire — game engine. Pure state + rules; the UI renders state and
// animates the fx events each action returns. All randomness flows through
// one seeded RNG so a run is fully reproducible from its seed.
import { CARD_DEFS, STARTER_DECK, RELIC_DEFS, POTION_DEFS, ENEMY_DEFS, ENCOUNTERS, EVENTS } from './data.js';

let uidCounter = 1;
const nextUid = () => uidCounter++;

export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Game {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.rng = makeRng(this.seed);
    this.screen = 'title';
    this.floor = 0;
    this.player = {
      hp: 80, maxHp: 80, gold: 99,
      deck: STARTER_DECK.map((id) => ({ uid: nextUid(), id, up: false })),
      relics: [], potions: ['heal'],
    };
    this.stats = { kills: 0, elites: 0, cardsPlayed: 0, damageDealt: 0, turns: 0, goldEarned: 0 };
    this.map = this.genMap();
    this.currentNode = null;      // node id the player stands on (null = before floor 1)
    this.visited = new Set();
    this.combat = null;
    this.reward = null;
    this.shop = null;
    this.event = null;
    this.message = '';
    this.phoenixUsed = false;
    this.bossDefeated = false;
  }

  // ---------- rng helpers ----------
  rand() { return this.rng(); }
  randInt(lo, hi) { return lo + Math.floor(this.rng() * (hi - lo + 1)); }
  pick(arr) { return arr[Math.floor(this.rng() * arr.length)]; }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  chance(p) { return this.rng() < p; }

  // ---------- map ----------
  genMap() {
    const ROWS = 15;
    const rows = [];
    for (let r = 0; r < ROWS; r++) {
      const count = r === 0 ? 3 : this.randInt(2, 4);
      const nodes = [];
      for (let i = 0; i < count; i++) {
        nodes.push({ id: `n${r}-${i}`, row: r, col: i, cols: count, type: this.nodeType(r), next: [] });
      }
      rows.push(nodes);
    }
    rows.push([{ id: 'boss', row: ROWS, col: 0, cols: 1, type: 'boss', next: [] }]);
    for (let r = 0; r < rows.length - 1; r++) {
      const cur = rows[r], nxt = rows[r + 1];
      // every next-row node gets at least one incoming edge from the nearest column
      for (const n of nxt) {
        const nx = (n.col + 0.5) / n.cols;
        let best = cur[0], bestD = Infinity;
        for (const c of cur) {
          const d = Math.abs((c.col + 0.5) / c.cols - nx);
          if (d < bestD) { bestD = d; best = c; }
        }
        if (!best.next.includes(n.id)) best.next.push(n.id);
      }
      // every current node gets at least one outgoing edge, plus a few extra branches
      for (const c of cur) {
        const cx = (c.col + 0.5) / c.cols;
        const sorted = [...nxt].sort((a, b) =>
          Math.abs((a.col + 0.5) / a.cols - cx) - Math.abs((b.col + 0.5) / b.cols - cx));
        if (c.next.length === 0) c.next.push(sorted[0].id);
        if (sorted[1] && this.chance(0.45) && !c.next.includes(sorted[1].id)) c.next.push(sorted[1].id);
      }
    }
    const byId = {};
    for (const row of rows) for (const n of row) byId[n.id] = n;
    return { rows, byId, totalRows: rows.length };
  }

  nodeType(row) {
    if (row === 0) return 'combat';
    if (row === 14) return 'rest';
    if (row === 7) return this.chance(0.5) ? 'treasure' : 'elite';
    const roll = this.rng();
    if (roll < 0.46) return 'combat';
    if (roll < 0.58) return row >= 3 ? 'elite' : 'combat';
    if (roll < 0.70) return 'event';
    if (roll < 0.80) return 'rest';
    if (roll < 0.90) return 'shop';
    return 'treasure';
  }

  reachableNodes() {
    if (!this.currentNode) return this.map.rows[0].map((n) => n.id);
    return this.map.byId[this.currentNode].next;
  }

  // ---------- cards ----------
  cardDef(inst) {
    const base = CARD_DEFS[inst.id];
    if (!inst.up || !base.up) return base;
    return { ...base, ...base.up };
  }
  cardText(inst) {
    const d = this.cardDef(inst);
    return d.text.replace(/\{(\w+)\}/g, (_, k) => {
      let v = d[k];
      if (k === 'dmg' && inst.bonus) v += inst.bonus;
      return v === undefined ? '?' : String(v);
    });
  }
  cardName(inst) {
    return CARD_DEFS[inst.id].name + (inst.up ? '+' : '');
  }
  randomCardId(rareBoost = 0) {
    const roll = this.rng();
    let rarity = 'common';
    if (roll < 0.04 + rareBoost) rarity = 'rare';
    else if (roll < 0.38 + rareBoost) rarity = 'uncommon';
    const pool = Object.keys(CARD_DEFS).filter((id) => CARD_DEFS[id].rarity === rarity);
    return this.pick(pool);
  }
  addCard(id, up = false) {
    const inst = { uid: nextUid(), id, up };
    this.player.deck.push(inst);
    return inst;
  }
  hasRelic(id) { return this.player.relics.includes(id); }
  gainRelic(id) {
    if (this.hasRelic(id)) { this.player.gold += 40; return 'duplicate'; }
    this.player.relics.push(id);
    if (id === 'bloodvial') { this.player.maxHp += 10; this.heal(10); }
    return 'gained';
  }
  randomRelic() {
    const pool = Object.keys(RELIC_DEFS).filter((id) => !this.hasRelic(id));
    return pool.length ? this.pick(pool) : null;
  }
  heal(amount) {
    const before = this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount);
    return this.player.hp - before;
  }

  // ---------- node entry ----------
  enterNode(nodeId) {
    const node = this.map.byId[nodeId];
    this.currentNode = nodeId;
    this.visited.add(nodeId);
    this.floor = node.row + 1;
    this.message = '';
    switch (node.type) {
      case 'combat': this.startCombat(this.encounterFor(node.row), false); break;
      case 'elite': this.startCombat(this.pick(ENCOUNTERS.elite), true); break;
      case 'boss': this.startCombat(ENCOUNTERS.boss[0], true, true); break;
      case 'rest': this.screen = 'rest'; break;
      case 'shop': this.openShop(); break;
      case 'event': this.event = { def: this.pick(EVENTS), resolved: null }; this.screen = 'event'; break;
      case 'treasure': {
        const relic = this.randomRelic();
        const gold = this.randInt(30, 60);
        this.player.gold += gold;
        if (relic) this.gainRelic(relic);
        this.reward = { gold, relic, cards: null, potion: null, treasure: true };
        this.screen = 'reward';
        break;
      }
      default: this.screen = 'map';
    }
  }

  encounterFor(row) {
    if (row <= 2) return this.pick(ENCOUNTERS.easy);
    if (row <= 9) return this.pick(ENCOUNTERS.normal);
    return this.pick(this.chance(0.5) ? ENCOUNTERS.normal : ENCOUNTERS.hard);
  }

  // ---------- combat ----------
  startCombat(enemyIds, elite, boss = false) {
    const scale = 1 + this.floor * 0.03;
    const enemies = enemyIds.map((id) => {
      const def = ENEMY_DEFS[id];
      const hp = Math.round(this.randInt(def.hp[0], def.hp[1]) * (boss ? 1 : scale));
      return {
        uid: nextUid(), defId: id, name: def.name, hue: def.hue, shape: def.shape,
        hp, maxHp: hp, block: 0, strength: 0, weak: 0, vuln: 0, poison: 0, thorns: 0,
        elite: !!def.elite, boss: !!def.boss, intent: null, usedOnce: new Set(), flash: 0,
      };
    });
    const drawPile = this.shuffle(this.player.deck.map((c) => ({ ...c, bonus: 0 })));
    this.combat = {
      enemies, elite, boss, turn: 0, over: false,
      drawPile, hand: [], discardPile: [], exhaustPile: [],
      energy: 3, maxEnergy: 3, block: 0, strength: 0, dexterity: 0,
      weak: 0, vuln: 0, regen: 0, thorns: 0, firstTurn: true,
    };
    if (this.hasRelic('warbanner')) this.combat.strength += 1;
    if (this.hasRelic('ironrose')) this.combat.dexterity += 1;
    if (this.hasRelic('stoneidol')) this.combat.block += 8;
    for (const e of enemies) this.rollIntent(e);
    this.screen = 'combat';
    this.beginPlayerTurn();
  }

  rollIntent(enemy) {
    const def = ENEMY_DEFS[enemy.defId];
    const options = def.moves.filter((m) => !(m.once && enemy.usedOnce.has(m)));
    const totalW = options.reduce((s, m) => s + m.w, 0);
    let roll = this.rng() * totalW;
    let move = options[0];
    for (const m of options) { roll -= m.w; if (roll <= 0) { move = m; break; } }
    if (move.once) enemy.usedOnce.add(move);
    enemy.intent = move;
  }

  intentText(enemy) {
    const m = enemy.intent;
    if (!m) return '';
    const scale = 1 + this.floor * 0.02;
    if (m.kind === 'attack') {
      const dmg = this.enemyHitDamage(enemy, m);
      return m.hits > 1 ? `⚔ ${dmg}×${m.hits}` : `⚔ ${dmg}`;
    }
    if (m.kind === 'defend') return `🛡 ${Math.round((m.block || 0) * scale)}`;
    if (m.kind === 'buff') return '⬆ Buff';
    if (m.kind === 'debuff') return '☠ Debuff';
    return '?';
  }

  enemyHitDamage(enemy, move) {
    const scale = 1 + this.floor * 0.015;
    let dmg = Math.round(move.dmg * scale) + enemy.strength;
    if (enemy.weak > 0) dmg = Math.floor(dmg * 0.75);
    return Math.max(0, dmg);
  }

  beginPlayerTurn() {
    const c = this.combat;
    c.turn++;
    this.stats.turns++;
    c.block = 0;
    c.energy = c.maxEnergy + (c.firstTurn && this.hasRelic('lantern') ? 1 : 0);
    const fx = [];
    if (c.regen > 0) {
      const healed = this.heal(c.regen);
      if (healed > 0) fx.push({ kind: 'heal', target: 'player', amount: healed });
    }
    const drawCount = 5 + (c.firstTurn && this.hasRelic('swiftboots') ? 1 : 0);
    c.firstTurn = false;
    this.drawCards(drawCount, fx);
    return fx;
  }

  drawCards(n, fx = []) {
    const c = this.combat;
    for (let i = 0; i < n; i++) {
      if (c.hand.length >= 10) break;
      if (c.drawPile.length === 0) {
        if (c.discardPile.length === 0) break;
        c.drawPile = this.shuffle(c.discardPile);
        c.discardPile = [];
        fx.push({ kind: 'shuffle' });
      }
      c.hand.push(c.drawPile.pop());
    }
    fx.push({ kind: 'draw' });
    return fx;
  }

  // Damage from player card to one enemy. Returns fx events.
  damageEnemy(enemy, raw, fx) {
    const c = this.combat;
    let dmg = raw;
    if (c.weak > 0) dmg = Math.floor(dmg * 0.75);
    if (enemy.vuln > 0) dmg = Math.floor(dmg * 1.5);
    dmg = Math.max(0, dmg);
    const blocked = Math.min(enemy.block, dmg);
    enemy.block -= blocked;
    const hpDmg = dmg - blocked;
    enemy.hp -= hpDmg;
    enemy.flash = Date.now();
    this.stats.damageDealt += hpDmg;
    fx.push({ kind: blocked > 0 && hpDmg === 0 ? 'blocked' : 'hit', target: enemy.uid, amount: hpDmg, blocked });
    if (enemy.thorns > 0 && hpDmg >= 0) this.damagePlayer(enemy.thorns, fx, true);
    if (enemy.hp <= 0) this.killEnemy(enemy, fx);
  }

  killEnemy(enemy, fx) {
    const c = this.combat;
    c.enemies = c.enemies.filter((e) => e.uid !== enemy.uid);
    this.stats.kills++;
    if (enemy.elite) this.stats.elites++;
    if (enemy.boss) this.bossDefeated = true;
    fx.push({ kind: 'kill', target: enemy.uid, name: enemy.name });
  }

  // Damage to the player (block first). raw=true skips vulnerable multiplier (thorns/poison style).
  damagePlayer(raw, fx, rawMode = false) {
    const c = this.combat;
    let dmg = raw;
    if (!rawMode && c && c.vuln > 0) dmg = Math.floor(dmg * 1.5);
    const blocked = c ? Math.min(c.block, dmg) : 0;
    if (c) c.block -= blocked;
    const hpDmg = dmg - blocked;
    this.player.hp -= hpDmg;
    fx.push({ kind: blocked > 0 && hpDmg === 0 ? 'pblocked' : 'phit', target: 'player', amount: hpDmg, blocked });
    if (this.player.hp <= 0) {
      if (this.hasRelic('phoenixegg') && !this.phoenixUsed) {
        this.phoenixUsed = true;
        this.player.hp = 20;
        fx.push({ kind: 'revive', target: 'player', amount: 20 });
      } else {
        this.player.hp = 0;
        if (c) c.over = true;
        fx.push({ kind: 'playerDeath' });
      }
    }
    return hpDmg;
  }

  canPlay(inst) {
    const d = this.cardDef(inst);
    return this.combat && !this.combat.over && !d.unplayable && d.cost <= this.combat.energy;
  }
  needsTarget(inst) {
    const d = this.cardDef(inst);
    return d.type === 'attack' && !d.all;
  }

  playCard(handIndex, targetUid) {
    const c = this.combat;
    const inst = c.hand[handIndex];
    if (!inst || !this.canPlay(inst)) return null;
    const d = this.cardDef(inst);
    const fx = [{ kind: 'play', card: this.cardName(inst) }];
    c.energy -= d.cost;
    c.hand.splice(handIndex, 1);
    this.stats.cardsPlayed++;

    const targets = d.all ? [...c.enemies]
      : c.enemies.filter((e) => e.uid === targetUid).slice(0, 1);
    if (d.dmg) {
      const hits = d.hits || 1;
      for (let h = 0; h < hits; h++) {
        for (const e of targets) {
          if (c.enemies.includes(e)) {
            this.damageEnemy(e, d.dmg + (inst.bonus || 0) + c.strength, fx);
          }
        }
        if (c.enemies.length === 0) break;
      }
    }
    for (const e of targets) {
      if (!c.enemies.includes(e)) continue;
      if (d.vuln) { e.vuln += d.vuln; fx.push({ kind: 'debuff', target: e.uid, label: `Vulnerable ${d.vuln}` }); }
      if (d.weak) { e.weak += d.weak; fx.push({ kind: 'debuff', target: e.uid, label: `Weak ${d.weak}` }); }
      if (d.poison) { e.poison += d.poison; fx.push({ kind: 'poisonApply', target: e.uid, amount: d.poison }); }
    }
    if (d.poisonAll) for (const e of [...c.enemies]) {
      e.poison += d.poisonAll;
      fx.push({ kind: 'poisonApply', target: e.uid, amount: d.poisonAll });
    }
    if (d.weakAll) for (const e of [...c.enemies]) {
      e.weak += d.weakAll;
      fx.push({ kind: 'debuff', target: e.uid, label: `Weak ${d.weakAll}` });
    }
    if (d.block) {
      const gained = d.block + c.dexterity;
      c.block += gained;
      fx.push({ kind: 'block', target: 'player', amount: gained });
    }
    if (d.strength) { c.strength += d.strength; fx.push({ kind: 'power', label: `+${d.strength} Strength` }); }
    if (d.dexterity) { c.dexterity += d.dexterity; fx.push({ kind: 'power', label: `+${d.dexterity} Dexterity` }); }
    if (d.regen) { c.regen += d.regen; fx.push({ kind: 'power', label: `Regen ${d.regen}` }); }
    if (d.thorns) { c.thorns += d.thorns; fx.push({ kind: 'power', label: `Thorns ${d.thorns}` }); }
    if (d.energy) { c.energy += d.energy; fx.push({ kind: 'energy', amount: d.energy }); }
    if (d.heal) { const h = this.heal(d.heal); fx.push({ kind: 'heal', target: 'player', amount: h }); }
    if (d.healOnHit) { const h = this.heal(d.healOnHit); fx.push({ kind: 'heal', target: 'player', amount: h }); }
    if (d.selfDmg) this.damagePlayer(d.selfDmg, fx, true);
    if (d.grow) inst.bonus = (inst.bonus || 0) + d.grow;
    if (d.draw) this.drawCards(d.draw, fx);

    if (d.type === 'power' || d.exhaust) c.exhaustPile.push(inst);
    else c.discardPile.push(inst);

    this.checkCombatEnd(fx);
    return fx;
  }

  usePotion(index, targetUid) {
    const id = this.player.potions[index];
    if (!id || !this.combat || this.combat.over) return null;
    const fx = [{ kind: 'potion', label: POTION_DEFS[id].name }];
    const c = this.combat;
    if (id === 'heal') fx.push({ kind: 'heal', target: 'player', amount: this.heal(20) });
    if (id === 'block') { c.block += 15; fx.push({ kind: 'block', target: 'player', amount: 15 }); }
    if (id === 'energy') { c.energy += 2; fx.push({ kind: 'energy', amount: 2 }); }
    if (id === 'strength') { c.strength += 2; fx.push({ kind: 'power', label: '+2 Strength' }); }
    if (id === 'fire') {
      const e = c.enemies.find((x) => x.uid === targetUid) || c.enemies[0];
      if (e) {
        const blocked = Math.min(e.block, 20);
        e.block -= blocked;
        e.hp -= 20 - blocked;
        e.flash = Date.now();
        fx.push({ kind: 'hit', target: e.uid, amount: 20 - blocked, blocked });
        if (e.hp <= 0) this.killEnemy(e, fx);
      }
    }
    this.player.potions.splice(index, 1);
    this.checkCombatEnd(fx);
    return fx;
  }

  // Enemy phase: returns fx list; UI animates them in order.
  endTurn() {
    const c = this.combat;
    if (!c || c.over) return [];
    const fx = [{ kind: 'enemyTurn' }];
    c.discardPile.push(...c.hand);
    c.hand = [];
    // player debuffs tick down at end of player turn
    if (c.weak > 0) c.weak--;
    if (c.vuln > 0) c.vuln--;

    for (const enemy of [...c.enemies]) {
      if (c.over) break;
      if (!c.enemies.includes(enemy)) continue;
      enemy.block = 0;
      if (enemy.poison > 0) {
        const tick = enemy.poison + (this.hasRelic('venomfang') ? 2 : 0);
        enemy.hp -= tick;
        enemy.flash = Date.now();
        fx.push({ kind: 'poisonTick', target: enemy.uid, amount: tick });
        enemy.poison--;
        if (enemy.hp <= 0) { this.killEnemy(enemy, fx); continue; }
      }
      this.enemyAct(enemy, fx);
      if (enemy.weak > 0) enemy.weak--;
      if (enemy.vuln > 0) enemy.vuln--;
      if (c.enemies.includes(enemy)) this.rollIntent(enemy);
    }
    this.checkCombatEnd(fx);
    if (!c.over && c.enemies.length > 0) {
      fx.push(...this.beginPlayerTurn());
      fx.push({ kind: 'playerTurn' });
    }
    return fx;
  }

  enemyAct(enemy, fx) {
    const c = this.combat;
    const m = enemy.intent;
    fx.push({ kind: 'enemyAct', target: enemy.uid, name: enemy.name, move: m.kind });
    const scale = 1 + this.floor * 0.02;
    if (m.kind === 'attack') {
      const hits = m.hits || 1;
      for (let h = 0; h < hits; h++) {
        const dmg = this.enemyHitDamage(enemy, m);
        const hpDmg = this.damagePlayer(dmg, fx);
        if (m.steal && hpDmg > 0) {
          const stolen = Math.min(m.steal, this.player.gold);
          this.player.gold -= stolen;
          if (stolen > 0) fx.push({ kind: 'steal', amount: stolen });
        }
        if (c.thorns > 0 && c.enemies.includes(enemy)) {
          enemy.hp -= c.thorns;
          enemy.flash = Date.now();
          fx.push({ kind: 'hit', target: enemy.uid, amount: c.thorns, blocked: 0, thorns: true });
          if (enemy.hp <= 0) { this.killEnemy(enemy, fx); break; }
        }
        if (c.over) break;
      }
    } else if (m.kind === 'defend') {
      enemy.block += Math.round((m.block || 0) * scale);
      if (m.str) enemy.strength += m.str;
      fx.push({ kind: 'eblock', target: enemy.uid, amount: enemy.block });
    } else if (m.kind === 'buff') {
      if (m.str) enemy.strength += m.str;
      if (m.thorns) enemy.thorns += m.thorns;
      if (m.block) enemy.block += Math.round(m.block * scale);
      if (m.heal) enemy.hp = Math.min(enemy.maxHp, enemy.hp + m.heal);
      fx.push({ kind: 'ebuff', target: enemy.uid });
    } else if (m.kind === 'debuff') {
      if (m.weak) c.weak += m.weak;
      if (m.vuln) c.vuln += m.vuln;
      fx.push({ kind: 'pdebuff', weak: m.weak || 0, vuln: m.vuln || 0 });
    }
  }

  checkCombatEnd(fx) {
    const c = this.combat;
    if (!c) return;
    if (this.player.hp <= 0) {
      if (this.screen !== 'defeat') {
        c.over = true;
        this.screen = 'defeat';
        fx.push({ kind: 'defeat' });
      }
      return;
    }
    if (c.over) return;
    if (c.enemies.length === 0) {
      c.over = true;
      if (this.bossDefeated) {
        this.screen = 'victory';
        fx.push({ kind: 'victory' });
        return;
      }
      // rewards
      let gold = c.elite ? this.randInt(35, 55) : this.randInt(12, 28);
      if (this.hasRelic('greedcoin')) gold = Math.round(gold * 1.25);
      this.player.gold += gold;
      this.stats.goldEarned += gold;
      const cards = [];
      const seen = new Set();
      while (cards.length < 3) {
        const id = this.randomCardId(c.elite ? 0.12 : 0);
        if (seen.has(id)) continue;
        seen.add(id);
        cards.push({ uid: nextUid(), id, up: this.chance(0.12) });
      }
      let potion = null;
      if (this.chance(0.35) && this.player.potions.length < 3) {
        potion = this.pick(Object.keys(POTION_DEFS));
        this.player.potions.push(potion);
      }
      let relic = null;
      if (c.elite) {
        relic = this.randomRelic();
        if (relic) this.gainRelic(relic);
      }
      this.heal(4); // catching your breath between fights
      if (this.hasRelic('emberheart')) this.heal(6);
      this.reward = { gold, cards, potion, relic, treasure: false };
      this.screen = 'reward';
      fx.push({ kind: 'combatWon', gold });
    }
  }

  takeRewardCard(uid) {
    if (!this.reward || !this.reward.cards) return;
    const card = this.reward.cards.find((c) => c.uid === uid);
    if (card) this.addCard(card.id, card.up);
    this.reward = null;
    this.screen = 'map';
  }
  skipReward() {
    this.reward = null;
    this.screen = 'map';
  }

  // ---------- rest / shop / event ----------
  restHeal() {
    const amount = Math.floor(this.player.maxHp * 0.35);
    this.heal(amount);
    this.screen = 'map';
    return amount;
  }
  restUpgrade(uid) {
    const card = this.player.deck.find((c) => c.uid === uid);
    if (card && !card.up) card.up = true;
    this.screen = 'map';
  }

  openShop() {
    const cards = [];
    const seen = new Set();
    while (cards.length < 5) {
      const id = this.randomCardId(0.08);
      if (seen.has(id)) continue;
      seen.add(id);
      const rarity = CARD_DEFS[id].rarity;
      const price = rarity === 'rare' ? this.randInt(140, 180)
        : rarity === 'uncommon' ? this.randInt(65, 90) : this.randInt(40, 60);
      cards.push({ uid: nextUid(), id, up: false, price, sold: false });
    }
    const relicId = this.randomRelic();
    this.shop = {
      cards,
      relic: relicId ? { id: relicId, price: this.randInt(150, 200), sold: false } : null,
      potion: { id: this.pick(Object.keys(POTION_DEFS)), price: 50, sold: false },
      removePrice: 75,
      removed: false,
    };
    this.screen = 'shop';
  }
  buyShopCard(uid) {
    const item = this.shop.cards.find((c) => c.uid === uid);
    if (!item || item.sold || this.player.gold < item.price) return false;
    this.player.gold -= item.price;
    item.sold = true;
    this.addCard(item.id, item.up);
    return true;
  }
  buyShopRelic() {
    const r = this.shop.relic;
    if (!r || r.sold || this.player.gold < r.price) return false;
    this.player.gold -= r.price;
    r.sold = true;
    this.gainRelic(r.id);
    return true;
  }
  buyShopPotion() {
    const p = this.shop.potion;
    if (!p || p.sold || this.player.gold < p.price || this.player.potions.length >= 3) return false;
    this.player.gold -= p.price;
    p.sold = true;
    this.player.potions.push(p.id);
    return true;
  }
  removeCard(uid) {
    const idx = this.player.deck.findIndex((c) => c.uid === uid);
    if (idx === -1) return false;
    this.player.deck.splice(idx, 1);
    return true;
  }

  resolveEvent(choiceIndex) {
    const ev = this.event;
    if (!ev || ev.resolved) return '';
    const act = ev.def.choices[choiceIndex].act;
    let result = 'Nothing happens.';
    const p = this.player;
    switch (act) {
      case 'bloodRelic': {
        p.hp = Math.max(1, p.hp - 8);
        const r = this.randomRelic();
        if (r) { this.gainRelic(r); result = `The altar drinks. You gain ${RELIC_DEFS[r].name}.`; }
        else result = 'The altar drinks, but gives nothing back.';
        break;
      }
      case 'gold60': p.gold += 60; result = 'You pry out gems worth 60 gold.'; break;
      case 'heal25': result = `The water restores ${this.heal(25)} HP.`; break;
      case 'removeRandom': {
        const removable = p.deck.filter((c) => CARD_DEFS[c.id].rarity !== 'starter' || p.deck.length > 6);
        if (removable.length) {
          const card = this.pick(removable);
          this.removeCard(card.uid);
          result = `${this.cardName(card)} dissolves in the fountain.`;
        }
        break;
      }
      case 'gamble': {
        if (p.gold < 50) { result = 'You cannot cover the bet.'; break; }
        p.gold -= 50;
        if (this.chance(0.5)) { p.gold += 120; result = 'You win! +120 gold.'; }
        else result = 'The gambler smiles. −50 gold.';
        break;
      }
      case 'upgradeRandom': {
        const upgradable = p.deck.filter((c) => !c.up && CARD_DEFS[c.id].up);
        if (upgradable.length) {
          const card = this.pick(upgradable);
          card.up = true;
          result = `${this.cardName(card)} is improved by the burning page.`;
        } else result = 'Nothing in your deck can be improved further.';
        break;
      }
      case 'rareCurse': {
        const rares = Object.keys(CARD_DEFS).filter((id) => CARD_DEFS[id].rarity === 'rare');
        const id = this.pick(rares);
        this.addCard(id);
        this.addCard('curse');
        result = `You take ${CARD_DEFS[id].name} — and a curse clings to it.`;
        break;
      }
      case 'maxhp8': p.maxHp += 8; this.heal(8); result = 'The finished blade steadies you. +8 max HP.'; break;
      case 'goldPotion': {
        p.gold += 45;
        if (p.potions.length < 3) p.potions.push(this.pick(Object.keys(POTION_DEFS)));
        result = 'Melted down: +45 gold and a potion.';
        break;
      }
      default: result = 'You move on.';
    }
    ev.resolved = result;
    return result;
  }

  score() {
    const p = this.player;
    return Math.max(0,
      this.floor * 100 +
      this.stats.kills * 25 +
      this.stats.elites * 150 +
      (this.bossDefeated ? 1000 : 0) +
      p.hp * 5 +
      p.gold +
      p.relics.length * 75 +
      p.deck.length * 10);
  }
}
