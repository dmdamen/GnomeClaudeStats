import {describe, it, expect} from './harness.js';
import {buildViewModel, planLabel} from '../lib/viewmodel.js';
import {NetworkError, TokenExpiredError} from '../lib/errors.js';

const now = new Date('2026-11-11T10:00:00Z');
const opts = {now, thresholds: {warn: 80, crit: 95}, countdown: false};
const session = {key: 'session', label: 'Session (5h)', percent: 85, resetsAt: new Date('2026-11-11T12:14:00Z')};
const weekly = {key: 'weekly_all', label: 'Weekly (all models)', percent: 10, resetsAt: new Date('2026-11-15T01:00:00Z')};
const data = {limits: [session, weekly], session, extra: null, plan: {subscriptionType: 'pro', rateLimitTier: 'default_claude_ai'}};
const ok = {data, error: null, updatedAt: new Date('2026-11-11T09:58:00Z'), loading: false};

describe('planLabel', () => {
    it('capitalizes the subscription type', () => expect(planLabel({subscriptionType: 'pro', rateLimitTier: 'default_claude_ai'})).toBe('Pro'));
    it('appends a max multiplier', () => expect(planLabel({subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x'})).toBe('Max (20x)'));
    it('shows no multiplier without a tier or a trailing multiplier', () => {
        expect(planLabel({subscriptionType: 'pro'})).toBe('Pro');
        expect(planLabel({subscriptionType: 'max', rateLimitTier: 'default_claude_max_5x_beta'})).toBe('Max');
    });
    it('handles missing info', () => {
        expect(planLabel(null)).toBeNull();
        expect(planLabel({subscriptionType: null, rateLimitTier: null})).toBeNull();
    });
});

describe('buildViewModel', () => {
    it('builds the panel from the session limit', () => {
        const vm = buildViewModel(ok, opts);
        expect(vm.panel).toEqual({text: '85%', severity: 'warn'});
    });

    it('adds a countdown to the panel when enabled', () =>
        expect(buildViewModel(ok, {...opts, countdown: true}).panel.text).toBe('85% · 2h'));

    it('builds a row per limit', () => {
        const vm = buildViewModel(ok, opts);
        expect(vm.rows).toEqual([
            {key: 'session', label: 'Session (5h)', valueText: '85%', fraction: 0.85, severity: 'warn', resetText: 'Resets in 2h 14m (12:14)'},
            {key: 'weekly_all', label: 'Weekly (all models)', valueText: '10%', fraction: 0.1, severity: 'normal', resetText: 'Resets in 3d 15h (Sun 01:00)'},
        ]);
    });

    it('clamps the fraction and handles no reset time', () => {
        const over = {key: 'x', label: 'X', percent: 130, resetsAt: null};
        const vm = buildViewModel({...ok, data: {...data, limits: [over], session: null}}, opts);
        expect(vm.rows[0].fraction).toBe(1);
        expect(vm.rows[0].resetText).toBeNull();
        expect(vm.panel).toEqual({text: '—', severity: 'unknown'});
    });

    it('shows extra usage when enabled', () => {
        const vm = buildViewModel({...ok, data: {...data, extra: {percent: 25, used: 500, limit: 2000, currency: 'USD'}}}, opts);
        expect(vm.extraText).toBe('Extra usage: 25% (5.00 / 20.00 USD)');
    });

    it('shows extra usage without amounts', () => {
        const extra = {percent: null, used: null, limit: null, currency: null};
        const vm = buildViewModel({...ok, data: {...data, extra}}, opts);
        expect(vm.extraText).toBe('Extra usage: enabled');
    });

    it('shows extra usage without a percent field', () => {
        const extra = {used: null, limit: null, currency: null};
        expect(buildViewModel({...ok, data: {...data, extra}}, opts).extraText).toBe('Extra usage: enabled');
    });

    it('says one minute ago at exactly a minute', () => {
        const vm = buildViewModel({...ok, updatedAt: new Date(now.getTime() - 60e3)}, opts);
        expect(vm.footer).toBe('Pro · Updated 1m ago');
    });

    it('has no extra text when disabled', () => expect(buildViewModel(ok, opts).extraText).toBeNull());

    it('shows the plan and update age in the footer', () => {
        const vm = buildViewModel(ok, opts);
        expect(vm.footer).toBe('Pro · Updated 2m ago');
    });

    it('says just now for recent updates', () =>
        expect(buildViewModel({...ok, updatedAt: now}, opts).footer).toBe('Pro · Updated just now'));

    it('shows a loading status before the first data', () => {
        const vm = buildViewModel({data: null, error: null, updatedAt: null, loading: true}, opts);
        expect(vm.status).toBe('Loading…');
        expect(vm.rows).toEqual([]);
        expect(vm.panel).toEqual({text: '—', severity: 'unknown'});
        expect(vm.footer).toBe('Not updated yet');
    });

    it('has no status while refreshing existing data', () =>
        expect(buildViewModel({...ok, loading: true}, opts).status).toBeNull());

    it('shows errors and marks the panel stale', () => {
        const vm = buildViewModel({...ok, error: new NetworkError('offline')}, opts);
        expect(vm.status).toBe('Network error: offline');
        expect(vm.panel.text).toBe('85%?');
        expect(vm.panel.severity).toBe('warn');
    });

    it('shows errors without data', () => {
        const vm = buildViewModel({data: null, error: new TokenExpiredError(), updatedAt: null, loading: false}, opts);
        expect(vm.status).toBe('Token expired. Run `claude` to refresh it.');
        expect(vm.panel.text).toBe('—');
    });

    it('falls back to the plain message for unexpected errors', () => {
        const vm = buildViewModel({data: null, error: new Error('boom'), updatedAt: null, loading: false}, opts);
        expect(vm.status).toBe('Error: boom');
    });
});
