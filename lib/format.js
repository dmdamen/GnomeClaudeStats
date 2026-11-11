// Pure formatting helpers (no Shell imports, unit tested).
import GLib from 'gi://GLib';

const MINUTE = 60e3, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

export function severity(percent, {warn, crit}) {
    if (percent === null || percent === undefined)
        return 'unknown';
    if (percent >= crit)
        return 'crit';
    if (percent >= warn)
        return 'warn';
    return 'normal';
}

export function formatDuration(ms, {compact = false} = {}) {
    if (ms <= 0)
        return 'now';
    if (ms < MINUTE)
        return '<1m';
    const d = Math.floor(ms / DAY);
    const h = Math.floor((ms % DAY) / HOUR);
    const m = Math.floor((ms % HOUR) / MINUTE);
    if (compact)
        return d ? `${d}d` : h ? `${h}h` : `${m}m`;
    if (d)
        return `${d}d ${h}h`;
    if (h)
        return m ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
}

function toLocal(date) {
    return GLib.DateTime.new_from_unix_local(Math.floor(date.getTime() / 1000));
}

export function formatResetTime(date, now) {
    const t = toLocal(date);
    const n = toLocal(now);
    const sameDay = t.get_year() === n.get_year() && t.get_day_of_year() === n.get_day_of_year();
    if (sameDay)
        return t.format('%H:%M');
    if (date - now < 7 * DAY)
        return t.format('%a %H:%M');
    return t.format('%-d %b %H:%M');
}

export function panelLabel(limit, {now, countdown = false, stale = false}) {
    if (!limit)
        return '—';
    let text = `${Math.round(limit.percent)}%`;
    if (stale)
        text += '?';
    if (countdown && limit.resetsAt)
        text += ` · ${formatDuration(limit.resetsAt - now, {compact: true})}`;
    return text;
}
