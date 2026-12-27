// The screens before the game (task 15): start -> nickname -> choose a game -> sets, reps and rest. Shown at the plain
// address; the test addresses (?game, ?dev) skip them. The signs and buttons are in look.js; the background is
// the game's harbour (art/harbour-start.jpg, a still of our own 3D picture).

import { css, RODS } from './look.js';
import { showCredits } from './credits.js';
import { showRecords } from './records.js';
import { loadRecords, deleteRecords } from './save.js';
import { plan } from './sets.js';

// Who is playing. Gone when the page reloads; save.js saves it with the results.
export const player = { name: '' };

// What the therapist can choose (27 Dec, user's request). The usual numbers are in sets.js.
const CHOICES = [
  { key: 'sets', name: '組數', unit: '組', least: 1, most: 5, step: 1 },
  { key: 'reps', name: '每組下數', unit: '下', least: 1, most: 20, step: 1 },
  { key: 'rest', name: '休息時間', unit: '秒', least: 15, most: 180, step: 15 }
];

// --u = 1% of the width, or less on a low window, so every screen fits without scrolling.
const STYLE = css(`
  #start { --u: min(1vw, 1.7vh); position: fixed; inset: 0; overflow: hidden; color: var(--ink); font-weight: 800; text-align: center; }
  #start section { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; }
  #start .hung { margin: 2.4u 0 0; }
  #start h2 { padding: 1.7u 5u 1.9u; font-size: 5u; line-height: 1.1; white-space: nowrap; }
  #start .first .hung { padding: 1.4u 6u 1.9u; }
  #start .name { margin: 0; font-size: 10u; line-height: 1.06; white-space: nowrap; }
  #start .name span { display: inline-block; }
  #start .name span + span { rotate: 5deg; translate: .3u -.5u; transform-origin: 20% 90%; animation: move 1.1s .75s var(--out) both; }   /* 吓 is on the move */
  @keyframes move { 0% { rotate: 0deg; translate: 0 0; } 35% { rotate: 11deg; translate: .7u -1.1u; } 65% { rotate: 2deg; } 100% { rotate: 5deg; translate: .3u -.5u; } }
  #start .what { font-weight: 500; font-size: 3u; line-height: 1.2; }
  #start .first .main { position: absolute; left: 50%; bottom: 3.6u; transform: translateX(-50%); padding: 1.5u 6u 1.7u; font-size: 4.6u; line-height: 1.15; }
  #start .first .plate { position: absolute; left: calc(50% + 18u); bottom: 3.6u; }   /* beside the main button, which stays in the middle */
  #start .first .credits { left: auto; right: 2.4u; font-size: 2.1u; }   /* quiet, in the corner */
  #start .back { position: absolute; left: 2.4u; top: 2.4u; z-index: 1; }
  #start form { margin: auto; width: 56u; padding: 3.4u 4.4u 3.6u; }
  #start input { display: block; width: 100%; box-sizing: border-box; margin: 0 0 .8u; padding: 1.2u; text-align: center;
    font: 800 5u/1.2 var(--font); color: var(--ink); background: #fffdf6; border: .3u solid var(--ink); border-radius: 1u; }
  #start input::placeholder { color: #6d6a63; font-weight: 500; }
  #start .error { min-height: 1.4em; margin: 0 0 .8u; font-size: 2.8u; line-height: 1.4; color: var(--red); }
  #start form .main { font-size: 4.2u; }
  #start .games { margin: auto; display: flex; gap: 4u; }
  #start .games button { width: 40u; padding: 1.4u 1.4u 1.8u; font-size: 4.4u; line-height: 1.25; }
  #start .games img { display: block; width: 100%; aspect-ratio: 8 / 5; object-fit: cover; border-radius: .6u; margin-bottom: 1u; }
  #start .plan { margin: auto; padding: 2.6u 4.4u 3u; }
  #start .plan > div { display: grid; grid-template-columns: 25u 9u 19u 9u; align-items: center; gap: 1.4u; padding: 1.3u 0; font-size: 4u; line-height: 1.2; }
  #start .plan > div + div { border-top: .16u solid rgba(29, 43, 54, .3); }
  #start .plan span { text-align: left; }
  #start .plan output { font-size: 3.2u; font-weight: 500; white-space: nowrap; }
  #start .plan b { font-size: 6u; line-height: 1; font-weight: 800; font-variant-numeric: tabular-nums; }
  #start .plan button { padding: 0; height: 8u; font-size: 6u; line-height: 1; }
  #start .plan .main { width: auto; height: auto; margin-top: 1.6u; padding: 1.2u 6u 1.35u; font-size: 4.2u; line-height: 1.2; }
  #start .games small { display: block; font-size: 2.8u; font-weight: 500; }`);

// Show the screens. play() is called once a game is chosen.
export function showStart(play) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const start = document.createElement('div');
  start.id = 'start';
  start.innerHTML = `
    <section class="first"><div class="hung sign screws">${RODS}<h1 class="name"><span>郁</span><span>吓</span></h1><div class="what">復康遊戲</div></div>
      <button class="main">開始遊戲</button><button class="plate">紀錄</button><button class="credits plate">鳴謝</button></section>
    <section hidden><button class="back plate">返回</button><h2 class="hung sign screws">${RODS}<label for="nickname">你叫咩名？</label></h2>
      <form class="sign" novalidate><input id="nickname" maxlength="12" placeholder="可用暱稱" autocomplete="off" spellcheck="false" aria-describedby="nameError">
        <p class="error" id="nameError" role="alert"></p><button class="main">確認</button></form></section>
    <section hidden><button class="back plate">返回</button><h2 class="hung sign screws">${RODS}<span></span></h2>
      <div class="games"><button class="bridge plate"><img src="art/game-bridge.jpg" alt="">開橋過船<small>伸直膝頭</small></button></div></section>
    <section hidden><button class="back plate">返回</button><h2 class="hung sign screws">${RODS}今次做幾多？</h2>
      <div class="plan sign">${CHOICES.map(({ key, name }) => `<div data-key="${key}"><span>${name}</span><button class="plate" aria-label="${name}，減少">−</button>
        <output aria-live="polite"></output><button class="plate" aria-label="${name}，增加">+</button></div>`).join('')}<button class="main">確認</button></div></section>`;
  document.body.append(start);

  const screens = [...start.children];
  const [first, , games] = screens;
  const form = start.querySelector('form'), input = start.querySelector('input'), error = start.querySelector('.error');
  const show = number => {
    screens.forEach((screen, i) => { screen.hidden = i !== number; });
    if (number === 1) input.focus();
  };

  first.querySelector('.main').onclick = () => show(1);
  first.querySelector('.plate').onclick = () => {
    start.hidden = true;
    showRecords(loadRecords(), { deleteAll: deleteRecords, close: () => { start.hidden = false; } });
  };
  first.querySelector('.credits').onclick = () => {
    start.hidden = true;
    showCredits(() => { start.hidden = false; });
  };
  start.querySelectorAll('.back').forEach((button, i) => { button.onclick = () => show(i); });
  input.oninput = () => { error.textContent = ''; };
  // With a Chinese keyboard, Enter also picks a character. That press must not confirm the name.
  input.onkeydown = event => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
  };
  form.onsubmit = event => {
    event.preventDefault();   // stay on this page: nothing is sent anywhere
    const name = input.value.trim();
    if (!name) {
      error.textContent = '請輸入暱稱';
      input.focus();
      return;
    }
    player.name = name;
    const sign = games.querySelector('h2 span');
    sign.textContent = `${name}，揀個遊戲`;
    // A long name gets smaller letters, so the sign never reaches 返回.
    sign.style.fontSize = `calc(${Math.min(5, 58 / sign.textContent.length)} * var(--u))`;
    show(2);
  };
  games.querySelector('.bridge').onclick = () => show(3);
  for (const { key, unit, least, most, step } of CHOICES) {
    const row = start.querySelector(`[data-key=${key}]`), [less, more] = row.querySelectorAll('button');
    const change = by => {
      plan[key] = by ? Math.max(least, Math.min(most, plan[key] + by)) : plan[key];
      row.querySelector('output').innerHTML = `<b>${plan[key]}</b> ${unit}`;
      less.disabled = plan[key] <= least;
      more.disabled = plan[key] >= most;
    };
    less.onclick = () => change(-step);
    more.onclick = () => change(step);
    change(0);
  }
  start.querySelector('.plan .main').onclick = () => {
    start.remove();
    play();
  };
}
