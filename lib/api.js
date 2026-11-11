// HTTP client for the OAuth usage endpoint (the one Claude Code's /usage uses).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {normalizeUsage, UsageFormatError} from './usage.js';
import {TokenExpiredError, HttpError, NetworkError, RateLimitedError} from './errors.js';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async');

export const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const PATH = '/api/oauth/usage';

export class UsageClient {
    constructor({baseUrl = null, timeout = 20} = {}) {
        this._url = baseUrl ? `${baseUrl}${PATH}` : USAGE_URL;
        this._session = new Soup.Session({timeout, user_agent: 'claude-usage-gnome-extension'});
    }

    async fetchUsage(token, cancellable = null) {
        const msg = Soup.Message.new('GET', this._url);
        const headers = msg.get_request_headers();
        headers.append('Authorization', `Bearer ${token}`);
        headers.append('anthropic-beta', 'oauth-2025-04-20');
        headers.append('Accept', 'application/json');

        let bytes;
        try {
            bytes = await this._session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, cancellable);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            throw new NetworkError(e.message);
        }

        // Read the guint property: Soup.Status has no member for 429, so
        // get_status() throws when converting it to the enum.
        const status = msg.status_code;
        if (status === 401 || status === 403)
            throw new TokenExpiredError();
        if (status === 429) {
            const ra = parseInt(msg.get_response_headers().get_one('Retry-After'), 10);
            throw new RateLimitedError(Number.isNaN(ra) ? null : ra);
        }
        if (status !== 200)
            throw new HttpError(status);

        let data;
        try {
            data = JSON.parse(new TextDecoder().decode(bytes.toArray()));
        } catch (e) {
            throw new UsageFormatError(e.message);
        }
        return normalizeUsage(data);
    }

    destroy() {
        this._session.abort();
        this._session = null;
    }
}
