import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {describe, it, expect, beforeEach} from './harness.js';
import {Poller, glibTimer} from '../lib/poller.js';
import {NetworkError, RateLimitedError} from '../lib/errors.js';

class FakeTimer {
    constructor() {
        this.pending = new Map();
        this.nextId = 1;
    }

    add(seconds, fn) {
        const id = this.nextId++;
        this.pending.set(id, {seconds, fn});
        return id;
    }

    remove(id) {
        this.pending.delete(id);
    }

    get only() {
        expect(this.pending.size).toBe(1);
        return [...this.pending.values()][0];
    }

    async fire() {
        const [id, {fn}] = [...this.pending.entries()][0];
        this.pending.delete(id);
        fn();
        await flush();
    }
}

const flush = () => new Promise(r => GLib.idle_add(GLib.PRIORITY_LOW, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));

function deferred() {
    let resolve, reject;
    const promise = new Promise((a, b) => {
        resolve = a;
        reject = b;
    });
    return {promise, resolve, reject};
}

describe('Poller', () => {
    let timer, clock, results, updates, calls, poller;

    const make = (opts = {}) => new Poller({
        fetch: c => {
            calls.push(c);
            const r = results.shift();
            return r instanceof Error || r instanceof GLib.Error ? Promise.reject(r) : Promise.resolve(r);
        },
        onUpdate: s => updates.push({...s}),
        interval: 300,
        timer,
        now: () => clock,
        ...opts,
    });

    beforeEach(() => {
        timer = new FakeTimer();
        clock = new Date('2026-11-11T10:00:00Z');
        results = [];
        updates = [];
        calls = [];
    });

    it('fetches on start and schedules the next poll', async () => {
        results.push({v: 1});
        poller = make();
        await poller.start();
        expect(updates.at(-1)).toEqual({data: {v: 1}, error: null, updatedAt: clock, loading: false});
        expect(updates[0].loading).toBeTruthy();
        expect(timer.only.seconds).toBe(300);
        expect(calls[0] instanceof Gio.Cancellable).toBeTruthy();
    });

    it('polls again when the timer fires', async () => {
        results.push({v: 1}, {v: 2});
        poller = make();
        await poller.start();
        await timer.fire();
        expect(poller.state.data).toEqual({v: 2});
        expect(timer.only.seconds).toBe(300);
    });

    it('keeps the last data on error', async () => {
        const err = new NetworkError('x');
        results.push({v: 1}, err);
        poller = make();
        await poller.start();
        await poller.refresh();
        expect(poller.state.data).toEqual({v: 1});
        expect(poller.state.error).toBe(err);
        expect(timer.only.seconds).toBe(300);
    });

    it('clears the error after a success', async () => {
        results.push(new NetworkError('x'), {v: 1});
        poller = make();
        await poller.start();
        await poller.refresh();
        expect(poller.state.error).toBeNull();
    });

    it('shares an in-flight refresh', async () => {
        const d = deferred();
        poller = make({fetch: () => d.promise});
        const a = poller.refresh();
        const b = poller.refresh();
        d.resolve({v: 1});
        await a;
        await b;
        expect(poller.state.data).toEqual({v: 1});
        expect(timer.pending.size).toBe(1);
    });

    it('refreshIfStale only refreshes old data', async () => {
        results.push({v: 1}, {v: 2});
        poller = make();
        await poller.start();
        clock = new Date(clock.getTime() + 59e3);
        await poller.refreshIfStale();
        expect(calls.length).toBe(1);
        clock = new Date(clock.getTime() + 2e3);
        await poller.refreshIfStale();
        expect(calls.length).toBe(2);
    });

    it('refreshIfStale refreshes when there is no data yet', async () => {
        results.push({v: 1});
        poller = make();
        await poller.refreshIfStale();
        expect(calls.length).toBe(1);
    });

    it('backs off exponentially on rate limiting, capped at 30 minutes', async () => {
        results.push(...Array.from({length: 5}, () => new RateLimitedError(null)), {v: 1});
        poller = make();
        await poller.start();
        const delays = [timer.only.seconds];
        for (let i = 0; i < 4; i++) {
            await timer.fire();
            delays.push(timer.only.seconds);
        }
        expect(delays).toEqual([600, 1200, 1800, 1800, 1800]);
        await timer.fire();
        expect(timer.only.seconds).toBe(300);
    });

    it('honours a longer Retry-After', async () => {
        results.push(new RateLimitedError(900));
        poller = make();
        await poller.start();
        expect(timer.only.seconds).toBe(900);
    });

    it('reschedules when the interval changes', async () => {
        results.push({v: 1});
        poller = make();
        await poller.start();
        poller.setInterval(60);
        expect(timer.only.seconds).toBe(60);
    });

    it('does not schedule on interval change before start', () => {
        poller = make();
        poller.setInterval(60);
        expect(timer.pending.size).toBe(0);
    });

    it('ignores cancellation errors', async () => {
        const cancelled = new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED, 'cancelled');
        results.push({v: 1}, cancelled);
        poller = make();
        await poller.start();
        const before = updates.length;
        await poller.refresh();
        expect(poller.state.error).toBeNull();
        expect(updates.length).toBe(before + 2);
        expect(poller.state.loading).toBeFalsy();
        expect(poller.state.data).toEqual({v: 1});
    });

    it('logs onUpdate exceptions without treating them as fetch errors', async () => {
        results.push({v: 1});
        const logged = [];
        poller = make({
            onUpdate: s => {
                updates.push(s);
                if (s.data)
                    throw new Error('render failed');
            },
            logError: e => logged.push(e.message),
        });
        await poller.start();
        expect(poller.state.data).toEqual({v: 1});
        expect(poller.state.error).toBeNull();
        expect(logged).toEqual(['render failed']);
        expect(timer.only.seconds).toBe(300);
    });

    it('survives onUpdate exceptions with the default logger', async () => {
        results.push({v: 1});
        poller = make({onUpdate: s => {
            if (s.data)
                throw new Error('expected test error (logged by default logger)');
        }});
        await poller.start();
        expect(poller.state.error).toBeNull();
    });

    it('destroy cancels the timer and in-flight request and stops updates', async () => {
        const d = deferred();
        let cancellable;
        poller = make({fetch: c => {
            cancellable = c;
            return d.promise;
        }});
        const p = poller.start();
        poller.destroy();
        expect(cancellable.is_cancelled()).toBeTruthy();
        const before = updates.length;
        d.resolve({v: 1});
        await p;
        expect(updates.length).toBe(before);
        expect(timer.pending.size).toBe(0);
        await poller.refresh();
        expect(updates.length).toBe(before);
    });
});

describe('glibTimer', () => {
    it('fires a callback once after the delay', async () => {
        const fired = await new Promise(resolve => glibTimer.add(1, () => resolve(true)));
        expect(fired).toBeTruthy();
    });

    it('can remove a pending timeout', async () => {
        let fired = false;
        const id = glibTimer.add(1, () => {
            fired = true;
        });
        glibTimer.remove(id);
        await new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, () => {
            r();
            return GLib.SOURCE_REMOVE;
        }));
        expect(fired).toBeFalsy();
    });
});
