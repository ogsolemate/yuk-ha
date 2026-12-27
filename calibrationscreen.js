// The calibration screen: two panels of the same height (27 Dec, approved by the user on a mock-up).
// Left: one card with the words, the man and the countdown in the corner of his picture.
// Right: the player, full height, like a mirror, with the leg being measured glowing yellow.
// Where everything goes is in index.html's style rules. What to say, and when, is in calibration.js.

import { glowOn } from './turnscreen.js';

const COLOURS = { go: 'green', hold: 'blue' };   // green = leg up, blue = sit still

// page = index.html's document (previews.html passes the one in its frame).
// Returns show(instruction, picture) and hide().
export function calibrationScreen(page = document) {
  const find = id => page.getElementById(id);
  const stage = find('stage'), card = find('calibration'), words = find('calibrationWords'), ring = find('calibrationRing');
  const sheet = find('dots');
  const glow = glowOn(sheet.getContext('2d'));   // drawn on the see-through sheet over the camera picture
  return {
    // points = MediaPipe's points in this frame, or undefined if nobody was seen.
    show({ pose, kind, status, note, action, count, fill }, points) {
      const colour = COLOURS[kind] ?? '';
      stage.classList.add('calibrating');
      stage.classList.toggle('green', colour === 'green');
      card.className = `sign ${colour}`;
      ring.className = `ring sign ${colour}`;
      // The lift takes two lines, so its note must fit on one. Everywhere else a long note takes two lines.
      const twoLines = action.includes('\n');
      words.className = twoLines ? 'two' : note.length > 4 ? 'noted' : '';
      find('calibrationStatus').textContent = status;
      find('calibrationNote').textContent = twoLines ? note : note.replace('，', '，\n');
      find('calibrationAction').textContent = action;
      find('calibrationCount').textContent = count;
      ring.hidden = !count;
      find('calibrationFill').style.strokeDasharray = `${fill * 100} 200`;
      glow(points, pose.side, sheet.width, sheet.height);
      card.hidden = false;
    },
    hide() {
      stage.classList.remove('calibrating', 'green');
      card.hidden = true;
    }
  };
}
