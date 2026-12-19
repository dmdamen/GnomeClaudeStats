import {describe, it, expect} from './harness.js';
import {loadFixture} from './util/fixtures.js';
import {normalizeUsage, UsageFormatError} from '../lib/usage.js';

describe('normalizeUsage with the real API response', () => {
    const u = normalizeUsage(loadFixture('usage.json'));

    it('reads every entry from limits[] in order', () =>
        expect(u.limits.map(l => l.key)).toEqual(['session', 'weekly_all', 'weekly_scoped:Fable']));
    it('labels the limits', () =>
        expect(u.limits.map(l => l.label)).toEqual(['Session (5h)', 'Weekly (all models)', 'Weekly (Fable)']));
    it('parses percent and reset time', () => {
        expect(u.limits[0].percent).toBe(10);
        expect(u.limits[0].resetsAt).toEqual(new Date('2026-11-11T13:00:00.443Z'));
    });
    it('exposes the session limit', () => expect(u.session.key).toBe('session'));
    it('reports extra usage as disabled', () => expect(u.extra).toBeNull());
});

describe('normalizeUsage fallbacks', () => {
    it('falls back to legacy fields when limits[] is missing', () => {
        const u = normalizeUsage({
            five_hour: {utilization: 42.5, resets_at: '2026-11-11T13:00:00+00:00'},
            seven_day: {utilization: 7, resets_at: null},
            seven_day_opus: {utilization: 3, resets_at: '2026-11-15T01:00:00+00:00'},
            seven_day_sonnet: null,
        });
        expect(u.limits.map(l => [l.key, l.label, l.percent])).toEqual([
            ['session', 'Session (5h)', 42.5],
            ['weekly_all', 'Weekly (all models)', 7],
            ['weekly_opus', 'Weekly (Opus)', 3],
        ]);
        expect(u.limits[1].resetsAt).toBeNull();
        expect(u.session.percent).toBe(42.5);
    });

    it('falls back to legacy fields when limits[] is empty', () => {
        const u = normalizeUsage({limits: [], five_hour: {utilization: 1, resets_at: null}});
        expect(u.limits.length).toBe(1);
    });

    it('reads the legacy Sonnet limit', () => {
        const u = normalizeUsage({seven_day_sonnet: {utilization: 4, resets_at: null}});
        expect(u.limits.map(l => [l.key, l.label, l.percent])).toEqual([['weekly_sonnet', 'Weekly (Sonnet)', 4]]);
    });

    it('labels a scope without model or surface as scoped', () => {
        const u = normalizeUsage({limits: [{kind: 'weekly_scoped', percent: 1, resets_at: null, scope: {model: null}}]});
        expect(u.limits[0].label).toBe('Weekly (scoped)');
    });

    it('labels unknown kinds from the kind name', () => {
        const u = normalizeUsage({limits: [{kind: 'monthly_thing', percent: 5, resets_at: null}]});
        expect(u.limits[0].label).toBe('Monthly thing');
        expect(u.session).toBeNull();
    });

    it('labels scoped limits without a model by surface or kind', () => {
        const u = normalizeUsage({limits: [
            {kind: 'weekly_scoped', percent: 1, resets_at: null, scope: {model: null, surface: {display_name: 'Cowork'}}},
            {kind: 'weekly_scoped', percent: 2, resets_at: null, scope: null},
        ]});
        expect(u.limits.map(l => l.label)).toEqual(['Weekly (Cowork)', 'Weekly (scoped)']);
        expect(u.limits.map(l => l.key)).toEqual(['weekly_scoped:Cowork', 'weekly_scoped']);
    });

    it('treats a missing percent as 0', () => {
        const u = normalizeUsage({limits: [{kind: 'session', percent: null, resets_at: 'garbage'}]});
        expect(u.limits[0].percent).toBe(0);
        expect(u.limits[0].resetsAt).toBeNull();
    });

    it('reports enabled extra usage', () => {
        const u = normalizeUsage({limits: [{kind: 'session', percent: 1}], extra_usage: {is_enabled: true, utilization: 25, used_credits: 500, monthly_limit: 2000, currency: 'USD'}});
        expect(u.extra).toEqual({percent: 25, used: 500, limit: 2000, currency: 'USD'});
    });

    const message = data => {
        try {
            normalizeUsage(data);
        } catch (e) {
            return e.userMessage;
        }
        return null;
    };

    it('rejects non-objects', () => {
        expect(() => normalizeUsage(null)).toThrow(UsageFormatError);
        expect(message('x')).toBe('Unexpected usage response: not an object');
    });

    it('rejects responses without any limits', () =>
        expect(message({foo: 1})).toBe('Unexpected usage response: no limits'));
});

describe('UsageFormatError', () => {
    it('has a user-facing message', () =>
        expect(new UsageFormatError('no limits').userMessage).toBe('Unexpected usage response: no limits'));
});
