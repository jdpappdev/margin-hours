export function minutes(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export function clock(value) {
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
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
