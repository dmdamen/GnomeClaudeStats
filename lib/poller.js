// Periodic refresh with staleness checks, 429 backoff and clean teardown.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {RateLimitedError} from './errors.js';

const MAX_BACKOFF = 1800;
const STALE_AFTER_MS = 60e3;

export const glibTimer = {
    add(seconds, fn) {
        return GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            fn();
            return GLib.SOURCE_REMOVE;
        });
    },
    remove(id) {
        GLib.source_remove(id);
    },
};

function isCancelled(e) {
    // Stryker disable next-line LogicalOperator: GJS gives every Error a matches() that is false here
    return e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
}

export class Poller {
    constructor({fetch, onUpdate, interval, timer = glibTimer, now = () => new Date(),
        logError = e => console.error('claude-stats: update failed:', e)}) {
        this._fetch = fetch;
        this._onUpdate = onUpdate;
        this._interval = interval;
        this._timer = timer;
        this._now = now;
        this._logError = logError;
        this._timeoutId = 0;
        this._backoff = 0;
        this._inFlight = null;
        this._started = false;
        this._destroyed = false;
        this._cancellable = null;
        this.state = {data: null, error: null, updatedAt: null, loading: false};
    }

    start() {
        this._started = true;
        return this.refresh();
    }

    refresh() {
        if (this._destroyed)
            return Promise.resolve();
        this._inFlight ??= this._doRefresh().finally(() => {
            this._inFlight = null;
        });
        return this._inFlight;
    }

    refreshIfStale() {
        const {updatedAt} = this.state;
        if (updatedAt && this._now() - updatedAt < STALE_AFTER_MS)
            return Promise.resolve();
        return this.refresh();
    }

    setInterval(seconds) {
        this._interval = seconds;
        if (this._started && !this._destroyed)
            this._schedule(seconds);
    }

    destroy() {
        this._destroyed = true;
        this._cancelTimer();
        this._cancellable?.cancel();
    }

    async _doRefresh() {
        this._update({loading: true});
        this._cancellable = new Gio.Cancellable();
        let delay = this._interval;
        try {
            const data = await this._fetch(this._cancellable);
            this._backoff = 0;
            this._update({data, error: null, updatedAt: this._now(), loading: false});
        } catch (e) {
            if (isCancelled(e)) {
                this._update({loading: false});
                return;
            }
            if (e instanceof RateLimitedError) {
                this._backoff = Math.min(MAX_BACKOFF, (this._backoff || this._interval) * 2);
                delay = Math.max(this._backoff, e.retryAfter ?? 0);
            }
            this._update({error: e, loading: false});
        } finally {
            if (!this._destroyed)
                this._schedule(delay);
        }
    }

    _update(patch) {
        if (this._destroyed)
            return;
        this.state = {...this.state, ...patch};
        try {
            this._onUpdate(this.state);
        } catch (e) {
            this._logError(e);
        }
    }

    _schedule(seconds) {
        this._cancelTimer();
        this._timeoutId = this._timer.add(seconds, () => {
            this._timeoutId = 0;
            this.refresh();
        });
    }

    _cancelTimer() {
        if (this._timeoutId)
            this._timer.remove(this._timeoutId);
        this._timeoutId = 0;
    }
}
