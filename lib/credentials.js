// Reads the OAuth token Claude Code stores. Never refreshes or writes it.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {NoCredentialsError, CredentialsMalformedError, TokenExpiredError} from './errors.js';

Gio._promisify(Gio.File.prototype, 'load_contents_async');

export function resolveCredentialsPath(setting) {
    if (!setting)
        return GLib.build_filenamev([GLib.get_home_dir(), '.claude', '.credentials.json']);
    if (setting.startsWith('~/'))
        return GLib.build_filenamev([GLib.get_home_dir(), setting.slice(2)]);
    return setting;
}

export async function readCredentials(path, {now = new Date()} = {}) {
    let bytes;
    try {
        [bytes] = await Gio.File.new_for_path(path).load_contents_async(null);
    } catch (e) {
        if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            throw new NoCredentialsError(path);
        throw new CredentialsMalformedError(e.message);
    }

    let data;
    try {
        data = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
        throw new CredentialsMalformedError(e.message);
    }

    const oauth = data?.claudeAiOauth;
    if (!oauth)
        throw new NoCredentialsError(path);
    if (!oauth.accessToken)
        throw new CredentialsMalformedError('no access token');

    const expiresAt = oauth.expiresAt ? new Date(oauth.expiresAt) : null;
    if (expiresAt && expiresAt <= now)
        throw new TokenExpiredError();

    return {
        accessToken: oauth.accessToken,
        expiresAt,
        subscriptionType: oauth.subscriptionType ?? null,
        rateLimitTier: oauth.rateLimitTier ?? null,
    };
}
