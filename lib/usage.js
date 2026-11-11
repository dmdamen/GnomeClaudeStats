// Normalizes the /api/oauth/usage response into a stable shape.

import {UsageError} from './errors.js';

export class UsageFormatError extends UsageError {
    constructor(detail) {
        super(`Unexpected usage response: ${detail}`);
    }
}

const KIND_LABELS = {
    session: 'Session (5h)',
    weekly_all: 'Weekly (all models)',
};

const LEGACY_FIELDS = [
    ['five_hour', 'session', 'Session (5h)'],
    ['seven_day', 'weekly_all', 'Weekly (all models)'],
    ['seven_day_opus', 'weekly_opus', 'Weekly (Opus)'],
    ['seven_day_sonnet', 'weekly_sonnet', 'Weekly (Sonnet)'],
];

function parseDate(s) {
    if (!s)
        return null;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

function humanize(kind) {
    const s = kind.replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function fromLimitEntry(e) {
    let key = e.kind, label = KIND_LABELS[e.kind] ?? humanize(e.kind);
    if (e.kind === 'weekly_scoped') {
        const scope = e.scope?.model?.display_name ?? e.scope?.surface?.display_name;
        key = scope ? `weekly_scoped:${scope}` : 'weekly_scoped';
        label = `Weekly (${scope ?? 'scoped'})`;
    }
    return {key, label, percent: e.percent ?? 0, resetsAt: parseDate(e.resets_at)};
}

function fromLegacy(data) {
    return LEGACY_FIELDS
        .filter(([field]) => data[field])
        .map(([field, key, label]) => ({
            key, label,
            percent: data[field].utilization ?? 0,
            resetsAt: parseDate(data[field].resets_at),
        }));
}

export function normalizeUsage(data) {
    if (!data || typeof data !== 'object')
        throw new UsageFormatError('not an object');

    let limits = Array.isArray(data.limits) ? data.limits.map(fromLimitEntry) : [];
    if (!limits.length)
        limits = fromLegacy(data);
    if (!limits.length)
        throw new UsageFormatError('no limits');

    const x = data.extra_usage;
    const extra = x?.is_enabled
        ? {percent: x.utilization, used: x.used_credits, limit: x.monthly_limit, currency: x.currency}
        : null;

    return {limits, session: limits.find(l => l.key === 'session') ?? null, extra};
}
