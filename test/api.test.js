import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {describe, it, expect, beforeEach, afterEach} from './harness.js';
import {loadFixture} from './util/fixtures.js';
import {UsageClient, USAGE_URL} from '../lib/api.js';
import {TokenExpiredError, HttpError, NetworkError, RateLimitedError} from '../lib/errors.js';
import {UsageFormatError} from '../lib/usage.js';

describe('UsageClient', () => {
    let server, baseUrl, client, handler, seen;

    beforeEach(() => {
        server = new Soup.Server();
        server.add_handler('/api/oauth/usage', (_srv, msg) => {
            const h = msg.get_request_headers();
            seen = {method: msg.get_method(), auth: h.get_one('Authorization'), beta: h.get_one('anthropic-beta'),
                ua: h.get_one('User-Agent'), accept: h.get_one('Accept')};
            handler(msg);
        });
        server.listen_local(0, Soup.ServerListenOptions.IPV4_ONLY);
        baseUrl = server.get_uris()[0].to_string().replace(/\/$/, '');
        client = new UsageClient({baseUrl, timeout: 2});
    });

    afterEach(() => {
        client.destroy();
        server.disconnect();
    });

    const respond = (status, body, headers = {}) => msg => {
        msg.set_status(status, null);
        for (const [k, v] of Object.entries(headers))
            msg.get_response_headers().append(k, v);
        msg.set_response('application/json', Soup.MemoryUse.COPY, new TextEncoder().encode(body));
    };

    it('defaults to the Anthropic endpoint', () =>
        expect(USAGE_URL).toBe('https://api.anthropic.com/api/oauth/usage'));

    it('sends the token and beta header, and normalizes the response', async () => {
        handler = respond(200, JSON.stringify(loadFixture('usage.json')));
        const u = await client.fetchUsage('secret');
        expect(seen).toEqual({method: 'GET', auth: 'Bearer secret', beta: 'oauth-2025-04-20',
            ua: 'claude-stats-gnome-extension', accept: 'application/json'});
        expect(u.session.percent).toBe(10);
    });

    it('maps 401 to TokenExpiredError', async () => {
        handler = respond(401, '{}');
        await expect(client.fetchUsage('t')).toReject(TokenExpiredError);
    });

    it('maps 403 to TokenExpiredError', async () => {
        handler = respond(403, '{}');
        await expect(client.fetchUsage('t')).toReject(TokenExpiredError);
    });

    it('maps 429 to RateLimitedError with Retry-After', async () => {
        handler = respond(429, '{}', {'Retry-After': '120'});
        const e = await expect(client.fetchUsage('t')).toReject(RateLimitedError);
        expect(e.retryAfter).toBe(120);
    });

    it('maps 429 without Retry-After to a null retryAfter', async () => {
        handler = respond(429, '{}');
        const e = await expect(client.fetchUsage('t')).toReject(RateLimitedError);
        expect(e.retryAfter).toBeNull();
    });

    it('maps other statuses to HttpError', async () => {
        handler = respond(503, 'down');
        const e = await expect(client.fetchUsage('t')).toReject(HttpError);
        expect(e.status).toBe(503);
    });

    it('maps invalid JSON to UsageFormatError', async () => {
        handler = respond(200, '<html>');
        const e = await expect(client.fetchUsage('t')).toReject(UsageFormatError);
        expect(e.userMessage).toContain('JSON');
    });

    it('maps connection failures to NetworkError', async () => {
        const dead = new UsageClient({baseUrl: 'http://127.0.0.1:1', timeout: 2});
        try {
            await expect(dead.fetchUsage('t')).toReject(NetworkError);
        } finally {
            dead.destroy();
        }
    });

    it('destroy aborts a request in flight', async () => {
        handler = msg => server.pause_message(msg);
        const other = new UsageClient({baseUrl, timeout: 30});
        const p = other.fetchUsage('t');
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            other.destroy();
            return GLib.SOURCE_REMOVE;
        });
        let failed = false;
        try {
            await p;
        } catch {
            failed = true;
        }
        expect(failed).toBeTruthy();
    });

    it('propagates cancellation unchanged', async () => {
        handler = msg => {
            server.pause_message(msg);
        };
        const c = new Gio.Cancellable();
        const p = client.fetchUsage('t', c);
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 20, () => {
            c.cancel();
            return GLib.SOURCE_REMOVE;
        });
        const e = await expect(p).toReject();
        expect(e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)).toBeTruthy();
    });
});
