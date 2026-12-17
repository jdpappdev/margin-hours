import { clock, minutes, reserveBuffers, segments } from './planner.mjs';

const key = 'margin-hours-plan-v1';
const sample = {
  start: 540, end: 1020, minimum: 60, buffer: 10,
  blocks: [{ title: 'Team sync', start: 570, end: 615 }, { title: 'Lunch', start: 720, end: 765 }, { title: 'Project review', start: 870, end: 930 }]
};
const $ = id => document.getElementById(id);
const day = $('day');
const block = $('block');
const feedback = $('feedback');
function validRange(start, end) {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end < 1440;
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && validRange(saved.start, saved.end) && Number.isInteger(saved.minimum)
        && saved.minimum >= 1 && saved.minimum <= 1439 && Array.isArray(saved.blocks)
        && saved.blocks.every(item => item && typeof item.title === 'string' && validRange(item.start, item.end))) {
      const buffer = Number.isInteger(saved.buffer) && saved.buffer >= 0 && saved.buffer <= 120
        ? saved.buffer : 0;
      return { ...saved, buffer };
    }
  } catch {
    $('storage').textContent = 'Browser storage could not be read.';
  }
  return structuredClone(sample);
}
const plan = load();
for (const name of ['start', 'end']) day.elements[name].value = clock(plan[name]);
day.elements.minimum.value = plan.minimum;
day.elements.buffer.value = plan.buffer;

function save() {
  try {
    localStorage.setItem(key, JSON.stringify(plan));
    $('storage').textContent = 'Saved in this browser.';
  } catch {
    $('storage').textContent = 'Browser storage is unavailable. Changes last until you close or reload this page.';
  }
}

function item(list, title, detail) {
  const row = document.createElement('li');
  const label = document.createElement('span');
  const note = document.createElement('small');
  label.textContent = title;
  note.textContent = detail;
  row.append(label, note);
  list.append(row);
  return row;
}
const range = ({ start, end }) => clock(start) + '–' + clock(end);
const duration = ({ start, end }) => end - start;

function render() {
  const rawParts = segments(plan.start, plan.end, plan.blocks);
  const parts = reserveBuffers(rawParts, plan.buffer);
  const openings = parts.filter(part => !part.busy && !part.buffer);
  const fits = openings.filter(part => duration(part) >= plan.minimum);
  const openMinutes = rawParts.reduce((sum, part) => sum + (part.busy ? 0 : duration(part)), 0);
  $('total').textContent = openMinutes + ' min before buffers';
  $('usable').textContent = openings.reduce((sum, part) => sum + duration(part), 0) + ' min';
  $('longest').textContent = openings.reduce((max, part) => Math.max(max, duration(part)), 0) + ' min';
  $('track').replaceChildren(...parts.map(part => {
    const bar = document.createElement('span');
    bar.className = part.busy ? 'busy' : part.buffer ? 'buffer' : fits.includes(part) ? 'fit' : 'free';
    bar.style.flex = String(duration(part));
    return bar;
  }));
  $('ticks').replaceChildren(...[plan.start, plan.end].map(time => {
    const tick = document.createElement('span');
    tick.textContent = clock(time);
    return tick;
  }));
  $('summary').textContent = fits.length
    ? fits.length + (fits.length === 1 ? ' window fits ' : ' windows fit ') + plan.minimum + ' minutes.'
    : 'No opening fits ' + plan.minimum + ' minutes.';
  $('windows').replaceChildren();
  for (const part of openings) {
    const minutes = duration(part);
    item($('windows'), range(part), minutes + ' min' + (minutes < plan.minimum ? ' · too short' : ' · fits'));
  }
  $('blocks').replaceChildren();
  plan.blocks.forEach((entry, index) => {
    const row = item($('blocks'), entry.title, range(entry));
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + entry.title);
    remove.onclick = () => {
      plan.blocks.splice(index, 1);
      save();
      render();
      ($('blocks').querySelectorAll('button')[index] ?? block.elements.title).focus();
      feedback.textContent = 'Removed ' + entry.title + '.';
    };
    row.append(remove);
  });
}

day.addEventListener('submit', event => {
  event.preventDefault();
  const start = minutes(day.elements.start.value);
  const end = minutes(day.elements.end.value);
  if (!validRange(start, end)) {
    feedback.textContent = 'Day end must be later than its start on the same day.';
    return;
  }
  Object.assign(plan, {
    start, end, minimum: day.elements.minimum.valueAsNumber, buffer: day.elements.buffer.valueAsNumber
  });
  save();
  render();
  feedback.textContent = 'Day updated.';
});

block.addEventListener('submit', event => {
  event.preventDefault();
  const title = block.elements.title.value.trim();
  const start = minutes(block.elements.start.value);
  const end = minutes(block.elements.end.value);
  if (!title || !validRange(start, end)) {
    feedback.textContent = 'Enter a name and an end time later than the start.';
    return;
  }
  plan.blocks.push({ title, start, end });
  plan.blocks.sort((a, b) => a.start - b.start);
  save();
  render();
  block.reset();
  block.elements.title.focus();
  feedback.textContent = 'Added ' + title + '.';
});

render();
