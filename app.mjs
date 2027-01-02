import { calendarFile, clock, copyDaySettings, fitSession, focusCapacity, formatCommitments, markEarlierGaps, mergeCommitments, minutes, nextFocusSession, overlappingCommitments, parseBackup, parseCommitments, preferredDate, repeatCommitment, repeatDates, reserveBuffers, restoreMissingDays, savedPlanDates, searchCommitments, segments, shiftDate, shouldSeedSample, undoRepeatedDays, weekDates } from './planner.mjs';

const key = 'margin-hours-plan-v1';
const datedKey = 'margin-hours-days-v2';
const selectedKey = 'margin-hours-selected-date-v1';
const localDate = (value = new Date()) => value.getFullYear() + '-' + String(value.getMonth() + 1).padStart(2, '0') + '-' + String(value.getDate()).padStart(2, '0');
const todayDate = localDate();
let selectedDate = todayDate;
try { selectedDate = preferredDate(localStorage.getItem(selectedKey), todayDate); } catch { /* Storage unavailable. */ }
const sample = {
  start: 540, end: 1020, minimum: 60, buffer: 10, bufferAfter: 10,
  blocks: [{ title: 'Team sync', start: 570, end: 615 }, { title: 'Lunch', start: 720, end: 765 }, { title: 'Project review', start: 870, end: 930 }]
};
const $ = id => document.getElementById(id);
const day = $('day');
const block = $('block');
const paste = $('paste');
const downloadSchedule = $('download-schedule');
const feedback = $('feedback');
let editing = null;
let lastRemoved = null;
let repeatEntry = null;
let lastRepeat = null;
const undoRemove = $('undo-remove');
const undoStatus = $('undo-status');
function validRange(start, end) {
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end < 1440;
}
function load(date = selectedDate) {
  let seed = date === todayDate;
  try {
    const days = JSON.parse(localStorage.getItem(datedKey) || '{}');
    const legacy = localStorage.getItem(key);
    seed = shouldSeedSample(days, legacy, date, todayDate);
    const saved = days[date] ?? (date === todayDate && Object.keys(days).length === 0 ? JSON.parse(legacy) : null);
    if (saved && validRange(saved.start, saved.end) && Number.isInteger(saved.minimum)
        && saved.minimum >= 1 && saved.minimum <= 1439 && Array.isArray(saved.blocks)
        && saved.blocks.every(item => item && typeof item.title === 'string' && validRange(item.start, item.end))) {
      const buffer = Number.isInteger(saved.buffer) && saved.buffer >= 0 && saved.buffer <= 120
        ? saved.buffer : 0;
      const bufferAfter = Number.isInteger(saved.bufferAfter) && saved.bufferAfter >= 0 && saved.bufferAfter <= 120
        ? saved.bufferAfter : buffer;
      const notBefore = Number.isInteger(saved.notBefore) && saved.notBefore >= 0 && saved.notBefore < 1440 ? saved.notBefore : null;
      return { ...saved, buffer, bufferAfter, notBefore };
    }
  } catch {
    $('storage').textContent = 'Browser storage could not be read.';
  }
  return seed ? structuredClone(sample) : { ...structuredClone(sample), blocks: [] };
}
let plan = load();
function fillDay() {
  for (const name of ['start', 'end']) day.elements[name].value = clock(plan[name]);
  day.elements.minimum.value = plan.minimum;
  day.elements.buffer.value = plan.buffer;
  day.elements.bufferAfter.value = plan.bufferAfter;
  day.elements.notBefore.value = plan.notBefore == null ? '' : clock(plan.notBefore);
  $('plan-date').value = selectedDate;
}
fillDay();

function save() {
  try {
    const days = JSON.parse(localStorage.getItem(datedKey) || '{}');
    days[selectedDate] = plan;
    localStorage.setItem(datedKey, JSON.stringify(days));
    $('storage').textContent = 'Saved in this browser.';
  } catch {
    $('storage').textContent = 'Browser storage is unavailable. Changes last until you close or reload this page.';
  }
}

function refreshSavedDays() {
  const select = $('copy-day');
  let dates = [];
  try {
    dates = savedPlanDates(JSON.parse(localStorage.getItem(datedKey) || '{}'), selectedDate);
  } catch { /* Storage may be unavailable. */ }
  const previous = select.value;
  select.replaceChildren();
  for (const date of dates) select.add(new Option(date, date));
  if (!dates.length) select.add(new Option('No other saved days', ''));
  if (dates.includes(previous)) select.value = previous;
  $('copy-day-button').disabled = !dates.length;
  $('copy-settings').disabled = !dates.length;
}

function renderWeek() {
  let days = {};
  try { days = JSON.parse(localStorage.getItem(datedKey) || '{}') || {}; } catch { /* Storage unavailable. */ }
  const list = $('week-days');
  list.replaceChildren();
  for (const date of weekDates(selectedDate)) {
    const capacity = focusCapacity(date === selectedDate ? plan : days[date]);
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = new Date(date + 'T12:00:00Z').toLocaleDateString(undefined,
      { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    if (date === selectedDate) button.setAttribute('aria-current', 'date');
    button.onclick = () => { changeDate(date); $('plan-date').focus(); };
    const detail = document.createElement('small');
    detail.textContent = capacity ? capacity.minutes + ' min available · ' + capacity.windows + ' fitting windows' : 'No saved plan';
    row.append(button, detail);
    list.append(row);
  }
}

function renderSearch() {
  const query = $('commitment-search').value.trim();
  const list = $('search-results');
  list.replaceChildren();
  if (!query) { $('search-status').textContent = ''; return; }
  let days = {};
  try { days = JSON.parse(localStorage.getItem(datedKey) || '{}') || {}; } catch { /* Search the current day. */ }
  const matches = searchCommitments(days, selectedDate, plan, query);
  $('search-status').textContent = matches.length + (matches.length === 1 ? ' match.' : ' matches.')
    + (matches.length > 100 ? ' Showing the first 100.' : '');
  for (const match of matches.slice(0, 100)) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = match.title;
    button.setAttribute('aria-label', 'Open ' + match.title + ' on ' + match.date);
    button.onclick = () => {
      changeDate(match.date);
      $('blocks').querySelectorAll('.edit')[match.index]?.focus();
    };
    const detail = document.createElement('small');
    detail.textContent = match.date + ' · ' + range(match);
    row.append(button, detail);
    list.append(row);
  }
}

$('commitment-search').addEventListener('input', renderSearch);

$('copy-day-button').onclick = () => {
  const date = $('copy-day').value;
  if (!date || date === selectedDate) return;
  const source = load(date);
  $('copy-day-feedback').textContent = source.blocks.length
    ? addCommitments(source.blocks)
    : 'That day has no commitments to copy.';
};

$('copy-settings').onclick = () => {
  const date = $('copy-day').value;
  if (!date || date === selectedDate) return;
  const updated = copyDaySettings(plan, load(date));
  if (!updated) {
    $('copy-day-feedback').textContent = 'Could not read settings for that day.';
    return;
  }
  plan = updated;
  fillDay();
  save();
  render();
  $('copy-day-feedback').textContent = 'Copied settings from ' + date + '. Commitments were kept.';
};

function changeDate(date) {
  if (!date || !shiftDate(date, 0)) {
    $('plan-date').value = selectedDate;
    return;
  }
  if (date === selectedDate) return;
  save();
  selectedDate = date;
  try { localStorage.setItem(selectedKey, date); } catch { /* The date still works in this tab. */ }
  plan = load(date);
  lastRemoved = null;
  undoRemove.hidden = true;
  undoStatus.textContent = '';
  resetBlockForm();
  repeatEntry = null;
  $('repeat-panel').hidden = true;
  $('repeat-panel').open = false;
  paste.reset();
  feedback.textContent = '';
  fillDay();
  calendarDate.value = selectedDate;
  render();
  $('date-feedback').textContent = 'Showing ' + date + '.';
}
$('plan-date').addEventListener('change', event => changeDate(event.target.value));
$('previous-day').onclick = () => changeDate(shiftDate(selectedDate, -1));
$('next-day').onclick = () => changeDate(shiftDate(selectedDate, 1));
$('today').onclick = () => changeDate(localDate());

function openRepeat(entry) {
  repeatEntry = entry;
  const panel = $('repeat-panel');
  const form = $('repeat-form');
  form.reset();
  $('repeat-name').textContent = entry.title + ' · ' + range(entry);
  form.elements.start.value = shiftDate(selectedDate, 1) || selectedDate;
  form.elements.end.value = shiftDate(selectedDate, 28) || selectedDate;
  const weekday = new Date(selectedDate + 'T00:00:00Z').getUTCDay();
  for (const input of form.querySelectorAll('[name="weekday"]')) input.checked = Number(input.value) === weekday;
  $('repeat-feedback').textContent = '';
  panel.hidden = false;
  panel.open = true;
  form.elements.start.focus();
}

$('repeat-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!repeatEntry) return;
  const form = event.currentTarget;
  const weekdays = [...form.querySelectorAll('[name="weekday"]:checked')].map(input => Number(input.value));
  const result = repeatDates(form.elements.start.value, form.elements.end.value, weekdays);
  const status = $('repeat-feedback');
  if (result.error) { status.textContent = result.error; return; }
  try {
    const days = JSON.parse(localStorage.getItem(datedKey) || '{}');
    const before = structuredClone({ ...days, [selectedDate]: plan });
    const repeated = repeatCommitment(days, selectedDate, plan, repeatEntry, result.dates);
    if (repeated.error) throw new Error(repeated.error);
    localStorage.setItem(datedKey, JSON.stringify(repeated.days));
    if (repeated.added) {
      const changed = result.dates.filter(date => JSON.stringify(before[date]) !== JSON.stringify(repeated.days[date]));
      lastRepeat = { before, after: structuredClone(repeated.days), dates: changed };
      $('undo-repeat').hidden = false;
      $('undo-repeat-feedback').textContent = '';
    }
    plan = repeated.days[selectedDate];
    render();
    status.textContent = 'Added ' + repeated.added + ' commitments. Skipped ' + repeated.skipped + ' duplicates.';
  } catch (error) {
    status.textContent = error.message || 'Could not save repeats.';
  }
});

$('undo-repeat').onclick = () => {
  if (!lastRepeat) return;
  const status = $('undo-repeat-feedback');
  try {
    const days = JSON.parse(localStorage.getItem(datedKey) || '{}');
    const result = undoRepeatedDays(days, lastRepeat.before, lastRepeat.after, lastRepeat.dates);
    localStorage.setItem(datedKey, JSON.stringify(result.days));
    plan = result.days[selectedDate] ?? load(selectedDate);
    resetBlockForm();
    repeatEntry = null;
    $('repeat-panel').hidden = true;
    $('repeat-panel').open = false;
    fillDay();
    lastRepeat = null;
    $('undo-repeat').hidden = true;
    render();
    status.textContent = 'Restored ' + result.restored + ' days. Skipped ' + result.skipped + ' changed days.';
    $('plan-date').focus();
  } catch (error) {
    status.textContent = error.message || 'Could not undo the repeat batch.';
  }
};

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
const copyButton = $('copy-windows');
const matchingOnly = $('matching-only');
let matchingWindows = '';
let nextSession = null;
let fittingWindows = [];
const exactForm = $('exact-session');

function updateExactStart() {
  const window = fittingWindows[Number(exactForm.elements.window.value)];
  const start = exactForm.elements.start;
  const length = exactForm.elements.duration;
  if (!window) {
    start.value = '';
    length.value = '';
    return;
  }
  start.min = clock(window.start);
  start.max = clock(window.end - plan.minimum);
  start.value = clock(window.start);
  length.min = plan.minimum;
  length.max = window.end - window.start;
  length.value = plan.minimum;
}

exactForm.elements.window.addEventListener('change', updateExactStart);
exactForm.addEventListener('submit', event => {
  event.preventDefault();
  const window = fittingWindows[Number(exactForm.elements.window.value)];
  const session = fitSession(window, minutes(exactForm.elements.start.value),
    exactForm.elements.duration.valueAsNumber, plan.minimum);
  if (!session) {
    $('exact-feedback').textContent = 'Choose a start and duration that fit within the selected window.';
    return;
  }
  reserveSession(session);
  $('exact-feedback').textContent = 'Reserved ' + range(session) + '.';
});

function reserveSession(session) {
  if (!session) return;
  const entry = { title: $('session-name').value.trim() || 'Focus session', ...session };
  plan.blocks.push(entry);
  plan.blocks.sort((a, b) => a.start - b.start);
  save();
  render();
  $('session-feedback').textContent = 'Reserved ' + range(entry) + '. Edit or remove it under fixed commitments.';
}

$('reserve-session').onclick = () => reserveSession(nextSession);

function filterWindows() {
  for (const row of $('windows').querySelectorAll('.short-window')) {
    row.hidden = matchingOnly.checked;
  }
}

matchingOnly.addEventListener('change', filterWindows);

copyButton.onclick = async () => {
  const text = matchingWindows;
  try {
    await navigator.clipboard.writeText(text);
    if (text === matchingWindows) $('copy-feedback').textContent = 'Matching windows copied.';
  } catch {
    if (text !== matchingWindows) return;
    $('copy-feedback').textContent = 'Copy the selected text using your device’s copy command.';
    $('copy-fallback').hidden = false;
    const field = $('copy-text');
    field.value = text;
    field.focus();
    field.select();
  }
};

function resetBlockForm() {
  editing = null;
  block.reset();
  $('save-block').textContent = 'Add commitment';
  $('cancel-edit').hidden = true;
}

undoRemove.onclick = () => {
  if (!lastRemoved) return;
  const entry = lastRemoved;
  plan.blocks.splice(Math.min(entry.index, plan.blocks.length), 0, entry.block);
  plan.blocks.sort((a, b) => a.start - b.start);
  lastRemoved = null;
  undoRemove.hidden = true;
  save();
  render();
  const index = plan.blocks.indexOf(entry.block);
  $('blocks').querySelectorAll('.edit')[index]?.focus();
  undoStatus.textContent = 'Restored ' + entry.block.title + '.';
};

$('cancel-edit').onclick = () => {
  const index = plan.blocks.indexOf(editing);
  resetBlockForm();
  $('blocks').querySelectorAll('.edit')[index]?.focus();
  feedback.textContent = 'Edit canceled.';
};

function downloadFile(content, type, filename) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('backup-download').onclick = () => {
  try {
    const days = JSON.parse(localStorage.getItem(datedKey) || '{}');
    days[selectedDate] = plan;
    downloadFile(JSON.stringify({ format: 'margin-hours-backup', version: 1, days }, null, 2),
      'application/json', 'margin-hours-backup-' + selectedDate + '.json');
    $('backup-feedback').textContent = 'Backup prepared.';
  } catch {
    $('backup-feedback').textContent = 'Could not read saved days for backup.';
  }
};

$('backup-import').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  const status = $('backup-feedback');
  input.disabled = true;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('Choose a backup smaller than 5 MB.');
    const parsed = parseBackup(await file.text());
    if (parsed.error) throw new Error(parsed.error);
    const days = JSON.parse(localStorage.getItem(datedKey) || '{}');
    days[selectedDate] = plan;
    const result = restoreMissingDays(days, parsed.days);
    localStorage.setItem(datedKey, JSON.stringify(result.days));
    render();
    status.textContent = 'Restored ' + result.added + ' days. Kept ' + result.skipped + ' existing dates unchanged.';
  } catch (error) {
    status.textContent = error.message || 'Could not restore the backup.';
  } finally {
    input.value = '';
    input.disabled = false;
  }
});

downloadSchedule.onclick = () => {
  downloadFile(formatCommitments(plan.blocks) + '\n', 'text/plain;charset=utf-8', 'margin-hours-commitments.txt');
};

const calendarDate = $('calendar-date');
calendarDate.value = selectedDate;
$('download-calendar').onclick = () => {
  try {
    const content = calendarFile(plan.blocks, calendarDate.value);
    downloadFile(content, 'text/calendar;charset=utf-8', 'margin-hours-' + calendarDate.value + '.ics');
    $('calendar-feedback').textContent = 'Calendar file prepared for ' + calendarDate.value + '.';
  } catch (error) {
    $('calendar-feedback').textContent = error.message;
    calendarDate.focus();
  }
};

function render() {
  refreshSavedDays();
  renderWeek();
  renderSearch();
  downloadSchedule.disabled = plan.blocks.length === 0;
  $('download-calendar').disabled = plan.blocks.length === 0;
  const rawParts = segments(plan.start, plan.end, plan.blocks);
  const parts = markEarlierGaps(reserveBuffers(rawParts, plan.buffer, plan.bufferAfter), plan.notBefore);
  const openings = parts.filter(part => !part.busy && !part.buffer && !part.earlier);
  $('earlier-legend').hidden = !parts.some(part => part.earlier);
  const fits = openings.filter(part => duration(part) >= plan.minimum);
  fittingWindows = fits;
  const windowSelect = exactForm.elements.window;
  windowSelect.replaceChildren();
  fits.forEach((part, index) => windowSelect.add(new Option(range(part), String(index))));
  $('reserve-exact').disabled = !fits.length;
  windowSelect.disabled = !fits.length;
  $('exact-feedback').textContent = fits.length ? '' : 'No fitting windows are available.';
  updateExactStart();
  nextSession = nextFocusSession(openings, plan.minimum);
  $('next-session-time').textContent = nextSession
    ? range(nextSession) + ' · ' + duration(nextSession) + ' min'
    : 'No window is long enough for your session.';
  $('reserve-session').disabled = !nextSession;
  $('session-feedback').textContent = '';
  matchingWindows = fits.map(part => range(part) + ' (' + duration(part) + ' min)').join('\n');
  copyButton.disabled = fits.length === 0;
  $('copy-feedback').textContent = '';
  $('copy-fallback').hidden = true;
  const openMinutes = rawParts.reduce((sum, part) => sum + (part.busy ? 0 : duration(part)), 0);
  $('total').textContent = openMinutes + ' min before buffers';
  $('usable').textContent = openings.reduce((sum, part) => sum + duration(part), 0) + ' min';
  $('longest').textContent = openings.reduce((max, part) => Math.max(max, duration(part)), 0) + ' min';
  $('track').replaceChildren(...parts.map(part => {
    const bar = document.createElement('span');
    bar.className = part.busy ? 'busy' : part.buffer ? 'buffer' : part.earlier ? 'earlier' : fits.includes(part) ? 'fit' : 'free';
    if (part.earlier) bar.title = 'Before earliest focus start';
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
    const isShort = minutes < plan.minimum;
    const row = item($('windows'), range(part), minutes + ' min' + (isShort ? ' · too short' : ' · fits'));
    row.classList.toggle('short-window', isShort);
    if (!isShort) {
      const reserve = document.createElement('button');
      reserve.type = 'button';
      reserve.className = 'secondary reserve-window';
      reserve.textContent = 'Reserve';
      reserve.setAttribute('aria-label', 'Reserve ' + range(part));
      reserve.onclick = () => reserveSession({ start: part.start, end: part.start + plan.minimum });
      row.append(reserve);
    }
  }
  filterWindows();
  $('blocks').replaceChildren();
  const conflicts = overlappingCommitments(plan.blocks);
  $('overlap-status').textContent = conflicts.size
    ? conflicts.size + ' commitments overlap. Check the marked times.'
    : '';
  plan.blocks.forEach((entry, index) => {
    const row = item($('blocks'), entry.title, range(entry));
    if (conflicts.has(index)) row.classList.add('has-overlap');
    const actions = document.createElement('div');
    actions.className = 'block-actions';
    const edit = document.createElement('button');
    edit.className = 'remove edit';
    edit.textContent = 'Edit';
    edit.setAttribute('aria-label', 'Edit ' + entry.title);
    edit.onclick = () => {
      editing = entry;
      block.elements.title.value = entry.title;
      block.elements.start.value = clock(entry.start);
      block.elements.end.value = clock(entry.end);
      $('save-block').textContent = 'Save changes';
      $('cancel-edit').hidden = false;
      block.elements.title.focus();
      feedback.textContent = 'Editing ' + entry.title + '.';
    };
    const remove = document.createElement('button');
    remove.className = 'remove';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + entry.title);
    remove.onclick = () => {
      if (entry === editing) resetBlockForm();
      if (entry === repeatEntry) {
        repeatEntry = null;
        $('repeat-panel').hidden = true;
        $('repeat-panel').open = false;
      }
      plan.blocks.splice(index, 1);
      lastRemoved = { block: entry, index };
      save();
      render();
      feedback.textContent = '';
      undoStatus.textContent = 'Removed ' + entry.title + '.';
      undoRemove.hidden = false;
      undoRemove.focus();
    };
    const repeat = document.createElement('button');
    repeat.type = 'button';
    repeat.className = 'remove';
    repeat.textContent = 'Repeat';
    repeat.setAttribute('aria-label', 'Repeat ' + entry.title);
    repeat.onclick = () => openRepeat(entry);
    actions.append(edit, repeat, remove);
    row.append(actions);
    if (conflicts.has(index)) {
      const warning = document.createElement('small');
      warning.className = 'overlap-badge';
      warning.textContent = 'Overlaps another commitment';
      row.append(warning);
    }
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
    start, end, minimum: day.elements.minimum.valueAsNumber,
    buffer: day.elements.buffer.valueAsNumber, bufferAfter: day.elements.bufferAfter.valueAsNumber,
    notBefore: day.elements.notBefore.value ? minutes(day.elements.notBefore.value) : null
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
  const wasEditing = editing !== null;
  const entry = editing ?? { title, start, end };
  if (wasEditing) Object.assign(entry, { title, start, end });
  else plan.blocks.push(entry);
  plan.blocks.sort((a, b) => a.start - b.start);
  save();
  render();
  resetBlockForm();
  const target = wasEditing ? $('blocks').querySelectorAll('.edit')[plan.blocks.indexOf(entry)] : block.elements.title;
  target.focus();
  feedback.textContent = (wasEditing ? 'Updated ' : 'Added ') + title + '.';
});

function addCommitments(blocks) {
  const result = mergeCommitments(plan.blocks, blocks);
  plan.blocks = result.blocks;
  save();
  render();
  const count = result.added;
  return 'Added ' + count + (count === 1 ? ' commitment.' : ' commitments.')
    + (result.skipped ? ' Skipped ' + result.skipped + ' duplicate' + (result.skipped === 1 ? '.' : 's.') : '');
}

$('import-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  const status = $('file-feedback');
  if (!file) return;
  status.textContent = '';
  input.disabled = true;
  try {
    if (file.size > 1024 * 1024) throw new Error('Choose a text file smaller than 1 MB.');
    const result = parseCommitments((await file.text()).replace(/^\uFEFF/, ''));
    if (result.error) throw new Error(result.error);
    status.textContent = addCommitments(result.blocks);
  } catch (error) {
    status.textContent = error.message || 'The file could not be read.';
  } finally {
    input.value = '';
    input.disabled = false;
  }
});

paste.addEventListener('submit', event => {
  event.preventDefault();
  const input = paste.elements.schedule;
  const result = parseCommitments(input.value);
  const status = $('paste-feedback');
  if (result.error) {
    input.setAttribute('aria-invalid', 'true');
    status.textContent = result.error;
    input.focus();
    return;
  }
  status.textContent = addCommitments(result.blocks);
  paste.reset();
  input.removeAttribute('aria-invalid');
});

paste.elements.schedule.addEventListener('input', () => {
  paste.elements.schedule.removeAttribute('aria-invalid');
  $('paste-feedback').textContent = '';
});

render();
