// The credits page (鳴謝): whose work the game uses, and under which licence. The full licence texts are in the vendor folders.
// The music's licence asks for this page. Add a line here whenever something new from someone else goes into the game.

import { css, RODS } from './look.js';

// [what it is for, name, who made it, licence, web page, remark]
const CREDITS = [
  ['音樂', 'Life of Riley', 'Kevin MacLeod (incompetech.com)', ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'], 'https://incompetech.com'],
  ['身體偵測', 'MediaPipe', 'Google', ['Apache 2.0', 'https://www.apache.org/licenses/LICENSE-2.0'], 'https://github.com/google-ai-edge/mediapipe'],
  ['示範人物', 'Microsoft Rocketbox', 'Microsoft', ['MIT', 'https://opensource.org/license/mit'], 'https://github.com/microsoft/Microsoft-Rocketbox', '頭髮同衫褲改咗色'],
  ['3D 程式', 'Three.js', 'three.js authors', ['MIT', 'https://opensource.org/license/mit'], 'https://threejs.org'],
  ['3D 物料', 'Poly Haven', 'Poly Haven', ['CC0', 'https://creativecommons.org/publicdomain/zero/1.0/'], 'https://polyhaven.com'],
  ['字型', 'Chiron GoRound TC', 'The Chiron GoRound TC Project Authors', ['OFL 1.1', 'https://openfontlicense.org'], 'https://github.com/chiron-fonts/chiron-go-round-tc', '只保留常用字']
];

// --u as on the start screens (start.js).
const STYLE = css(`
  #credits { --u: min(1vw, 1.7vh); position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center;
    color: var(--ink); font-weight: 500; background: #f3cb94 url(art/harbour-start.jpg) center / cover; }
  #credits h2 { margin: 2u 0 0; padding: 1.4u 5u 1.6u; font-size: 5u; line-height: 1.1; }
  #credits .back { position: absolute; left: 2.4u; top: 2.4u; z-index: 1; }
  #credits .list { margin: auto; padding: 2.4u 3u; }
  #credits table { border-collapse: collapse; font-size: 1.9u; line-height: 1.3; text-align: left; }
  #credits td { padding: 1u 1.4u; }
  #credits tr + tr { border-top: .16u solid rgba(29, 43, 54, .3); }
  #credits td:first-child { font-weight: 800; white-space: nowrap; }
  #credits small { display: block; font-size: .85em; color: var(--ink-soft); }
  #credits a { color: inherit; font-weight: 800; text-underline-offset: .2em; }`);

const link = (text, address) => `<a href="${address}" target="_blank" rel="noopener">${text}</a>`;

// close() goes back to the start screen.
export function showCredits(close) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  const page = document.createElement('div');
  page.id = 'credits';
  page.innerHTML = `<button class="back plate">返回</button><h2 class="hung sign screws">${RODS}鳴謝</h2>
    <div class="list sign"><table>${CREDITS.map(([use, name, maker, [licence, terms], home, remark]) => `<tr><td>${use}</td>
      <td>${link(name, home)}${remark ? `<small>${remark}</small>` : ''}</td><td>${maker}</td><td>${link(licence, terms)}</td></tr>`).join('')}</table></div>`;
  document.head.append(style);
  document.body.append(page);
  page.querySelector('.back').onclick = () => { page.remove(); style.remove(); close(); };
}
