import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clock, minutes, segments } from './planner.mjs';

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
