// Turns poller state into display-ready data for the panel and dropdown.
import {severity, formatDuration, formatResetTime, panelLabel} from './format.js';

export function planLabel(plan) {
    const type = plan?.subscriptionType;
    if (!type)
        return null;
    const name = type.charAt(0).toUpperCase() + type.slice(1);
    const mult = plan.rateLimitTier?.match(/_(\d+x)$/)?.[1];
    return mult ? `${name} (${mult})` : name;
}

function money(minor) {
    return (minor / 100).toFixed(2);
}

function extraText(extra) {
    if (!extra)
        return null;
    if (extra.percent === null || extra.percent === undefined)
        return 'Extra usage: enabled';
    return `Extra usage: ${Math.round(extra.percent)}% (${money(extra.used)} / ${money(extra.limit)} ${extra.currency})`;
}

function row(limit, now, thresholds) {
    return {
        key: limit.key,
        label: limit.label,
        valueText: `${Math.round(limit.percent)}%`,
        fraction: Math.min(1, Math.max(0, limit.percent / 100)),
        severity: severity(limit.percent, thresholds),
        resetText: limit.resetsAt
            ? `Resets in ${formatDuration(limit.resetsAt - now)} (${formatResetTime(limit.resetsAt, now)})`
            : null,
    };
}

function footer(state, now) {
    if (!state.updatedAt)
        return 'Not updated yet';
    const age = now - state.updatedAt;
    const updated = age < 60e3 ? 'Updated just now' : `Updated ${formatDuration(age)} ago`;
    const plan = planLabel(state.data?.plan);
    return plan ? `${plan} · ${updated}` : updated;
}

function status(state) {
    if (state.error)
        return state.error.userMessage ?? `Error: ${state.error.message}`;
    if (!state.data && state.loading)
        return 'Loading…';
    return null;
}

export function buildViewModel(state, {now, thresholds, countdown}) {
    const session = state.data?.session ?? null;
    return {
        panel: {
            text: panelLabel(session, {now, countdown, stale: Boolean(state.error)}),
            severity: severity(session?.percent ?? null, thresholds),
        },
        rows: (state.data?.limits ?? []).map(l => row(l, now, thresholds)),
        extraText: extraText(state.data?.extra),
        status: status(state),
        footer: footer(state, now),
    };
}
