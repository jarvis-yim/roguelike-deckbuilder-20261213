// Ember Spire — UI layer. Renders engine state, handles input, animates fx.
import { Game } from './engine.js';
import { CARD_DEFS, RELIC_DEFS, POTION_DEFS } from './data.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
let seed = seedParam !== null ? (parseInt(seedParam, 10) >>> 0) : (Math.floor(Math.random() * 1e9) >>> 0);
let game = new Game(seed);
let selected = -1;          // hand index selected for targeting
let potionTargeting = -1;   // potion index awaiting a target
let animating = false;
let overlayMode = null;     // 'deck' | 'draw' | 'discard' | 'exhaust' | 'pause' | 'help' | 'remove' | 'upgrade'
let logLines = [];
let toastTimer = null;

const CARD_ART = {
  attack: '⚔', skill: '🛡', power: '✦', curse: '☠',
};
const NODE_ICON = {
  combat: '⚔', elite: '♞', boss: '♛', rest: '♨', shop: '⚖', event: '?', treasure: '✧',
};
const NODE_NAME = {
  combat: 'Combat', elite: 'Elite', boss: 'Boss', rest: 'Rest site',
  shop: 'Shop', event: 'Unknown', treasure: 'Treasure',
};

// ---------- decorative embers ----------
(function embers() {
  const wrap = $('#embers');
  for (let i = 0; i < 26; i++) {
    const e = document.createElement('div');
    e.className = 'ember';
    const size = 3 + Math.random() * 6;
    e.style.width = e.style.height = `${size}px`;
    e.style.left = `${Math.random() * 100}%`;
    e.style.animationDuration = `${7 + Math.random() * 9}s`;
    e.style.animationDelay = `${-Math.random() * 12}s`;
    wrap.appendChild(e);
  }
})();

// ---------- sprites (inline SVG, hue-tinted per enemy) ----------
function sprite(shape, hue, size = 150) {
  const c = `hsl(${hue} 55% 45%)`, dark = `hsl(${hue} 60% 26%)`, light = `hsl(${hue} 80% 68%)`;
  const eye = `<circle cx="42" cy="46" r="5" fill="#ffe9a0"/><circle cx="58" cy="46" r="5" fill="#ffe9a0"/>`;
  const bodies = {
    hood: `<path d="M50 6 L78 34 L84 96 L16 96 L22 34 Z" fill="${dark}"/><path d="M50 14 L70 38 L66 66 L34 66 L30 38 Z" fill="#120c1e"/>${eye}<path d="M28 96 L36 70 L64 70 L72 96 Z" fill="${c}"/>`,
    blob: `<path d="M14 92 Q8 44 50 34 Q92 44 86 92 Q50 102 14 92Z" fill="${c}"/><circle cx="36" cy="58" r="6" fill="#fff"/><circle cx="64" cy="58" r="6" fill="#fff"/><circle cx="36" cy="60" r="3" fill="#1a1026"/><circle cx="64" cy="60" r="3" fill="#1a1026"/><path d="M38 78 Q50 86 62 78" stroke="#1a1026" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="26" cy="44" r="5" fill="${light}"/><circle cx="74" cy="40" r="4" fill="${light}"/>`,
    jaw: `<ellipse cx="50" cy="58" rx="36" ry="34" fill="${c}"/><path d="M22 62 Q50 96 78 62 L72 84 Q50 98 28 84Z" fill="${dark}"/><path d="M30 64 L36 76 L42 64 L48 76 L54 64 L60 76 L66 64" fill="#f3ead8"/><circle cx="38" cy="44" r="5" fill="#ffe9a0"/><circle cx="62" cy="44" r="5" fill="#ffe9a0"/>`,
    spire: `<path d="M50 2 L66 40 L62 96 L38 96 L34 40Z" fill="${dark}"/><path d="M50 12 L60 42 L44 42Z" fill="${light}"/>${eye}<rect x="34" y="66" width="32" height="8" rx="3" fill="${c}"/>`,
    spike: `<circle cx="50" cy="62" r="27" fill="${c}"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
      const r1 = 24, r2 = 42, rad = (a * Math.PI) / 180;
      return `<line x1="${50 + r1 * Math.cos(rad)}" y1="${62 + r1 * Math.sin(rad)}" x2="${50 + r2 * Math.cos(rad)}" y2="${62 + r2 * Math.sin(rad)}" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>`;
    }).join('')}<circle cx="42" cy="58" r="4.5" fill="#ffe9a0"/><circle cx="58" cy="58" r="4.5" fill="#ffe9a0"/>`,
    brute: `<path d="M26 96 L24 46 Q24 24 50 24 Q76 24 76 46 L74 96Z" fill="${c}"/><circle cx="50" cy="34" r="15" fill="${dark}"/>${eye.replaceAll('46', '36')}<path d="M18 52 Q6 76 16 94 L30 90 Q26 66 30 52Z" fill="${dark}"/><path d="M82 52 Q94 76 84 94 L70 90 Q74 66 70 52Z" fill="${dark}"/><rect x="36" y="62" width="28" height="10" rx="4" fill="${light}"/>`,
    wraith: `<path d="M50 8 Q80 22 76 58 L82 96 L64 82 L50 96 L36 82 L18 96 L24 58 Q20 22 50 8Z" fill="${c}" opacity=".92"/><ellipse cx="41" cy="42" rx="5" ry="8" fill="#0d0a14"/><ellipse cx="59" cy="42" rx="5" ry="8" fill="#0d0a14"/><ellipse cx="50" cy="62" rx="6" ry="10" fill="#0d0a14"/>`,
    knight: `<path d="M34 96 L36 48 L64 48 L66 96Z" fill="${c}"/><path d="M36 48 Q34 18 50 14 Q66 18 64 48Z" fill="${dark}"/><rect x="40" y="34" width="20" height="5" rx="2" fill="#ffe9a0"/><path d="M50 14 Q62 2 76 8 Q62 16 54 24Z" fill="${light}"/><path d="M70 44 L88 30 L90 66 L72 74Z" fill="${dark}" stroke="${light}" stroke-width="2"/><rect x="42" y="58" width="16" height="20" rx="3" fill="${light}"/>`,
    golem: `<rect x="24" y="34" width="52" height="56" rx="9" fill="${c}"/><rect x="36" y="12" width="28" height="26" rx="6" fill="${dark}"/>${eye.replaceAll('46', '26')}<rect x="8" y="42" width="18" height="44" rx="8" fill="${dark}"/><rect x="74" y="42" width="18" height="44" rx="8" fill="${dark}"/><circle cx="50" cy="62" r="10" fill="${light}"/>`,
    hydra: `<path d="M28 96 Q22 50 14 34 M50 96 Q50 44 50 26 M72 96 Q78 50 86 34" stroke="${c}" stroke-width="13" fill="none" stroke-linecap="round"/><circle cx="14" cy="30" r="13" fill="${dark}"/><circle cx="50" cy="22" r="14" fill="${dark}"/><circle cx="86" cy="30" r="13" fill="${dark}"/><circle cx="10" cy="27" r="3" fill="#ffe9a0"/><circle cx="46" cy="19" r="3" fill="#ffe9a0"/><circle cx="82" cy="27" r="3" fill="#ffe9a0"/><path d="M22 96 Q50 78 78 96Z" fill="${dark}"/>`,
    lord: `<path d="M28 98 L32 44 L68 44 L72 98Z" fill="${dark}"/><path d="M32 44 L14 16 L36 30 L50 8 L64 30 L86 16 L68 44Z" fill="${c}"/><circle cx="50" cy="56" r="13" fill="#120c1e"/><circle cx="45" cy="54" r="3.5" fill="#ff5a5a"/><circle cx="55" cy="54" r="3.5" fill="#ff5a5a"/><path d="M18 98 L26 58 L38 66 L34 98Z" fill="${c}"/><path d="M82 98 L74 58 L62 66 L66 98Z" fill="${c}"/><circle cx="50" cy="80" r="7" fill="#ffd60a"/>`,
    hero: `<path d="M34 98 L38 50 L62 50 L66 98Z" fill="#2c4470"/><path d="M38 52 Q36 22 50 16 Q64 22 62 52 Q50 60 38 52Z" fill="#f2c79b"/><path d="M36 34 Q38 12 52 12 Q66 14 64 36 Q56 24 44 26 Q38 28 36 34Z" fill="#57260f"/><circle cx="45" cy="40" r="2.6" fill="#1a1026"/><circle cx="55" cy="40" r="2.6" fill="#1a1026"/><path d="M64 58 L88 22 L94 26 L72 66Z" fill="#cfd8e6"/><path d="M62 62 L72 54 L76 60 L66 68Z" fill="#8a5a2b"/><path d="M20 52 L36 46 L38 78 L22 86Z" fill="#a03a3a" stroke="#ffd60a" stroke-width="2.5"/><circle cx="29" cy="64" r="5" fill="#ffd60a"/>`,
  };
  return `<svg class="sprite" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">${bodies[shape] || bodies.hood}</svg>`;
}

// ---------- helpers ----------
function esc(s) { return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.opacity = '0'; }, 2100);
}
function banner(text) {
  const b = $('#turn-banner');
  b.textContent = text;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
}
function log(msg) {
  logLines.push(msg);
  if (logLines.length > 6) logLines.shift();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cardHtml(inst, opts = {}) {
  const def = game.cardDef(inst);
  const base = CARD_DEFS[inst.id];
  const playable = opts.inHand ? game.canPlay(inst) : true;
  const rot = opts.rot || 0;
  const lift = opts.lift || 0;
  return `<div class="card type-${def.type} ${playable ? '' : 'unplayable'} ${opts.selected ? 'selected' : ''}"
      style="transform: rotate(${rot}deg) translateY(${lift}px)"
      ${opts.attrs || ''} title="${esc(game.cardName(inst))} — ${esc(game.cardText(inst))}">
    <div class="cost">${def.cost >= 99 ? '✕' : def.cost}</div>
    <div class="cname">${esc(game.cardName(inst))}</div>
    <div class="cart">${CARD_ART[def.type] || '✦'}</div>
    <div class="ctype rarity-${base.rarity}">${base.rarity} ${def.type}</div>
    <div class="ctext">${esc(game.cardText(inst))}</div>
    ${opts.keyHint ? `<div class="key-hint">${opts.keyHint}</div>` : ''}
  </div>`;
}

function statusChips(f, isPlayer) {
  const chips = [];
  if (f.strength) chips.push(`<span class="status-chip st-str" title="Strength: attacks deal more damage">💪 ${f.strength}</span>`);
  if (isPlayer && f.dexterity) chips.push(`<span class="status-chip st-dex" title="Dexterity: Block cards give more">🌀 ${f.dexterity}</span>`);
  if (f.vuln) chips.push(`<span class="status-chip st-vuln" title="Vulnerable: takes 50% more attack damage">💥 ${f.vuln}</span>`);
  if (f.weak) chips.push(`<span class="status-chip st-weak" title="Weak: attacks deal 25% less">🥀 ${f.weak}</span>`);
  if (f.poison) chips.push(`<span class="status-chip st-poison" title="Poison: loses HP each turn">☣ ${f.poison}</span>`);
  if (isPlayer && f.regen) chips.push(`<span class="status-chip st-regen" title="Regen: heals each turn">✚ ${f.regen}</span>`);
  if (f.thorns) chips.push(`<span class="status-chip st-thorns" title="Thorns: attackers take damage">🌵 ${f.thorns}</span>`);
  return chips.join('');
}

// ---------- HUD ----------
function renderHud() {
  const p = game.player;
  const hpPct = Math.max(0, Math.round((p.hp / p.maxHp) * 100));
  $('#hud').innerHTML = `
    <div class="brand">♜ EMBER SPIRE</div>
    <div class="hud-stat" id="hud-hp">♥ ${p.hp}/${p.maxHp}<span id="hpbar"><span id="hpfill" style="display:block;width:${hpPct}%"></span></span></div>
    <div class="hud-stat" id="hud-gold">◎ ${p.gold} <small>GOLD</small></div>
    <div class="hud-stat" id="hud-floor">▲ ${game.floor > 0 ? `Floor ${game.floor}/16` : 'The Spire'} </div>
    <div class="hud-stat" id="hud-score">★ ${game.score()} <small>SCORE</small></div>
    <div id="relic-bar">${p.relics.map((id) =>
      `<span class="relic-chip" title="${esc(RELIC_DEFS[id].name)} — ${esc(RELIC_DEFS[id].text)}">${RELIC_DEFS[id].icon}</span>`).join('')}</div>
    <div class="spacer"></div>
    <button class="hud-btn" data-action="deck" title="View deck (D)">🂡 Deck ${p.deck.length}</button>
    <button class="hud-btn" data-action="mute" title="Mute (M)">${isMuted() ? '🔇' : '🔊'}</button>
    <button class="hud-btn" data-action="pause" title="Pause (Esc)">⏸</button>`;
}

// ---------- screens ----------
function renderTitle() {
  $('#screen').innerHTML = `<div class="screen">
    <div style="font-size:64px">♜</div>
    <h1 class="title">EMBER<br>SPIRE</h1>
    <div class="subtitle">A ROGUELIKE DECKBUILDER · 16 FLOORS · ONE BOSS</div>
    <button class="big-btn" data-action="start">⚔ &nbsp;BEGIN THE CLIMB</button>
    <div class="howto">
      Build a deck as you climb. Each turn you have <b>3 Energy</b> and draw <b>5 cards</b>.
      Enemies telegraph their <b>intent</b> — block the big hits, exploit <b>Vulnerable</b>, stack <b>Poison</b>.
      Choose your path: fights, elites, rests, shops, events, treasure. HP carries between battles.
      Kill the <b>Spire Lord</b> on floor 16. Death is permanent; the seed is not.
    </div>
    <div class="seed-line">Seed <input id="seed-input" value="${seed}" inputmode="numeric">
      <button class="ghost-btn" data-action="reseed" style="padding:5px 14px;font-size:14px">Use seed</button>
      <span>Keys: 1–9 play card · E end turn · D deck · M mute · Esc pause</span></div>
  </div>`;
}

function renderMap() {
  const rows = game.map.rows;
  const rowH = 92, width = 780, height = rows.length * rowH + 40;
  const pos = (n) => ({ x: ((n.col + 0.5) / n.cols) * width, y: height - 50 - n.row * rowH });
  const reachable = new Set(game.reachableNodes());
  let lines = '';
  for (const row of rows) for (const n of row) for (const nextId of n.next) {
    const a = pos(n), b = pos(game.map.byId[nextId]);
    const active = game.currentNode === n.id && reachable.has(nextId);
    const walked = game.visited.has(n.id) && game.visited.has(nextId);
    lines += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"
      stroke="${active ? '#ff8c42' : walked ? '#8a6fc0' : '#43355f'}" stroke-width="${active ? 4 : 2.5}"
      stroke-dasharray="${active ? '0' : '7 7'}" opacity="${active || walked ? 1 : 0.75}"/>`;
  }
  const nodes = rows.flat().map((n) => {
    const p = pos(n);
    const cls = ['map-node', n.type === 'boss' ? 'boss' : '',
      game.visited.has(n.id) ? 'visited' : '',
      game.currentNode === n.id ? 'current' : '',
      reachable.has(n.id) ? 'reachable' : ''].join(' ');
    return `<div class="${cls}" style="left:${p.x}px;top:${p.y}px" title="${NODE_NAME[n.type]} — floor ${n.row + 1}"
      ${reachable.has(n.id) ? `data-action="node" data-id="${n.id}" role="button" tabindex="0"` : ''}>${NODE_ICON[n.type]}</div>`;
  }).join('');
  $('#screen').innerHTML = `<div class="screen" style="justify-content:flex-start;padding-top:4px">
    <div id="map-wrap">
      <div id="map-head"><h2>CHOOSE YOUR PATH</h2>
      <p>${game.currentNode ? `Floor ${game.floor} cleared — pick the next step up.` : 'Every route ends at the Spire Lord. Elites guard relics; rests mend wounds.'}</p></div>
      <div id="map-scroll"><div id="map-canvas" style="width:${width}px;height:${height}px">
        <svg width="${width}" height="${height}">${lines}</svg>${nodes}</div></div>
      <div class="map-legend">${Object.keys(NODE_ICON).map((t) => `<span>${NODE_ICON[t]} ${NODE_NAME[t]}</span>`).join('')}</div>
    </div></div>`;
  const scroll = $('#map-scroll');
  const focusRow = game.currentNode ? game.map.byId[game.currentNode].row : 0;
  scroll.scrollTop = Math.max(0, height - 50 - (focusRow + 3) * rowH);
}

function fighterHtml(enemy) {
  const pct = Math.max(0, Math.round((enemy.hp / enemy.maxHp) * 100));
  const intent = enemy.intent;
  const calm = intent && intent.kind !== 'attack';
  const size = enemy.boss ? 215 : enemy.elite ? 185 : 152;
  return `<div class="fighter ${selected >= 0 || potionTargeting >= 0 ? 'targetable' : ''}"
      data-fighter="${enemy.uid}" data-action="target" data-id="${enemy.uid}" title="${esc(enemy.name)}">
    <div class="intent ${calm ? 'calm' : ''}" title="Intent: what this enemy will do next turn">${esc(game.intentText(enemy))}</div>
    ${sprite(enemy.shape, enemy.hue, size)}
    <div class="fname">${esc(enemy.name)}</div>
    <div class="hp-line">
      ${enemy.block > 0 ? `<span class="block-badge" title="Block">🛡${enemy.block}</span>` : ''}
      <span class="hpbar"><span class="hpfill" style="display:block;width:${pct}%"></span></span>
      <span class="hpnum">${Math.max(0, enemy.hp)}/${enemy.maxHp}</span>
    </div>
    <div class="status-row">${statusChips(enemy, false)}</div>
  </div>`;
}

function renderCombat() {
  const c = game.combat;
  const p = game.player;
  const hand = c.hand.map((inst, i) => {
    const mid = (c.hand.length - 1) / 2;
    const rot = (i - mid) * 3.2;
    const lift = Math.abs(i - mid) * 7;
    return cardHtml(inst, {
      inHand: true, rot, lift, selected: i === selected, keyHint: i < 9 ? i + 1 : '',
      attrs: `data-action="card" data-index="${i}" role="button" tabindex="0"`,
    });
  }).join('');
  const potions = [0, 1, 2].map((i) => {
    const id = p.potions[i];
    if (!id) return `<div class="potion empty" title="Empty potion slot">·</div>`;
    return `<div class="potion" data-action="potion" data-index="${i}" role="button" tabindex="0"
      style="color:${POTION_DEFS[id].color};border-color:${POTION_DEFS[id].color}"
      title="${esc(POTION_DEFS[id].name)} — ${esc(POTION_DEFS[id].text)}">${POTION_DEFS[id].icon}</div>`;
  }).join('');
  const hpPct = Math.max(0, Math.round((p.hp / p.maxHp) * 100));
  $('#screen').innerHTML = `<div class="screen" id="combat">
    <div id="arena">
      <div id="combat-log">${logLines.map((l, i) =>
        `<div class="${i === logLines.length - 1 ? 'last' : ''}">${esc(l)}</div>`).join('')}</div>
      <div id="hero" class="fighter" data-fighter="player">
        ${sprite('hero', 30, 168)}
        <div class="fname">You, the Ember Knight</div>
        <div class="hp-line">
          ${c.block > 0 ? `<span class="block-badge" title="Block">🛡${c.block}</span>` : ''}
          <span class="hpbar"><span class="hpfill" style="display:block;width:${hpPct}%"></span></span>
          <span class="hpnum">${p.hp}/${p.maxHp}</span>
        </div>
        <div class="status-row">${statusChips(c, true)}</div>
      </div>
      <div id="enemies">${c.enemies.map(fighterHtml).join('')}</div>
    </div>
    <div id="hand-zone">
      <div id="energy-orb" title="Energy: spend it to play cards"><div><div class="num">${c.energy}/${c.maxEnergy}</div><div class="lbl">ENERGY</div></div></div>
      <div id="hand">${hand || '<div style="color:var(--dim);font-size:19px;padding-bottom:70px">No cards in hand — end your turn.</div>'}</div>
      <div id="pile-zone">
        <div id="potions">${potions}</div>
        <button class="pile-btn" data-action="pile" data-id="draw">🂠 Draw pile · ${c.drawPile.length}</button>
        <button class="pile-btn" data-action="pile" data-id="discard">♻ Discard · ${c.discardPile.length}</button>
        <button id="end-turn" data-action="end-turn" ${animating ? 'disabled' : ''}>END TURN ⏭</button>
      </div>
    </div>
  </div>`;
}

function renderReward() {
  const r = game.reward;
  const relicLine = r.relic
    ? `<div class="loot">${RELIC_DEFS[r.relic].icon} Relic: ${esc(RELIC_DEFS[r.relic].name)} — ${esc(RELIC_DEFS[r.relic].text)}</div>` : '';
  const potionLine = r.potion
    ? `<div class="loot" style="color:${POTION_DEFS[r.potion].color}">${POTION_DEFS[r.potion].icon} Potion: ${esc(POTION_DEFS[r.potion].name)}</div>` : '';
  const cards = r.cards ? `<p>Choose a card to add to your deck:</p>
    <div class="choice-row">${r.cards.map((inst) =>
      cardHtml(inst, { attrs: `data-action="reward-card" data-id="${inst.uid}" role="button" tabindex="0"` })).join('')}</div>
    <button class="ghost-btn" data-action="skip-reward">Skip — keep the deck lean</button>`
    : `<button class="big-btn" data-action="skip-reward" style="font-size:20px;padding:11px 34px">CONTINUE ▲</button>`;
  $('#screen').innerHTML = `<div class="screen"><div class="panel">
    <h2>${r.treasure ? '✧ TREASURE' : '⚔ VICTORY'}</h2>
    <div class="loot">◎ +${r.gold} gold</div>${relicLine}${potionLine}${cards}
  </div></div>`;
}

function renderRest() {
  const healAmt = Math.floor(game.player.maxHp * 0.35);
  $('#screen').innerHTML = `<div class="screen"><div class="panel">
    <h2>♨ REST SITE</h2>
    <p>A sheltered ledge. The embers below look almost peaceful.</p>
    <div class="btn-col">
      <button class="choice-btn" data-action="rest-heal">🛌 Rest — heal ${healAmt} HP (35% of max)</button>
      <button class="choice-btn" data-action="rest-upgrade">🔨 Smith — upgrade a card in your deck</button>
    </div>
  </div></div>`;
}

function renderShop() {
  const s = game.shop;
  const p = game.player;
  const items = s.cards.map((item) => `<div class="shop-item ${item.sold ? 'sold' : p.gold < item.price ? 'cant' : ''}">
      ${cardHtml(item, { attrs: item.sold ? '' : `data-action="buy-card" data-id="${item.uid}" role="button" tabindex="0"` })}
      <div class="price">${item.sold ? 'SOLD' : `◎ ${item.price}`}</div></div>`).join('');
  const relic = s.relic ? `<button class="choice-btn" data-action="buy-relic" ${s.relic.sold || p.gold < s.relic.price ? 'disabled' : ''}>
      ${RELIC_DEFS[s.relic.id].icon} ${esc(RELIC_DEFS[s.relic.id].name)} — ${esc(RELIC_DEFS[s.relic.id].text)}
      <b style="color:var(--gold)">${s.relic.sold ? 'SOLD' : `◎ ${s.relic.price}`}</b></button>` : '';
  const potion = `<button class="choice-btn" data-action="buy-potion" ${s.potion.sold || p.gold < s.potion.price || p.potions.length >= 3 ? 'disabled' : ''}>
      ${POTION_DEFS[s.potion.id].icon} ${esc(POTION_DEFS[s.potion.id].name)} — ${esc(POTION_DEFS[s.potion.id].text)}
      <b style="color:var(--gold)">${s.potion.sold ? 'SOLD' : `◎ ${s.potion.price}`}</b></button>`;
  const remove = `<button class="choice-btn" data-action="shop-remove" ${s.removed || p.gold < s.removePrice ? 'disabled' : ''}>
      ✂ Card removal service — remove a card from your deck
      <b style="color:var(--gold)">${s.removed ? 'USED' : `◎ ${s.removePrice}`}</b></button>`;
  $('#screen').innerHTML = `<div class="screen"><div class="panel" style="max-width:min(1040px,97vw)">
    <h2>⚖ THE MERCHANT</h2>
    <p>“Climbing far, are we? Spend it before the spire takes it.” &nbsp;·&nbsp; You have <b style="color:var(--gold)">◎ ${p.gold}</b></p>
    <div class="shop-grid">${items}</div>
    <div class="btn-col" style="margin-top:6px">${relic}${potion}${remove}
      <button class="big-btn" data-action="leave-shop" style="font-size:19px;padding:10px 32px">LEAVE ▲</button>
    </div>
  </div></div>`;
}

function renderEvent() {
  const ev = game.event;
  const body = ev.resolved
    ? `<p style="font-size:20px;color:var(--ink)">${esc(ev.resolved)}</p>
       <div class="btn-col"><button class="big-btn" data-action="leave-event" style="font-size:19px;padding:10px 32px">CONTINUE ▲</button></div>`
    : `<p>${esc(ev.def.body)}</p>
       <div class="btn-col">${ev.def.choices.map((ch, i) =>
         `<button class="choice-btn" data-action="event-choice" data-index="${i}">${esc(ch.label)}</button>`).join('')}</div>`;
  $('#screen').innerHTML = `<div class="screen"><div class="panel">
    <h2>? ${esc(ev.def.title).toUpperCase()}</h2>${body}
  </div></div>`;
}

function renderEnd(victory) {
  const p = game.player;
  const cells = [
    [game.floor, 'Floor reached'], [game.stats.kills, 'Enemies slain'], [game.stats.elites, 'Elites slain'],
    [game.stats.cardsPlayed, 'Cards played'], [p.deck.length, 'Deck size'], [p.relics.length, 'Relics'],
  ].map(([v, k]) => `<div class="cell"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
  $('#screen').innerHTML = `<div class="screen"><div class="panel">
    <div style="font-size:60px">${victory ? '♛' : '☠'}</div>
    <h2 style="${victory ? '' : 'color:#ff8a8e'}">${victory ? 'THE SPIRE FALLS' : 'YOU DIED'}</h2>
    <p>${victory
      ? 'The Spire Lord crumbles into cold ash. Dawn breaks over a quieter mountain.'
      : `The spire keeps another climber. You fell on floor ${game.floor}.`}</p>
    <div class="end-stats">${cells}</div>
    <div class="final-score">FINAL SCORE <span>${game.score()}</span></div>
    <p style="margin-top:6px">Seed ${seed} — share it, retry it, beat it.</p>
    <div class="btn-col" style="flex-direction:row;justify-content:center">
      <button class="big-btn" data-action="restart-same" style="font-size:19px;padding:11px 30px">↻ RETRY SEED</button>
      <button class="ghost-btn" data-action="restart-new">New random run</button>
    </div>
  </div></div>`;
}

function render() {
  renderHud();
  selected = Math.min(selected, (game.combat?.hand.length ?? 1) - 1);
  switch (game.screen) {
    case 'title': renderTitle(); break;
    case 'map': renderMap(); break;
    case 'combat': renderCombat(); break;
    case 'reward': renderReward(); break;
    case 'rest': renderRest(); break;
    case 'shop': renderShop(); break;
    case 'event': renderEvent(); break;
    case 'victory': renderEnd(true); break;
    case 'defeat': renderEnd(false); break;
    default: renderMap();
  }
  renderOverlay();
}

// ---------- overlay (deck / piles / pause / remove / upgrade) ----------
function renderOverlay() {
  const ov = $('#overlay');
  if (!overlayMode) { ov.classList.add('hidden'); ov.innerHTML = ''; return; }
  ov.classList.remove('hidden');
  let title = '', body = '';
  const cardGrid = (cards, action) => `<div class="deck-grid">${cards.map((inst) =>
    cardHtml(inst, { attrs: action ? `data-action="${action}" data-id="${inst.uid}" role="button" tabindex="0"` : '' })).join('')
    || '<p>No cards here.</p>'}</div>`;
  if (overlayMode === 'deck') {
    title = `🂡 YOUR DECK (${game.player.deck.length})`;
    body = cardGrid([...game.player.deck].sort((a, b) => game.cardName(a).localeCompare(game.cardName(b))));
  } else if (overlayMode === 'draw') {
    title = `🂠 DRAW PILE (${game.combat.drawPile.length}) — shuffled order hidden`;
    body = cardGrid([...game.combat.drawPile].sort((a, b) => game.cardName(a).localeCompare(game.cardName(b))));
  } else if (overlayMode === 'discard') {
    title = `♻ DISCARD PILE (${game.combat.discardPile.length})`;
    body = cardGrid(game.combat.discardPile);
  } else if (overlayMode === 'remove') {
    title = '✂ REMOVE A CARD';
    body = `<p>Choose a card to remove from your deck forever.</p>` + cardGrid(game.player.deck, 'remove-card');
  } else if (overlayMode === 'upgrade') {
    title = '🔨 UPGRADE A CARD';
    const upgradable = game.player.deck.filter((c) => !c.up && CARD_DEFS[c.id].up);
    body = upgradable.length ? cardGrid(upgradable, 'upgrade-card') : '<p>Every card is already upgraded.</p>';
  } else if (overlayMode === 'pause') {
    title = '⏸ PAUSED';
    body = `<div class="btn-col">
      <button class="choice-btn" data-action="close-overlay">▶ Resume</button>
      <button class="choice-btn" data-action="mute">${isMuted() ? '🔇 Unmute' : '🔊 Mute'} (M)</button>
      <button class="choice-btn" data-action="restart-same">↻ Restart this seed (${seed})</button>
      <button class="choice-btn" data-action="restart-new">🎲 New random run</button>
    </div>
    <p style="margin-top:14px">Keys: 1–9 select/play card · ←/→ choose target · E or Space end turn · D deck · M mute · Esc pause</p>`;
  }
  ov.innerHTML = `<div class="panel" style="width:min(980px,96vw)">
    <h2 style="font-size:30px">${title}</h2>${body}
    ${overlayMode !== 'pause' ? '<button class="ghost-btn" data-action="close-overlay">Close (Esc)</button>' : ''}
  </div>`;
}

// ---------- fx animation ----------
function floater(target, text, color) {
  const arena = $('#arena');
  if (!arena) return;
  const el = document.querySelector(`[data-fighter="${target}"]`);
  const rect = el ? el.getBoundingClientRect() : arena.getBoundingClientRect();
  const aRect = arena.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'floater';
  f.textContent = text;
  f.style.color = color;
  f.style.left = `${rect.left - aRect.left + rect.width / 2 + (Math.random() * 44 - 22)}px`;
  f.style.top = `${rect.top - aRect.top + 26}px`;
  arena.appendChild(f);
  setTimeout(() => f.remove(), 1100);
  if (el && (color === '#ff6b6b' || color === '#b6f09c')) {
    el.classList.add('hit-flash');
    setTimeout(() => el.classList.remove('hit-flash'), 340);
  }
}

async function animateFx(fx) {
  for (const e of fx) {
    switch (e.kind) {
      case 'play': sfx.play(); log(`You play ${e.card}.`); await sleep(210); break;
      case 'hit': sfx.hit(); floater(e.target, `−${e.amount}`, '#ff6b6b'); await sleep(300); break;
      case 'blocked': sfx.block(); floater(e.target, 'Blocked', '#9db8dd'); await sleep(240); break;
      case 'phit': sfx.hurt(); floater('player', `−${e.amount}`, '#ff6b6b'); await sleep(320); break;
      case 'pblocked': sfx.block(); floater('player', 'Blocked', '#9db8dd'); await sleep(240); break;
      case 'block': sfx.block(); floater('player', `🛡 +${e.amount}`, '#9db8dd'); await sleep(240); break;
      case 'eblock': floater(e.target, '🛡 Block', '#9db8dd'); await sleep(220); break;
      case 'heal': sfx.heal(); floater('player', `+${e.amount} HP`, '#7bc950'); await sleep(280); break;
      case 'poisonApply': sfx.poison(); floater(e.target, `☣ +${e.amount}`, '#b6f09c'); await sleep(240); break;
      case 'poisonTick': sfx.poison(); floater(e.target, `☣ −${e.amount}`, '#b6f09c'); await sleep(320); break;
      case 'debuff': floater(e.target, e.label, '#d3b8ff'); await sleep(230); break;
      case 'power': sfx.power(); floater('player', e.label, '#ffd9a0'); await sleep(280); break;
      case 'energy': floater('player', `⚡ +${e.amount}`, '#ffd60a'); await sleep(200); break;
      case 'kill': sfx.death(); log(`${e.name} is slain!`); toast(`☠ ${e.name} slain`); await sleep(380); break;
      case 'enemyTurn': banner('ENEMY TURN'); sfx.turn(); await sleep(620); break;
      case 'playerTurn': banner(`YOUR TURN`); sfx.draw(); await sleep(560); break;
      case 'enemyAct': log(`${e.name} acts…`); await sleep(300); break;
      case 'ebuff': floater(e.target, '⬆ Buffed', '#ffd9a0'); await sleep(260); break;
      case 'pdebuff': floater('player', [e.weak ? `Weak ${e.weak}` : '', e.vuln ? `Vulnerable ${e.vuln}` : ''].filter(Boolean).join(' · '), '#d3b8ff'); await sleep(320); break;
      case 'steal': sfx.gold(); floater('player', `◎ −${e.amount} stolen`, '#ffd60a'); await sleep(300); break;
      case 'revive': sfx.heal(); banner('PHOENIX EGG!'); floater('player', 'Revived!', '#ffd60a'); await sleep(700); break;
      case 'potion': sfx.heal(); log(`You drink ${e.label}.`); await sleep(240); break;
      case 'draw': sfx.draw(); break;
      case 'shuffle': log('Discard pile shuffled into draw pile.'); break;
      case 'combatWon': sfx.gold(); banner('VICTORY'); await sleep(800); break;
      case 'victory': sfx.victory(); await sleep(700); break;
      case 'defeat': case 'playerDeath': sfx.defeat(); await sleep(700); break;
      default: break;
    }
    // keep the log fresh without a full re-render mid-animation
    const logEl = $('#combat-log');
    if (logEl) logEl.innerHTML = logLines.map((l, i) =>
      `<div class="${i === logLines.length - 1 ? 'last' : ''}">${esc(l)}</div>`).join('');
  }
}

async function runFx(fx) {
  if (!fx) return;
  animating = true;
  renderHud();
  await animateFx(fx);
  animating = false;
  selected = -1;
  potionTargeting = -1;
  render();
}

// ---------- actions ----------
function newRun(newSeed) {
  seed = newSeed >>> 0;
  game = new Game(seed);
  selected = -1; potionTargeting = -1; overlayMode = null; logLines = [];
  game.screen = 'map';
  render();
  banner('FLOOR 1');
}

async function tryPlayCard(index, targetUid) {
  if (animating || game.screen !== 'combat') return;
  const inst = game.combat.hand[index];
  if (!inst) return;
  if (!game.canPlay(inst)) {
    toast(CARD_DEFS[inst.id].unplayable ? 'That card is unplayable.' : 'Not enough Energy!');
    sfx.click();
    return;
  }
  if (game.needsTarget(inst) && game.combat.enemies.length > 1 && targetUid === undefined) {
    selected = selected === index ? -1 : index;
    potionTargeting = -1;
    sfx.click();
    render();
    if (selected >= 0) toast('Choose a target ⚔');
    return;
  }
  const target = targetUid ?? game.combat.enemies[0]?.uid;
  selected = -1;
  await runFx(game.playCard(index, target));
}

async function handleAction(action, el) {
  const id = el?.dataset?.id;
  const index = el?.dataset?.index !== undefined ? Number(el.dataset.index) : undefined;
  switch (action) {
    case 'start': sfx.click(); newRun(seed); break;
    case 'reseed': {
      const v = parseInt($('#seed-input').value, 10);
      if (Number.isFinite(v)) { seed = v >>> 0; game = new Game(seed); render(); toast(`Seed ${seed} loaded`); }
      break;
    }
    case 'restart-same': overlayMode = null; newRun(seed); break;
    case 'restart-new': overlayMode = null; newRun(Math.floor(Math.random() * 1e9)); break;
    case 'mute': setMuted(!isMuted()); render(); break;
    case 'pause': overlayMode = overlayMode === 'pause' ? null : 'pause'; renderOverlay(); break;
    case 'deck': overlayMode = overlayMode === 'deck' ? null : 'deck'; renderOverlay(); break;
    case 'pile': overlayMode = id; renderOverlay(); break;
    case 'close-overlay': overlayMode = null; renderOverlay(); break;
    case 'node': {
      if (animating) break;
      sfx.click();
      logLines = [];
      game.enterNode(id);
      if (game.screen === 'combat') {
        banner(game.combat.boss ? '♛ THE SPIRE LORD' : game.combat.elite ? '♞ ELITE' : `FLOOR ${game.floor}`);
        log(game.combat.enemies.map((e) => e.name).join(' and ') + ' block your path!');
      }
      render();
      break;
    }
    case 'card': await tryPlayCard(index); break;
    case 'target': {
      const uid = Number(id);
      if (potionTargeting >= 0) {
        const pi = potionTargeting; potionTargeting = -1;
        await runFx(game.usePotion(pi, uid));
      } else if (selected >= 0) {
        await tryPlayCard(selected, uid);
      }
      break;
    }
    case 'potion': {
      if (animating) break;
      const pid = game.player.potions[index];
      if (pid === 'fire' && game.combat.enemies.length > 1) {
        potionTargeting = potionTargeting === index ? -1 : index;
        selected = -1;
        render();
        toast('Choose a target for the Fire Flask ♨');
      } else {
        await runFx(game.usePotion(index, game.combat.enemies[0]?.uid));
      }
      break;
    }
    case 'end-turn': {
      if (animating || game.screen !== 'combat') break;
      selected = -1; potionTargeting = -1;
      await runFx(game.endTurn());
      break;
    }
    case 'reward-card': sfx.play(); game.takeRewardCard(Number(id)); render(); break;
    case 'skip-reward': sfx.click(); game.skipReward(); render(); break;
    case 'rest-heal': { const amt = game.restHeal(); sfx.heal(); toast(`🛌 Healed ${amt} HP`); render(); break; }
    case 'rest-upgrade': overlayMode = 'upgrade'; renderOverlay(); break;
    case 'upgrade-card': game.restUpgrade(Number(id)); overlayMode = null; sfx.power(); toast('🔨 Card upgraded!'); render(); break;
    case 'buy-card': if (game.buyShopCard(Number(id))) { sfx.gold(); } else toast('Not enough gold!'); render(); break;
    case 'buy-relic': if (game.buyShopRelic()) { sfx.power(); toast('Relic acquired!'); } render(); break;
    case 'buy-potion': if (game.buyShopPotion()) { sfx.gold(); } else toast('Potion belt full or not enough gold.'); render(); break;
    case 'shop-remove': overlayMode = 'remove'; renderOverlay(); break;
    case 'remove-card': {
      if (game.shop && !game.shop.removed) {
        game.player.gold -= game.shop.removePrice;
        game.shop.removed = true;
      }
      game.removeCard(Number(id));
      overlayMode = null; sfx.click(); toast('✂ Card removed.'); render();
      break;
    }
    case 'leave-shop': sfx.click(); game.shop = null; game.screen = 'map'; render(); break;
    case 'event-choice': sfx.click(); game.resolveEvent(index); render(); break;
    case 'leave-event': sfx.click(); game.event = null; game.screen = 'map'; render(); break;
    default: break;
  }
}

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (el) handleAction(el.dataset.action, el);
});
document.addEventListener('keydown', (ev) => {
  if (ev.target.tagName === 'INPUT') return;
  const key = ev.key.toLowerCase();
  if (key === 'escape') {
    if (overlayMode) { overlayMode = null; renderOverlay(); }
    else if (selected >= 0 || potionTargeting >= 0) { selected = -1; potionTargeting = -1; render(); }
    else { overlayMode = 'pause'; renderOverlay(); }
    return;
  }
  if (key === 'm') { setMuted(!isMuted()); render(); return; }
  if (key === 'd') { overlayMode = overlayMode === 'deck' ? null : 'deck'; renderOverlay(); return; }
  if (game.screen === 'title' && (key === 'enter' || key === ' ')) { ev.preventDefault(); newRun(seed); return; }
  if (game.screen !== 'combat' || animating || overlayMode) return;
  if (key === 'e' || key === ' ') {
    ev.preventDefault();
    handleAction('end-turn', null);
    return;
  }
  const num = parseInt(key, 10);
  if (num >= 1 && num <= 9) tryPlayCard(num - 1);
});

// ---------- screenshot / demo scenes (?shot=...) ----------
function setupShot(kind) {
  if (kind === 'title') { game.screen = 'title'; return; }
  game.screen = 'map';
  if (kind === 'map') {
    // walk a plausible path to mid-spire so the map shows progress + choices
    let node = game.map.rows[0][1];
    for (let r = 0; r < 6; r++) {
      game.visited.add(node.id);
      game.currentNode = node.id;
      game.floor = node.row + 1;
      const nextId = node.next[Math.min(1, node.next.length - 1)];
      node = game.map.byId[nextId];
    }
    game.player.hp = 54; game.player.gold = 187;
    game.player.relics = ['emberheart', 'warbanner'];
    game.addCard('whirlwind'); game.addCard('rage', true); game.addCard('venom');
    return;
  }
  if (kind === 'combat') {
    game.player.relics = ['warbanner', 'stoneidol'];
    game.player.potions = ['heal', 'fire'];
    game.addCard('barrage'); game.addCard('toxiccloud'); game.addCard('rage');
    game.floor = 9;
    game.startCombat(['knight', 'hexer'], false);
    const c = game.combat;
    c.enemies[0].hp = Math.round(c.enemies[0].maxHp * 0.62);
    c.enemies[0].vuln = 2; c.enemies[0].poison = 5;
    c.enemies[1].hp = Math.round(c.enemies[1].maxHp * 0.8);
    c.strength = 3; c.block = 9;
    game.player.hp = 58;
    log('You play Cinder Slam.');
    log('Fallen Knight is Vulnerable!');
    return;
  }
  if (kind === 'victory') {
    game.floor = 16;
    game.bossDefeated = true;
    game.player.hp = 41; game.player.gold = 263;
    game.player.relics = ['emberheart', 'warbanner', 'lantern', 'phoenixegg'];
    game.stats = { kills: 34, elites: 3, cardsPlayed: 212, damageDealt: 1890, turns: 96, goldEarned: 640 };
    ['barrage', 'immolate', 'rage', 'whirlwind', 'aegis', 'venom'].forEach((id) => game.addCard(id));
    game.screen = 'victory';
  }
}

const shot = params.get('shot');
if (shot) setupShot(shot);
render();

// hooks for automated playtesting (harmless in normal play)
window.__game = () => game;
window.__ui = { handleAction, tryPlayCard, newRun, render, isAnimating: () => animating };
