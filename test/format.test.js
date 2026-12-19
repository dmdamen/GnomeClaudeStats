import {describe, it, expect} from './harness.js';
import {severity, formatDuration, formatResetTime, panelLabel} from '../lib/format.js';

describe('severity', () => {
    const t = {warn: 80, crit: 95};
    it('is normal below warn', () => expect(severity(79.9, t)).toBe('normal'));
    it('is warn at the warn threshold', () => expect(severity(80, t)).toBe('warn'));
    it('is crit at the crit threshold', () => expect(severity(95, t)).toBe('crit'));
    it('is crit above 100', () => expect(severity(120, t)).toBe('crit'));
    it('is unknown for null', () => expect(severity(null, t)).toBe('unknown'));
    it('is unknown for undefined', () => expect(severity(undefined, t)).toBe('unknown'));
});

describe('formatDuration', () => {
    it('shows days and hours', () => expect(formatDuration((3 * 24 + 5) * 3600e3 + 59e3)).toBe('3d 5h'));
    it('shows hours and minutes', () => expect(formatDuration(2 * 3600e3 + 14 * 60e3 + 30e3)).toBe('2h 14m'));
    it('shows whole hours without minutes', () => expect(formatDuration(2 * 3600e3)).toBe('2h'));
    it('shows minutes only', () => expect(formatDuration(5 * 60e3)).toBe('5m'));
    it('shows <1m for under a minute', () => expect(formatDuration(30e3)).toBe('<1m'));
    it('shows now for zero or negative', () => {
        expect(formatDuration(-5)).toBe('now');
        expect(formatDuration(0)).toBe('now');
    });
    it('shows 1m at exactly a minute', () => expect(formatDuration(60e3)).toBe('1m'));
    it('shows compact form', () => expect(formatDuration(2 * 3600e3 + 14 * 60e3, {compact: true})).toBe('2h'));
    it('compact days', () => expect(formatDuration(3 * 24 * 3600e3 + 3600e3, {compact: true})).toBe('3d'));
    it('compact minutes', () => expect(formatDuration(14 * 60e3, {compact: true})).toBe('14m'));
});

describe('formatResetTime', () => {
    // GLib uses TZ; the container runs in UTC.
    const now = new Date('2026-11-11T10:00:00Z');
    it('shows only time when reset is today', () =>
        expect(formatResetTime(new Date('2026-11-11T13:00:00Z'), now)).toBe('13:00'));
    it('shows weekday and time when within a week', () =>
        expect(formatResetTime(new Date('2026-11-15T01:00:00Z'), now)).toBe('Sun 01:00'));
    it('shows the date for the same day next year', () =>
        expect(formatResetTime(new Date('2027-11-11T13:00:00Z'), now)).toBe('11 Nov 13:00'));
    it('shows the date at exactly a week', () =>
        expect(formatResetTime(new Date('2026-11-18T10:00:00Z'), now)).toBe('18 Nov 10:00'));
    it('shows date when further out', () =>
        expect(formatResetTime(new Date('2026-12-01T09:30:00Z'), now)).toBe('1 Dec 09:30'));
});

describe('panelLabel', () => {
    const now = new Date('2026-11-11T10:00:00Z');
    const resetsAt = new Date('2026-11-11T12:14:00Z');
    it('rounds the percentage', () => expect(panelLabel({percent: 12.6, resetsAt}, {now})).toBe('13%'));
    it('adds a countdown when requested', () =>
        expect(panelLabel({percent: 13, resetsAt}, {now, countdown: true})).toBe('13% · 2h'));
    it('omits countdown without a reset time', () =>
        expect(panelLabel({percent: 13, resetsAt: null}, {now, countdown: true})).toBe('13%'));
    it('marks stale values with ?', () => expect(panelLabel({percent: 13, resetsAt}, {now, stale: true})).toBe('13%?'));
    it('shows a dash without data', () => expect(panelLabel(null, {now})).toBe('—'));
});
