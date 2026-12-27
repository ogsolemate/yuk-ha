// The background music (task 22): one quiet song that repeats. "Life of Riley" by Kevin MacLeod, see vendor/music/README.md.
// It starts at the first press on the page, because browsers allow no sound before one. play.js says which screen the game
// is on. The buttons turn the sound off and on, and this browser remembers it.

const SONG = './vendor/music/life-of-riley.mp3';
const SONG_END = 233;            // seconds: the rest of the file is silent, so start again here
const NORMAL = 0.3, SOFT = 0.15; // how loud, 0 to 1 (Claude's starting values, to check in a real room)
const FADE = 0.3;                // the loudness changes by at most this much a second
const TICK_MS = 50;
// Every other screen is silent: 點解停？ (it may be pain) and the scores.
const LOUDNESS = { menu: SOFT, calibration: SOFT, mirror: NORMAL, play: NORMAL, done: NORMAL, end: NORMAL, rest: SOFT };
const KEY = 'rehab-music';       // the name of the choice in the browser's storage

const song = new Audio();
let screen = null;   // null until the first press
let on = true;
try { on = localStorage.getItem(KEY) !== 'off'; } catch (error) { console.warn(error); }

// Get the whole song first. Playing from memory also works without internet: browsers ask for a song in pieces,
// and the offline helper (sw.js) only has whole files.
export async function loadMusic() {
  try {
    const answer = await fetch(SONG);
    if (!answer.ok) throw new Error(`${SONG}: ${answer.status}`);
    song.src = URL.createObjectURL(await answer.blob());
  } catch (error) {
    console.warn('No music:', error);   // the game works without it
  }
}

// now = 'menu', 'calibration', or the game's phase (sets.js).
export function musicFor(now) {
  screen = now;
  update();
}

function update() {
  const wanted = on && !document.hidden && song.src ? LOUDNESS[screen] ?? 0 : 0;
  if (!wanted) return song.pause();   // at once, not slowly
  if (song.paused) {
    song.volume = 0;
    song.play().catch(() => {});   // refused without a press: tried again at the next one
  }
  const step = FADE * TICK_MS / 1000;
  song.volume = Math.max(0, Math.min(1, song.volume + Math.max(-step, Math.min(step, wanted - song.volume))));
  if (song.currentTime >= SONG_END) song.currentTime = 0;
}
song.loop = true;   // in case the check above comes too late
setInterval(update, TICK_MS);
document.addEventListener('visibilitychange', update);
document.addEventListener('click', () => { screen ??= 'menu'; update(); });

const SPEAKER = '<path d="M4 9v6h4l5 4.5v-15L8 9z" fill="currentColor"/>';
const WAVES = '<path d="M16 9a4.2 4.2 0 0 1 0 6M18.6 6.4a8 8 0 0 1 0 11.2"/>', CROSS = '<path d="M16.2 9.2l5.6 5.6M21.8 9.2l-5.6 5.6"/>';
// Every button on the page that has this class shows the same loudspeaker.
export function musicButtons() {
  const buttons = document.querySelectorAll('.music');
  const draw = () => buttons.forEach(button => {
    button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">${SPEAKER}${on ? WAVES : CROSS}</svg>`;
    button.setAttribute('aria-label', on ? '熄音樂' : '開音樂');
  });
  buttons.forEach(button => { button.onclick = () => {
    on = !on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (error) { console.warn(error); }
    draw();
  }; });
  draw();
}
