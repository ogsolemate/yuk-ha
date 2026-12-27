// The records page (task 17): one row per game, newest first, with a search box and 刪除全部.
// Only the screen is here; save.js does the saving. It is given the list of records, and a function that deletes them all.
// One record: { time, name, game, target, plan: { sets, reps, rest } (since 27 Dec), right: { reps, crushed }, left: { reps, crushed },
//   rpe, pain, stops: [{ why, set, side }], finished }. A leg that never played is null.

import { css, RODS } from './look.js';

const GAMES = { bridge: '開橋過船' };
const WHY = { pain: '痛', tired: '攰', weak: '無力', other: '其他' };
const LEGS = { right: '右腳', left: '左腳' };

// --u = 1% of the width, or less on a low window, as on the start screens (start.js).
const STYLE = css(`
  #records { --u: min(1vw, 1.7vh); position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center;
    color: var(--ink); font-weight: 800; background: #f3cb94 url(art/harbour-start.jpg) center / cover; }
  #records h2 { margin: 2u 0 0; padding: 1.4u 5u 1.6u; font-size: 5u; line-height: 1.1; }
  #records .back { position: absolute; left: 2.4u; top: 2.4u; z-index: 1; }
  #records .tools { width: 94u; margin: 1.8u 0 1.2u; display: flex; justify-content: space-between; }
  #records input { width: 36u; box-sizing: border-box; padding: .8u 1.4u; font: 800 2.4u/1.2 var(--font); color: var(--ink); background: #fffdf6; border: .3u solid var(--ink); border-radius: 1u; }
  #records input::placeholder { color: #6d6a63; font-weight: 500; }
  #records .list { width: 94u; min-height: 0; margin-bottom: 2u; overflow-y: auto; background: var(--cream); }
  #records .list::before { content: none; }   /* no ink line: it would scroll with the rows */
  #records table { width: 100%; border-collapse: collapse; font-size: 1.9u; line-height: 1.3; font-variant-numeric: tabular-nums; }
  #records th { position: sticky; top: 0; background: var(--ink); color: var(--cream); }
  #records :is(th, td) { padding: .9u 1u; text-align: left; white-space: nowrap; }
  #records .number { text-align: center; }
  #records .name { max-width: 16u; white-space: normal; overflow-wrap: anywhere; }
  #records tbody tr + tr { border-top: 1px solid rgba(29, 43, 54, .3); }
  #records small { display: block; font-size: 0.85em; font-weight: 500; color: var(--ink-soft); }
  #records .empty { margin: 0; padding: 5u; text-align: center; font-size: 3.4u; overflow-wrap: anywhere; }
  #records dialog { position: fixed; padding: 3.6u 4.6u; border: 0; text-align: center; }
  #records dialog::backdrop { background: rgba(16, 24, 32, .6); }
  #records dialog p { margin: 0 0 2.4u; font-size: 3.4u; line-height: 1.4; }
  #records dialog div { display: flex; justify-content: center; gap: 3u; }
  #records dialog button { font-size: 3.4u; padding: .9u 3.4u 1.05u; }`);

const day = new Intl.DateTimeFormat('zh-HK', { year: 'numeric', month: 'long', day: 'numeric' });
const hour = new Intl.DateTimeFormat('zh-HK', { hour: 'numeric', minute: '2-digit', hour12: true });

const COLUMNS = ['日期', '暱稱', '遊戲', '組數', '右腳', '左腳', '辛苦', '痛', '中途停止'];
const NUMBERS = [3, 4, 5, 6, 7];   // these columns are centred

// Each cell is a list of lines; every second line is in smaller letters.
function cells(record) {
  const leg = side => record[side] ? [`${record[side].reps}/${record.target}`, `太早放低 ${record[side].crushed}`] : ['–'];
  // Games saved before 27 Dec have no plan.
  const plan = record.plan ? [`${record.plan.sets} 組 × ${record.plan.reps} 下`, `休息 ${record.plan.rest} 秒`] : ['–'];
  const stops = record.stops.flatMap(stop => [WHY[stop.why] ?? '冇揀原因', `第 ${stop.set} 組${LEGS[stop.side]}`]);
  if (!record.finished) stops.push('未完成');
  return [[day.format(record.time), hour.format(record.time)], [record.name], [GAMES[record.game]], plan,
    leg('right'), leg('left'), [record.rpe ?? '–'], [record.pain ?? '–'], stops.length ? stops : ['–']];
}

function row(record) {
  const tr = document.createElement('tr');
  cells(record).forEach((lines, i) => {
    const td = tr.insertCell();
    td.className = NUMBERS.includes(i) ? 'number' : i === 1 ? 'name' : '';
    // As plain text, so a nickname can never be read as page code.
    lines.forEach((line, n) => td.append(Object.assign(document.createElement(n % 2 ? 'small' : 'div'), { textContent: line })));
  });
  return tr;
}

// deleteAll() removes the saved records; close() goes back to the start screen.
export function showRecords(records, { deleteAll, close }) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  const page = document.createElement('div');
  page.id = 'records';
  page.innerHTML = `<button class="back plate">返回</button><h2 class="hung sign screws">${RODS}紀錄</h2>
    <div class="tools"><input type="search" placeholder="搜尋暱稱" aria-label="搜尋暱稱" autocomplete="off" spellcheck="false"><button class="all plate">刪除全部</button></div>
    <div class="list sign" tabindex="0"><table><thead><tr>${COLUMNS.map((name, i) => `<th class="${NUMBERS.includes(i) ? 'number' : ''}">${name}</th>`).join('')}</tr></thead><tbody></tbody></table>
      <p class="empty" role="status"></p></div>
    <dialog class="sign"><p></p><div><button class="cancel plate" autofocus>取消</button><button class="delete main">刪除</button></div></dialog>`;
  document.head.append(style);
  document.body.append(page);

  const find = selector => page.querySelector(selector);
  const search = find('input'), table = find('table'), empty = find('.empty'), sure = find('dialog');
  let all = [...records].sort((a, b) => b.time - a.time);

  function draw() {
    const word = search.value.trim();
    const found = all.filter(record => record.name.toLowerCase().includes(word.toLowerCase()));
    find('tbody').replaceChildren(...found.map(row));
    table.hidden = !found.length;
    empty.hidden = Boolean(found.length);
    empty.textContent = all.length ? `搵唔到「${word}」` : '未有紀錄';
    search.disabled = find('.all').disabled = !all.length;
  }

  search.oninput = draw;
  find('.back').onclick = () => { page.remove(); style.remove(); close(); };
  find('.all').onclick = () => {
    // Always everyone's records, also while a search shows only some of them.
    find('dialog p').innerHTML = `刪除所有人的 ${all.length} 個紀錄？<br>刪除後無法復原`;
    sure.showModal();
  };
  find('.cancel').onclick = () => sure.close();
  find('.delete').onclick = () => { deleteAll(); all = []; search.value = ''; sure.close(); draw(); };
  draw();
}
