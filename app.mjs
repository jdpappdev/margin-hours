import { clock, minutes, segments } from './planner.mjs';

const key = 'margin-hours-plan-v1';
const sample = {
  start: 540, end: 1020, minimum: 60,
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
        && saved.blocks.every(item => item && typeof item.title === 'string' && validRange(item.start, item.end))) return saved;
  } catch {
    $('storage').textContent = 'Browser storage could not be read.';
  }
  return structuredClone(sample);
}
const plan = load();
for (const name of ['start', 'end']) day.elements[name].value = clock(plan[name]);
day.elements.minimum.value = plan.minimum;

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

function render() {
  const parts = segments(plan.start, plan.end, plan.blocks);
  const openings = parts.filter(part => !part.busy);
  const fits = openings.filter(part => part.end - part.start >= plan.minimum);
  $('total').textContent = openings.reduce((sum, part) => sum + part.end - part.start, 0) + ' min open';
  $('track').replaceChildren(...parts.map(part => {
    const bar = document.createElement('span');
    bar.className = part.busy ? 'busy' : fits.includes(part) ? 'fit' : 'free';
    bar.style.flex = String(part.end - part.start);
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
    const minutes = part.end - part.start;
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
  Object.assign(plan, { start, end, minimum: day.elements.minimum.valueAsNumber });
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
