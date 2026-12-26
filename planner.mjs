export function minutes(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export function clock(value) {
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, '0')).join(':');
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
