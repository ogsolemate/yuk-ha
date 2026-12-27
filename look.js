// The game's look in one place (task P1): colours, enamel signs, buttons, lanterns and the font. Every screen uses it.
// Cream enamel signs with dark ink writing, like an old Hong Kong ferry pier (approved 27 Dec: mockups/polish/index.html).
//
// The strong colours each have one job. Everything else is cream and ink.
//   green = leg up   blue = relax, well done   yellow = the player's own leg   red = mistake, movement arrows
//
// Sizes: 5u = 5 of the screen's units. One unit is 1% of the picture's width (or a little less on the start and
// records screens in a low window, see start.js), so a bigger screen gets bigger words.
export const css = text => text.replace(/(-?\d*\.?\d+)u\b/g, 'calc($1 * var(--u))');

// The font: Chiron GoRound TC (SIL Open Font License, vendor/chiron-goround), cut down on 27 Dec from 51 MB.
// The first file holds the game's own words. The second holds 5113 more common characters, mostly for nicknames and
// new words; the browser fetches it only when one is on the screen. Anything else shows in the computer's own font.
const FONT = (family, file) => `@font-face { font-family: '${family}'; src: url(vendor/chiron-goround/${file}.woff) format('woff'); font-weight: 500 800; font-display: swap; }`;
const STYLE = FONT('Chiron GoRound', 'chiron-goround-app') + FONT('Chiron GoRound Names', 'chiron-goround-names') + css(`
  :root { --u: 1cqw; --cream: #f7f0df; --cream-low: #e9dfc6; --ink: #1d2b36; --ink-soft: #4d5a62;
    --green: #52cf86; --green-ink: #07301b; --blue: #1f6fbd; --red: #b7301f;
    --font: 'Chiron GoRound', 'Chiron GoRound Names', 'PingFang HK', 'Microsoft JhengHei', 'Noto Sans HK', sans-serif;
    --out: cubic-bezier(.16, 1, .3, 1); }
  body { font-family: var(--font); }

  /* The enamel sign: cream plate, thin ink line inside the edge, and (screws) a screw in each corner. */
  .sign { position: relative; box-sizing: border-box; color: var(--ink); font-weight: 800; border-radius: 1.1u;
    background: linear-gradient(#fbf6e9, var(--cream) 40%, var(--cream-low));
    box-shadow: 0 .12u 0 #fffdf6 inset, 0 -.25u .3u #c9bc9c inset, 0 1u 2.2u rgba(20, 24, 30, .34), 0 .2u .4u rgba(20, 24, 30, .3); }
  .sign::before { content: ''; position: absolute; inset: .7u; border: .16u solid currentColor; border-radius: .6u; opacity: .75; pointer-events: none; }
  .screws::after { content: ''; position: absolute; inset: 1.35u; pointer-events: none;
    --s: radial-gradient(circle closest-side, #f4f0e4 0 18%, #b5ae9b 60%, #7d7767 88%, transparent 96%);
    background: var(--s) 0 0, var(--s) 100% 0, var(--s) 0 100%, var(--s) 100% 100%; background-size: 1.05u 1.05u; background-repeat: no-repeat; }
  .sign.green { color: var(--green-ink); background: linear-gradient(#6fe0a0, var(--green) 45%, #43bd77);
    box-shadow: 0 .12u 0 #b9f5d2 inset, 0 -.25u .3u #2e9a5c inset, 0 1u 2.2u rgba(20, 24, 30, .34); }
  .sign.blue { color: white; background: linear-gradient(#2c80d0, var(--blue) 45%, #185c9f);
    box-shadow: 0 .12u 0 #8cc3f2 inset, 0 -.25u .3u #114577 inset, 0 1u 2.2u rgba(20, 24, 30, .34); }
  .sign.red { color: white; background: linear-gradient(#cb4331, var(--red) 45%, #992416);
    box-shadow: 0 .12u 0 #f0a397 inset, 0 -.25u .3u #701408 inset, 0 1u 2.2u rgba(20, 24, 30, .34); }

  /* A sign on two steel rods from above the picture. It drops in once and settles. */
  .hung { transform-origin: 50% -20u; animation: drop .9s var(--out); }
  .hung > .rod { position: absolute; bottom: 99%; width: .38u; height: 40u; background: linear-gradient(90deg, #6d777c, #cfd5d6 45%, #596267); }
  .hung > .rod:first-of-type { left: 14%; } .hung > .rod:last-of-type { right: 14%; }
  @keyframes drop { from { transform: translateY(-14u) rotate(1.4deg); } 55% { transform: rotate(-.5deg); } to { transform: none; } }

  /* Buttons: main = dark ink, the one to press; plate = cream, everything else. */
  .main, .plate { position: relative; border: 0; border-radius: 1u; font: 800 2.6u/1.2 var(--font); cursor: pointer; transition: translate .2s var(--out), filter .2s; }
  .main { color: var(--cream); background: linear-gradient(#2c4050, var(--ink)); padding: 1.2u 5u 1.35u;
    box-shadow: 0 .14u 0 #58707f inset, 0 -.3u 0 #101a22 inset, 0 1u 2u rgba(16, 24, 32, .4); }
  .plate { color: var(--ink); background: linear-gradient(#fbf6e9, var(--cream-low)); padding: .9u 2.6u 1.05u;
    box-shadow: 0 -.2u 0 #c9bc9c inset, 0 .6u 1.3u rgba(16, 24, 32, .32); }
  :is(.main, .plate):hover:enabled { translate: 0 -.25u; filter: brightness(1.05); }
  :is(.main, .plate):active:enabled { translate: 0 .15u; }
  :is(.main, .plate):disabled { cursor: default; color: #5b6468; background: #c6c4bb; box-shadow: none; }
  :is(.main, .plate, input):focus-visible { outline: .4u solid var(--cream); outline-offset: .3u; box-shadow: 0 0 0 .3u var(--ink); }

  /* The countdown ring. The page sets how much of .full is drawn. */
  .ring { position: relative; display: grid; place-items: center; line-height: 1; font-variant-numeric: tabular-nums; }
  .ring svg { position: absolute; inset: 0; width: 100%; height: 100%; rotate: -90deg; }   /* starts at the top */
  .ring circle { fill: none; stroke: currentColor; stroke-width: 9; opacity: .18; }
  .ring .full { opacity: 1; stroke-linecap: round; }

  /* Paper lanterns, one for each leg's turn. They hang from the top and sway a little. */
  .lantern { position: absolute; top: 0; width: 6.4u; overflow: visible; transform-origin: 50% 0; transition: scale .5s var(--out); animation: sway 5s ease-in-out infinite alternate; }
  .lantern:nth-of-type(even) { animation-duration: 6.3s; }
  .lantern :is(.light, .glow) { opacity: 0; transition: opacity .5s; }
  .lantern.lit .light { opacity: 1; } .lantern.lit .glow { opacity: .5; }
  @keyframes sway { from { transform: rotate(-1.6deg); } to { transform: rotate(1.6deg); } }

  @media (prefers-reduced-motion: reduce) { .hung, .lantern, .name span { animation: none !important; } .main, .plate, .lantern { transition: none !important; } }`);

document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));

// The two rods a hung sign needs. Put them first inside the sign.
export const RODS = '<i class="rod"></i><i class="rod"></i>';
// What goes inside class="ring", before the number.
export const RING = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="43"/><circle class="full" cx="50" cy="50" r="43" pathLength="100"/></svg>';

// The lanterns' two colour blends, kept once on the page in a drawing of no size. Inside each lantern they would share
// one name, and the browser would use the first copy, which draws nothing while its screen is hidden.
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position: absolute" aria-hidden="true">
  <radialGradient id="lanternLight" cx=".5" cy=".55" r=".62"><stop offset="0" stop-color="#ffe2a0"/><stop offset=".38" stop-color="#ff9b45"/><stop offset="1" stop-color="#c22a17"/></radialGradient>
  <radialGradient id="lanternGlow"><stop offset="0" stop-color="#ff9b45"/><stop offset="1" stop-color="#ff9b45" stop-opacity="0"/></radialGradient></svg>`);
const LANTERN = `
  <circle class="glow" cx="32" cy="156" r="66" fill="url(#lanternGlow)"/><path d="M32 0V128" stroke="#3b2a2a" stroke-width="1.6"/>
  <ellipse cx="32" cy="156" rx="28" ry="23" fill="#6b2a26"/><ellipse class="light" cx="32" cy="156" rx="28" ry="23" fill="url(#lanternLight)"/>
  <g fill="none" stroke="#8f1d10" stroke-opacity=".45" stroke-width="1.3"><ellipse cx="32" cy="156" rx="18" ry="23"/><ellipse cx="32" cy="156" rx="7" ry="23"/></g>
  <path d="M21 134.5h22M21 177.5h22" stroke="#e2b04f" stroke-width="4.5" stroke-linecap="round"/><path d="M32 180v22M28.5 182v16M35.5 182v16" stroke="#e2b04f" stroke-width="1.7"/>`;
const HEIGHTS = [-9.5, -3, -8];   // from the sign outwards

// Hang this many lanterns in the box, half on each side of the sign. inner = how far from the picture's edge
// the ones nearest to the sign hang. Returns them from left to right.
export function hangLanterns(box, count, inner) {
  box.innerHTML = Array(count).fill(`<svg class="lantern" viewBox="0 0 64 230">${LANTERN}</svg>`).join('');
  const lanterns = [...box.children], left = Math.ceil(count / 2);
  const gap = Math.min(9, (inner - 1) / Math.max(1, left - 1));
  lanterns.forEach((lantern, i) => {
    const out = i < left ? left - 1 - i : i - left;   // 0 = next to the sign
    lantern.style[i < left ? 'left' : 'right'] = `calc(${inner - gap * out} * var(--u))`;
    lantern.style.top = `calc(${HEIGHTS[out % 3]} * var(--u))`;
  });
  return lanterns;
}
