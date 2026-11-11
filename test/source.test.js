import {describe, it, expect, beforeEach, afterEach} from './harness.js';
import {makeTempDir, writeFile, removeDir} from './util/tmp.js';
import {makeFetcher} from '../lib/source.js';
import {TokenExpiredError} from '../lib/errors.js';

describe('makeFetcher', () => {
    let dir, path, seen;
    const client = {fetchUsage: (token, c) => {
        seen = {token, c};
        return Promise.resolve({limits: [], session: null, extra: null});
    }};

    beforeEach(() => {
        dir = makeTempDir();
        path = writeFile(dir, 'c.json', JSON.stringify({claudeAiOauth: {
            accessToken: 'tok', expiresAt: Date.parse('2026-11-11T12:00:00Z'), subscriptionType: 'pro', rateLimitTier: 'default_claude_ai',
        }}));
    });
    afterEach(() => removeDir(dir));

    it('reads the credentials on each call and adds plan info', async () => {
        const fetch = makeFetcher({client, credentialsPath: () => path, now: () => new Date('2026-11-11T10:00:00Z')});
        const r = await fetch('C');
        expect(seen).toEqual({token: 'tok', c: 'C'});
        expect(r.plan).toEqual({subscriptionType: 'pro', rateLimitTier: 'default_claude_ai'});
    });

    it('propagates credential errors without calling the API', async () => {
        seen = null;
        const fetch = makeFetcher({client, credentialsPath: () => path, now: () => new Date('2026-11-12T10:00:00Z')});
        await expect(fetch(null)).toReject(TokenExpiredError);
        expect(seen).toBeNull();
    });

    it('uses the real clock by default', async () => {
        const old = writeFile(dir, 'old.json', JSON.stringify({claudeAiOauth: {accessToken: 't', expiresAt: Date.parse('2000-01-01T00:00:00Z')}}));
        const fetch = makeFetcher({client, credentialsPath: () => old});
        await expect(fetch(null)).toReject(TokenExpiredError);
    });
});
