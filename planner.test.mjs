import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarFile, clock, copyDaySettings, fitSession, focusCapacity, formatCommitments, markEarlierGaps, mergeCommitments, minutes, nextFocusSession, overlappingCommitments, parseBackup, parseCommitments, preferredDate, repeatCommitment, repeatDates, reserveBuffers, restoreMissingDays, savedPlanDates, searchCommitments, segments, shiftDate, shouldSeedSample, undoRepeatedDays, weekDates } from './planner.mjs';

test('searches across saved dates using the current unsaved plan for its date', () => {
  const days = { '2027-01-01': { blocks: [{ title: 'Team sync', start: 600, end: 630 }] },
    '2027-01-02': { blocks: [{ title: 'Old', start: 600, end: 630 }] } };
  const current = { blocks: [{ title: 'Team review', start: 720, end: 750 }] };
  assert.deepEqual(searchCommitments(days, '2027-01-02', current, 'TEAM').map(m => m.title), ['Team sync', 'Team review']);
  assert.equal(searchCommitments(days, '2027-01-02', current, '2027-01-02')[0].title, 'Team review');
  assert.deepEqual(searchCommitments(days, '2027-01-02', current, ' '), []);
});

test('undoes repeat batches without overwriting days edited afterward', () => {
  const before = { '2027-01-01': { blocks: [] }, '2027-01-02': { blocks: [] } };
  const after = { '2027-01-01': { blocks: ['repeat'] }, '2027-01-02': { blocks: ['repeat'] }, '2027-01-03': { blocks: ['repeat'] } };
  const current = { ...after, '2027-01-02': { blocks: ['edited'] } };
  const result = undoRepeatedDays(current, before, after, Object.keys(after));
  assert.deepEqual(result.days, { '2027-01-01': before['2027-01-01'], '2027-01-02': current['2027-01-02'] });
  assert.equal(result.restored, 2);
  assert.equal(result.skipped, 1);
});

test('restores the selected date only when it is valid', () => {
  assert.equal(preferredDate('2027-02-01', '2027-01-02'), '2027-02-01');
  assert.equal(preferredDate('2027-02-30', '2027-01-02'), '2027-01-02');
  assert.equal(preferredDate(null, '2027-01-02'), '2027-01-02');
});

test('validates exact session boundaries and minimum duration', () => {
  const window = { start: 600, end: 720 };
  assert.deepEqual(fitSession(window, 630, 90, 60), { start: 630, end: 720 });
  assert.equal(fitSession(window, 590, 60, 60), null);
  assert.equal(fitSession(window, 690, 60, 60), null);
  assert.equal(fitSession(window, 600, 30, 60), null);
  assert.equal(fitSession(null, 600, 60, 60), null);
});

test('repeats on chosen weekdays without replacing existing plans', () => {
  const dates = repeatDates('2027-01-01', '2027-01-08', [1, 5]);
  assert.deepEqual(dates.dates, ['2027-01-01', '2027-01-04', '2027-01-08']);
  assert.ok(repeatDates('2027-01-01', '2027-05-01', [1]).error);
  assert.ok(repeatDates('2027-01-02', '2027-01-02', [1]).error);
  const block = { title: 'Sync', start: 600, end: 630 };
  const plan = { start: 540, end: 1020, minimum: 60, buffer: 5, bufferAfter: 10, blocks: [block] };
  const result = repeatCommitment({ '2027-01-04': { ...plan, blocks: [{ title: 'Lunch', start: 720, end: 750 }] } },
    '2027-01-01', plan, block, dates.dates);
  assert.equal(result.added, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.days['2027-01-04'].blocks.length, 2);
  assert.deepEqual(result.days['2027-01-08'].blocks, [block]);
  assert.equal(plan.blocks.length, 1);
});

test('shows sample commitments only for a new workspace on today', () => {
  assert.equal(shouldSeedSample({}, null, '2027-01-02', '2027-01-02'), true);
  assert.equal(shouldSeedSample({ '2027-01-01': { blocks: [] } }, null, '2027-01-02', '2027-01-02'), false);
  assert.equal(shouldSeedSample({}, '{}', '2027-01-02', '2027-01-02'), false);
  assert.equal(shouldSeedSample({}, null, '2027-01-03', '2027-01-02'), false);
});

test('copies day settings without replacing commitments', () => {
  const target = { start: 540, end: 1020, minimum: 60, blocks: [{ title: 'Lunch', start: 720, end: 750 }] };
  const source = { start: 480, end: 960, minimum: 45, buffer: 5, bufferAfter: 10, notBefore: 600, blocks: [] };
  const result = copyDaySettings(target, source);
  assert.deepEqual(result, { ...target, start: 480, end: 960, minimum: 45, buffer: 5, bufferAfter: 10, notBefore: 600 });
  assert.equal(target.start, 540);
  assert.equal(copyDaySettings(target, null), null);
});

test('validates backups atomically and restores only missing dates', () => {
  const plan = { start: 540, end: 1020, minimum: 60, buffer: 10, bufferAfter: 5,
    blocks: [{ title: 'Meeting', start: 600, end: 630 }] };
  const backup = days => JSON.stringify({ format: 'margin-hours-backup', version: 1, days });
  const parsed = parseBackup(backup({ '2027-01-01': plan, '2027-01-02': plan }));
  assert.equal(parsed.days['2027-01-01'].blocks[0].title, 'Meeting');
  const restored = restoreMissingDays({ '2027-01-01': { original: true } }, parsed.days);
  assert.equal(restored.added, 1);
  assert.equal(restored.skipped, 1);
  assert.deepEqual(restored.days['2027-01-01'], { original: true });
  assert.ok(parseBackup(backup({ '2027-01-01': plan, '2027-02-30': plan })).error);
  assert.ok(parseBackup('{').error);
});

test('summarizes focus capacity and lists Monday through Sunday across years', () => {
  assert.deepEqual(weekDates('2027-01-01'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
    '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(focusCapacity({ start: 540, end: 720, minimum: 30, buffer: 10, bufferAfter: 10,
    notBefore: 570, blocks: [{ start: 600, end: 660 }] }), { minutes: 70, windows: 1 });
  assert.equal(focusCapacity(null), null);
  assert.deepEqual(weekDates('invalid'), []);
});

test('clips focus suggestions at the earliest allowed start without changing commitments', () => {
  const parts = [{ start: 540, end: 600, busy: false }, { start: 600, end: 630, busy: true },
    { start: 630, end: 720, busy: false }];
  assert.deepEqual(markEarlierGaps(parts, 660), [parts[0], parts[1],
    { start: 630, end: 660, busy: false, earlier: true }, { start: 660, end: 720, busy: false }]
    .map((part, index) => index === 0 ? { ...part, earlier: true } : part));
  assert.equal(markEarlierGaps(parts, null), parts);
  assert.equal(parts[0].earlier, undefined);
});

test('lists other saved days newest first and ignores invalid entries', () => {
  assert.deepEqual(savedPlanDates({ '2027-01-01': { blocks: [] }, '2027-01-03': { blocks: [] },
    '2027-01-02': { blocks: [] }, invalid: { blocks: [] }, '2027-02-30': { blocks: [] } }, '2027-01-02'),
  ['2027-01-03', '2027-01-01']);
  assert.deepEqual(savedPlanDates(null, '2027-01-02'), []);
});

test('moves between calendar days across month and leap-year boundaries', () => {
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate('2028-03-01', -1), '2028-02-29');
  assert.equal(shiftDate('2027-02-29', 1), null);
  assert.equal(shiftDate('', 1), null);
});

test('exported commitments can be pasted back with their names and times intact', () => {
  const blocks = [
    { start: 0, end: 30, title: 'Read – capítulos 1–2' },
    { start: 1330, end: 1439, title: 'Wrap up' }
  ];
  assert.deepEqual(parseCommitments(formatCommitments(blocks) + '\n'), { blocks });
  assert.equal(formatCommitments([]), '');
});

test('imports skip exact time and name duplicates, including repeats within a batch', () => {
  const existing = [{ title: 'Lunch', start: 720, end: 750 }];
  const incoming = [
    { title: ' lunch ', start: 720, end: 750 },
    { title: 'Lunch', start: 750, end: 780 },
    { title: 'LUNCH', start: 750, end: 780 }
  ];
  const result = mergeCommitments(existing, incoming);
  assert.equal(result.added, 1);
  assert.equal(result.skipped, 2);
  assert.equal(result.blocks.length, 2);
  assert.equal(existing.length, 1);
});

test('flags nested and simultaneous commitments but allows back-to-back bookings', () => {
  const blocks = [
    { start: 120, end: 140 }, { start: 60, end: 120 }, { start: 70, end: 80 },
    { start: 90, end: 100 }, { start: 90, end: 100 }, { start: 145, end: 150 }
  ];
  assert.deepEqual(overlappingCommitments(blocks), new Set([1, 2, 3, 4]));
  assert.equal(overlappingCommitments([]).size, 0);
});

test('parses pasted lines with blank rows and different dash characters', () => {
  assert.deepEqual(parseCommitments('09:30–10:15 Team sync\r\n\r\n12:00 - 12:45 Lunch'), {
    blocks: [{ start: 570, end: 615, title: 'Team sync' }, { start: 720, end: 765, title: 'Lunch' }]
  });
});

test('reports the original line number and rejects the entire invalid batch', () => {
  for (const invalid of ['16:00-15:00 Backwards', '24:00-24:30 Late', '12:00-12:30 ' + 'x'.repeat(71)]) {
    const result = parseCommitments('09:30–10:15 Team sync\n\n' + invalid);
    assert.match(result.error, /^Line 3:/);
    assert.equal(result.blocks, undefined);
  }
});

test('merges overlapping and adjacent commitments and clips them to the day', () => {
  assert.deepEqual(segments(60, 180, [
    { start: 20, end: 80 }, { start: 70, end: 90 },
    { start: 90, end: 100 }, { start: 160, end: 200 }, { start: 210, end: 220 }
  ]), [
    { start: 60, end: 100, busy: true },
    { start: 100, end: 160, busy: false },
    { start: 160, end: 180, busy: true }
  ]);
});

test('handles fully free and fully booked days', () => {
  assert.deepEqual(segments(60, 120, []), [{ start: 60, end: 120, busy: false }]);
  assert.deepEqual(segments(60, 120, [{ start: 60, end: 120 }]), [{ start: 60, end: 120, busy: true }]);
});

test('parses valid clock times and rejects out of range values', () => {
  assert.equal(minutes('09:15'), 555);
  assert.equal(clock(555), '09:15');
  assert.equal(minutes('24:00'), NaN);
});

test('reserves time next to commitments while leaving day boundaries open', () => {
  const parts = segments(540, 720, [{ start: 600, end: 660 }]);
  assert.deepEqual(reserveBuffers(parts, 10), [
    { start: 540, end: 590, busy: false },
    { start: 590, end: 600, busy: false, buffer: true },
    { start: 600, end: 660, busy: true },
    { start: 660, end: 670, busy: false, buffer: true },
    { start: 670, end: 720, busy: false }
  ]);
  assert.deepEqual(reserveBuffers(parts, 0), parts);
});

test('overlapping buffers consume a short gap once', () => {
  const parts = segments(540, 720, [{ start: 540, end: 600 }, { start: 615, end: 720 }]);
  assert.deepEqual(reserveBuffers(parts, 10), [
    { start: 540, end: 600, busy: true },
    { start: 600, end: 615, busy: false, buffer: true },
    { start: 615, end: 720, busy: true }
  ]);
});

test('reserves preparation and recovery independently', () => {
  const parts = segments(540, 720, [{ start: 600, end: 660 }]);
  assert.deepEqual(reserveBuffers(parts, 5, 20), [
    { start: 540, end: 595, busy: false },
    { start: 595, end: 600, busy: false, buffer: true },
    { start: 600, end: 660, busy: true },
    { start: 660, end: 680, busy: false, buffer: true },
    { start: 680, end: 720, busy: false }
  ]);
  assert.deepEqual(reserveBuffers(parts, 0, 0), parts);
});

test('suggests the earliest full focus session within usable time', () => {
  const openings = [
    { start: 780, end: 870, busy: false },
    { start: 540, end: 560, busy: false },
    { start: 560, end: 570, busy: false, buffer: true },
    { start: 600, end: 660, busy: false }
  ];
  assert.deepEqual(nextFocusSession(openings, 60), { start: 600, end: 660 });
  assert.equal(nextFocusSession(openings, 91), null);
  assert.equal(nextFocusSession(openings, 0), null);
  assert.equal(nextFocusSession([], 30), null);
});

test('exports dated calendar events with escaped text and stable identifiers', () => {
  const blocks = [{ title: 'Review, plan; notes', start: 540, end: 600 }];
  const stamp = new Date('2026-12-31T01:00:00Z');
  const file = calendarFile(blocks, '2027-01-02', stamp);
  assert.match(file, /DTSTART:20270102T090000\r\nDTEND:20270102T100000/);
  assert.ok(file.includes('SUMMARY:Review\\, plan\\; notes'));
  assert.equal(file, calendarFile(blocks, '2027-01-02', stamp));
  assert.throws(() => calendarFile(blocks, '2027-02-30', stamp));
});

test('folds long calendar lines at UTF-8 byte boundaries', () => {
  const file = calendarFile([{ title: 'é'.repeat(70), start: 0, end: 30 }], '2027-01-02');
  assert.ok(file.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  assert.ok(file.replace(/\r\n /g, '').includes('SUMMARY:' + 'é'.repeat(70)));
});
