// The screens for the person watching (task 16): 點解停？, how hard it was (RPE, 0 to 10), pain (0 to 10)
// and the goodbye. They are pressed at the laptop. Which screen comes next is decided in sets.js.
// The answers go into session.stops, session.rpe and session.pain; save.js saves them.

import { chooseWhy, continueGame, finishGame, scoreGiven, goBack, stoppedForPain } from './sets.js';
import { totalsShown } from './turnscreen.js';
import { RODS } from './look.js';

const REASONS = { pain: '痛', tired: '攰', weak: '無力', other: '其他' };   // the user's choice (16 Dec)
// The six faces, at 0, 2, 4, 6, 8 and 10 (16 Dec: user's request, after a picture the user sent; drawn by us).
const FACES = ['完全<br>唔辛苦', '少少<br>辛苦', '有啲<br>辛苦', '辛苦', '好辛苦', '辛苦<br>到極'];
// For each face: the mouth, the eyebrows, and how many drops of sweat.
const MOUTHS = ['M27 58Q50 88 73 58', 'M31 63Q50 77 69 63', 'M33 68H67', 'M32 73Q50 60 68 73', 'M30 77Q50 54 70 77', 'M31 80Q50 50 69 80Z'];
const BROWS = ['M27 29Q34 22 41 27M59 27Q66 22 73 29', 'M27 28Q34 24 41 28M59 28Q66 24 73 28', 'M27 28H41M59 28H73',
  'M26 31L41 27M59 27L74 31', 'M25 34L41 26M59 26L75 34', 'M24 37L41 26M59 26L76 37'];
const SWEAT = [0, 0, 0, 1, 2, 3];
const DROPS = ['M84 30q7 10 0 14q-7 -4 0 -14z', 'M16 34q7 10 0 14q-7 -4 0 -14z', 'M88 52q7 10 0 14q-7 -4 0 -14z'];
const face = i => `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="#fffaf0" stroke="#1d2b36" stroke-width="4"/>
  <g fill="none" stroke="#1d2b36" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="${BROWS[i]}"/>
  <path d="${MOUTHS[i]}" ${i === 5 ? 'fill="#8a3d2a"' : ''}/></g>
  <g fill="#1d2b36"><ellipse cx="35" cy="42" rx="4.5" ry="${i < 4 ? 6 : 3}"/><ellipse cx="65" cy="42" rx="4.5" ry="${i < 4 ? 6 : 3}"/></g>
  <g fill="#3f9fd8" stroke="#1c5f8c" stroke-width="1.5">${DROPS.slice(0, SWEAT[i]).map(d => `<path d="${d}"/>`).join('')}</g></svg>`;

const STYLE = `
  #ask { position: absolute; inset: 0; color: var(--ink); font-weight: 800; text-align: center; line-height: 1.2;
    display: flex; flex-direction: column; align-items: center; background: url(art/harbour-start.jpg) center / cover; }
  #ask h2 { margin: 2cqw 0 0; padding: 1.5cqw 5cqw 1.7cqw; font-size: 6cqw; line-height: 1.1; white-space: nowrap; }
  #ask .back { position: absolute; left: 2.4cqw; top: 2.4cqw; z-index: 1; }
  #ask .choices { margin: auto; display: flex; gap: 4cqw; }
  #ask .choices button { min-width: 24cqw; padding: 4cqw 3cqw; font-size: 8cqw; }
  #ask .choices.why { gap: 3cqw; }
  #ask .choices.why button { min-width: 20cqw; padding: 4cqw 2cqw; font-size: 7cqw; }   /* four in a row */
  #ask .numbers { margin: auto 0; width: 95cqw; padding: 2.4cqw 2cqw; }
  #ask .row { display: grid; grid-template-columns: repeat(11, 1fr); gap: 0.7cqw; }
  #ask .row.faces { grid-template-columns: 1.9fr repeat(5, 1fr 1.9fr); align-items: end; }
  #ask .row button { min-width: 0; padding: 1.4cqw 0; font-size: 5cqw; line-height: 1; font-variant-numeric: tabular-nums;
    background: #fffdf6; box-shadow: 0 0 0 0.16cqw rgba(29, 43, 54, 0.45) inset, 0 0.3cqw 0.6cqw rgba(16, 24, 32, 0.18); }
  #ask .row.faces button { padding: 0.8cqw 0; }
  #ask .row button.on { background: var(--ink); color: var(--cream); }
  #ask .row button:focus-visible { outline: 0.4cqw solid var(--ink); outline-offset: 0.2cqw; }
  #ask .row svg { display: block; width: 82%; margin: 0 auto 0.6cqw; }
  #ask .row small { display: grid; place-items: center; height: 5.4cqw; font-size: 2.3cqw; line-height: 1.15; }
  #ask .ends { display: flex; justify-content: space-between; margin-top: 1cqw; font-size: 3.4cqw; }
  #ask .confirm { margin-bottom: 3cqw; padding: 1.2cqw 8cqw 1.35cqw; font-size: 4.6cqw; }
  #ask .words { margin: auto; max-width: 80cqw; padding: 2.8cqw 5cqw; font-size: 4cqw; }
  #ask .saved { margin: 0 0 3cqw; padding: 1.5cqw 3cqw; font-size: 2.8cqw; font-weight: 500; }
  #toScores { position: absolute; left: 50%; bottom: 3.4cqw; transform: translateX(-50%); font-size: 3.8cqw; }`;

const choice = (action, text, look = 'plate') => `<button class="${look}" data-do="${action}">${text}</button>`;
const title = text => `<h2 class="hung sign screws">${RODS}${text}</h2>`;
const BACK = choice('back', '返回', 'plate back');
const CONFIRM = '<button class="main confirm" data-do="confirm" disabled>確認</button>';
const number = (n, inside) => `<button class="plate" data-score="${n}" aria-pressed="false">${inside}</button>`;
const upTo10 = [...Array(11).keys()];

const why = () => `${title('點解停？')}<div class="choices why">${Object.entries(REASONS).map(([key, text]) => choice(key, text)).join('')}</div>`;
const goOn = reason => `${BACK}${title(REASONS[reason])}<div class="choices">${choice('continue', '繼續', 'main')}${choice('finish', '完成')}</div>`;
const rpe = session => `${session.before ? BACK : ''}${title('有幾辛苦？')}<div class="numbers sign"><div class="row faces">${
  upTo10.map(n => number(n, n % 2 ? n : `${face(n / 2)}${n}<small>${FACES[n / 2]}</small>`)).join('')}</div></div>${CONFIRM}`;
const pain = () => `${BACK}${title('有幾痛？')}<div class="numbers sign"><div class="row">${
  upTo10.map(n => number(n, n)).join('')}</div><div class="ends"><span>冇痛</span><span>最痛</span></div></div>${CONFIRM}`;
const over = session => `${title(stoppedForPain(session) ? '今日做到呢度，唞吓先' : '辛苦晒！')}${
  session.pain ? '<div class="words sign">如果持續痛，請搵醫生或物理治療師</div>' : ''}<div class="choices">${choice('home', '返回主頁', 'main')}</div>${
  session.saved === null ? '' : `<p class="saved sign">${session.saved ? '紀錄已儲存' : '未能儲存紀錄'}</p>`}`;

// Put the screens in this page element. resume() starts the counting again after 繼續.
// save(session) is called after every press that changes the game's results.
// Returns show(session): call it on every camera frame.
export function addStopScreen(box, resume, save = () => {}) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const ask = document.createElement('div');
  ask.id = 'ask';
  ask.hidden = true;
  const next = Object.assign(document.createElement('button'), { id: 'toScores', className: 'main', textContent: '下一步', hidden: true });
  box.append(ask, next);
  let session = null, shown = null, score = null;

  // Draw a screen only when it changes, so a press is never lost between two camera frames.
  function show(now) {
    const { phase } = now, reason = phase === 'stopped' ? now.stops.at(-1).why : null;
    const key = `${phase} ${reason}`;
    next.hidden = !(phase === 'end' && totalsShown(now));
    if (session === now && shown === key) return;
    session = now;
    shown = key;
    score = null;
    const html = phase === 'stopped' ? (reason ? goOn(reason) : why()) : { rpe, pain, over }[phase]?.(now);
    ask.hidden = !html;
    ask.innerHTML = html ?? '';
  }

  next.onclick = () => { finishGame(session); show(session); };
  ask.onclick = event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.score) {
      score = Number(button.dataset.score);
      for (const other of ask.querySelectorAll('[data-score]')) {
        other.classList.toggle('on', other === button);
        other.setAttribute('aria-pressed', other === button);
      }
      ask.querySelector('.confirm').disabled = false;
      return;
    }
    const action = button.dataset.do;
    if (action === 'home') return location.reload();   // turns the camera off too
    if (action in REASONS) chooseWhy(session, action);
    else if (action === 'continue') { continueGame(session); resume(); }
    else if (action === 'finish') finishGame(session);
    else if (action === 'back') goBack(session);
    else if (action === 'confirm') scoreGiven(session, score);
    save(session);   // before drawing: the goodbye says whether it worked
    show(session);
  };
  return show;
}
