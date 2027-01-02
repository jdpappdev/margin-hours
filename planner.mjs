export function minutes(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export function clock(value) {
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
}

export function shiftDate(date, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(days)) return null;
  const value = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) return null;
  value.setUTCDate(value.getUTCDate() + days);
  if (!Number.isFinite(value.getTime())) return null;
  const result = value.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : null;
}

export function savedPlanDates(days, current) {
  if (!days || typeof days !== 'object' || Array.isArray(days)) return [];
  return Object.keys(days).filter(date => date !== current && shiftDate(date, 0)
    && Array.isArray(days[date]?.blocks)).sort().reverse();
}

export function shouldSeedSample(days, legacy, date, today) {
  return date === today && !legacy && !!days && typeof days === 'object'
    && !Array.isArray(days) && Object.keys(days).length === 0;
}

export function preferredDate(value, today) {
  return shiftDate(value, 0) || today;
}

export function repeatDates(start, end, weekdays) {
  if (!shiftDate(start, 0) || !shiftDate(end, 0) || start > end || !Array.isArray(weekdays)
      || !weekdays.length || weekdays.some(n => !Number.isInteger(n) || n < 0 || n > 6)) {
    return { error: 'Choose a valid date range and at least one weekday.' };
  }
  const dates = [];
  let date = start, count = 0;
  while (date && date <= end) {
    if (++count > 90) return { error: 'Choose a range of up to 90 days.' };
    if (weekdays.includes(new Date(date + 'T00:00:00Z').getUTCDay())) dates.push(date);
    date = shiftDate(date, 1);
  }
  return dates.length ? { dates } : { error: 'No selected weekdays fall in that range.' };
}

export function repeatCommitment(days, currentDate, currentPlan, block, dates) {
  const result = { ...days, [currentDate]: currentPlan };
  let added = 0, skipped = 0;
  for (const date of dates) {
    if (!shiftDate(date, 0)) return { error: 'Invalid repeat date.' };
    const plan = Object.hasOwn(result, date) ? result[date] : copyDaySettings({ blocks: [] }, currentPlan);
    if (!focusCapacity(plan)) return { error: 'Could not read the plan for ' + date + '.' };
    const merged = mergeCommitments(plan.blocks, [block]);
    result[date] = { ...plan, blocks: merged.blocks };
    added += merged.added;
    skipped += merged.skipped;
  }
  return { days: result, added, skipped };
}

export function undoRepeatedDays(current, before, after, dates) {
  const days = { ...current };
  let restored = 0, skipped = 0;
  for (const date of new Set(dates)) {
    if (JSON.stringify(current[date]) !== JSON.stringify(after[date])) { skipped++; continue; }
    if (Object.hasOwn(before, date)) days[date] = before[date];
    else delete days[date];
    restored++;
  }
  return { days, restored, skipped };
}

export function searchCommitments(days, currentDate, currentPlan, query) {
  const term = String(query ?? '').trim().toLocaleLowerCase();
  if (!term) return [];
  const plans = { ...days, [currentDate]: currentPlan };
  const matches = [];
  for (const date of Object.keys(plans).sort()) {
    if (!shiftDate(date, 0) || !Array.isArray(plans[date]?.blocks)) continue;
    plans[date].blocks.forEach((block, index) => {
      if (typeof block?.title === 'string' && (block.title.toLocaleLowerCase().includes(term) || date.includes(term))) {
        matches.push({ date, index, title: block.title, start: block.start, end: block.end });
      }
    });
  }
  return matches.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { error: 'This is not a valid JSON backup.' }; }
  if (data?.format !== 'margin-hours-backup' || data.version !== 1 || !data.days
      || typeof data.days !== 'object' || Array.isArray(data.days)) return { error: 'This is not a supported Margin Hours backup.' };
  const validTime = n => Number.isInteger(n) && n >= 0 && n < 1440;
  const validBuffer = n => Number.isInteger(n) && n >= 0 && n <= 120;
  for (const [date, plan] of Object.entries(data.days)) {
    if (!shiftDate(date, 0) || !plan || !validTime(plan.start) || !validTime(plan.end) || plan.start >= plan.end
        || !Number.isInteger(plan.minimum) || plan.minimum < 1 || plan.minimum > 1439
        || !validBuffer(plan.buffer) || !validBuffer(plan.bufferAfter)
        || (plan.notBefore != null && !validTime(plan.notBefore)) || !Array.isArray(plan.blocks)
        || !plan.blocks.every(b => b && typeof b.title === 'string' && b.title.trim().length > 0
          && b.title.length <= 70 && validTime(b.start) && validTime(b.end) && b.start < b.end)) {
      return { error: 'Invalid plan for ' + date + '. Nothing was restored.' };
    }
  }
  return { days: data.days };
}

export function restoreMissingDays(existing, incoming) {
  const days = { ...existing };
  let added = 0, skipped = 0;
  for (const [date, plan] of Object.entries(incoming)) {
    if (Object.hasOwn(days, date)) { skipped++; continue; }
    days[date] = plan;
    added++;
  }
  return { days, added, skipped };
}

export function copyDaySettings(target, source) {
  if (!focusCapacity(source)) return null;
  const buffer = value => Number.isInteger(value) && value >= 0 && value <= 120 ? value : 0;
  return {
    ...target, start: source.start, end: source.end, minimum: source.minimum,
    buffer: buffer(source.buffer), bufferAfter: buffer(source.bufferAfter ?? source.buffer),
    notBefore: Number.isInteger(source.notBefore) && source.notBefore >= 0 && source.notBefore < 1440
      ? source.notBefore : null
  };
}

export function weekDates(date) {
  if (!shiftDate(date, 0)) return [];
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  const monday = shiftDate(date, -((weekday + 6) % 7));
  return monday ? Array.from({ length: 7 }, (_, index) => shiftDate(monday, index)).filter(Boolean) : [];
}

export function focusCapacity(plan) {
  const validTime = value => Number.isInteger(value) && value >= 0 && value < 1440;
  if (!plan || !validTime(plan.start) || !validTime(plan.end) || plan.start >= plan.end
      || !Number.isInteger(plan.minimum) || plan.minimum < 1 || !Array.isArray(plan.blocks)
      || !plan.blocks.every(block => block && validTime(block.start) && validTime(block.end) && block.start < block.end)) return null;
  const buffer = value => Number.isInteger(value) && value >= 0 && value <= 120 ? value : 0;
  const parts = markEarlierGaps(reserveBuffers(segments(plan.start, plan.end, plan.blocks),
    buffer(plan.buffer), buffer(plan.bufferAfter ?? plan.buffer)), plan.notBefore);
  const openings = parts.filter(part => !part.busy && !part.buffer && !part.earlier);
  return {
    minutes: openings.reduce((sum, part) => sum + part.end - part.start, 0),
    windows: openings.filter(part => part.end - part.start >= plan.minimum).length
  };
}

export function parseCommitments(text) {
  const blocks = [];
  const lines = text.split(/\r\n?|\n/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^(\d{2}:\d{2})\s*[-–—]\s*(\d{2}:\d{2})\s+(.+)$/.exec(line);
    const start = minutes(match?.[1]);
    const end = minutes(match?.[2]);
    const title = match?.[3];
    if (!title || title.length > 70 || !(start < end)) {
      return { error: 'Line ' + (index + 1) + ': use 09:00–09:30 Meeting, with an end after the start and a name up to 70 characters.' };
    }
    blocks.push({ title, start, end });
  }
  return blocks.length ? { blocks } : { error: 'Paste at least one commitment.' };
}

export function formatCommitments(blocks) {
  return blocks.map(({ start, end, title }) => clock(start) + '–' + clock(end) + ' ' + title).join('\n');
}

export function mergeCommitments(existing, incoming) {
  const signature = block => JSON.stringify([block.start, block.end, block.title.trim().toLowerCase()]);
  const seen = new Set(existing.map(signature));
  const added = [];
  let skipped = 0;
  for (const block of incoming) {
    const key = signature(block);
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    added.push(block);
  }
  return { blocks: [...existing, ...added].sort((a, b) => a.start - b.start), added: added.length, skipped };
}

export function overlappingCommitments(blocks) {
  const sorted = blocks.map((block, index) => ({ ...block, index })).sort((a, b) => a.start - b.start);
  const conflicts = new Set();
  let latestEnd = -Infinity;
  for (const [index, block] of sorted.entries()) {
    if (block.start < latestEnd || sorted[index + 1]?.start < block.end) {
      conflicts.add(block.index);
    }
    latestEnd = Math.max(latestEnd, block.end);
  }
  return conflicts;
}

export function segments(start, end, blocks) {
  const intervals = blocks
    .map(block => ({ start: Math.max(start, block.start), end: Math.min(end, block.end) }))
    .filter(block => block.start < block.end)
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const block of intervals) {
    const last = merged.at(-1);
    if (last && block.start <= last.end) last.end = Math.max(last.end, block.end);
    else merged.push(block);
  }
  const result = [];
  let cursor = start;
  for (const block of merged) {
    if (cursor < block.start) result.push({ start: cursor, end: block.start, busy: false });
    result.push({ ...block, busy: true });
    cursor = block.end;
  }
  if (cursor < end) result.push({ start: cursor, end, busy: false });
  return result;
}

export function reserveBuffers(parts, before, after = before) {
  if (before === 0 && after === 0) return parts;
  return parts.flatMap((part, index) => {
    if (part.busy) return [part];
    const start = parts[index - 1]?.busy ? Math.min(part.end, part.start + after) : part.start;
    const end = parts[index + 1]?.busy ? Math.max(start, part.end - before) : part.end;
    if (start === end) return [{ ...part, buffer: true }];
    const pieces = [];
    if (start > part.start) pieces.push({ ...part, end: start, buffer: true });
    pieces.push({ ...part, start, end });
    if (end < part.end) pieces.push({ ...part, start: end, buffer: true });
    return pieces;
  });
}

export function nextFocusSession(openings, minimum) {
  if (!Number.isInteger(minimum) || minimum < 1) return null;
  const first = openings
    .filter(part => !part.busy && !part.buffer && part.end - part.start >= minimum)
    .reduce((earliest, part) => !earliest || part.start < earliest.start ? part : earliest, null);
  return first ? { start: first.start, end: first.start + minimum } : null;
}

export function fitSession(window, start, length, minimum) {
  if (!window || !Number.isInteger(start) || !Number.isInteger(length) || !Number.isInteger(minimum)
      || minimum < 1 || length < minimum || start < window.start || start + length > window.end) return null;
  return { start, end: start + length };
}

export function markEarlierGaps(parts, earliest) {
  if (!Number.isInteger(earliest) || earliest < 0 || earliest >= 1440) return parts;
  return parts.flatMap(part => {
    if (part.busy || part.buffer || part.start >= earliest) return [part];
    if (part.end <= earliest) return [{ ...part, earlier: true }];
    return [{ ...part, end: earliest, earlier: true }, { ...part, start: earliest }];
  });
}

export function calendarFile(blocks, date, stamp = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Choose a valid calendar date.');
  const parsed = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error('Choose a valid calendar date.');
  }
  const escape = value => value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  const day = date.replaceAll('-', '');
  const time = value => clock(value).replace(':', '') + '00';
  const created = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Margin Hours//Day Planner//EN'];
  for (const [index, block] of blocks.entries()) {
    // A stable identifier makes repeated exports of the same plan recognizable.
    let hash = 2166136261;
    for (const char of block.title + '|' + block.start + '|' + block.end + '|' + index) {
      hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
    }
    lines.push('BEGIN:VEVENT', 'UID:' + day + '-' + hash.toString(16) + '@margin-hours.local',
      'DTSTAMP:' + created, 'DTSTART:' + day + 'T' + time(block.start),
      'DTEND:' + day + 'T' + time(block.end), 'SUMMARY:' + escape(block.title), 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const encoder = new TextEncoder();
  const fold = line => {
    let result = '', size = 0;
    for (const char of line) {
      const bytes = encoder.encode(char).length;
      if (size + bytes > 75) { result += '\r\n '; size = 1; }
      result += char;
      size += bytes;
    }
    return result;
  };
  return lines.map(fold).join('\r\n') + '\r\n';
}
