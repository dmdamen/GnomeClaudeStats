import GLib from 'gi://GLib';
import {describe, it, expect, beforeEach, afterEach} from './harness.js';
import {makeTempDir, writeFile, removeDir} from './util/tmp.js';
import {readCredentials, resolveCredentialsPath} from '../lib/credentials.js';
import {NoCredentialsError, CredentialsMalformedError, TokenExpiredError} from '../lib/errors.js';

const now = new Date('2026-11-11T10:00:00Z');
const valid = {claudeAiOauth: {
    accessToken: 'tok', refreshToken: 'r', expiresAt: Date.parse('2026-11-11T12:00:00Z'),
    scopes: [], subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x',
}};

describe('resolveCredentialsPath', () => {
    it('defaults to ~/.claude/.credentials.json', () =>
        expect(resolveCredentialsPath('')).toBe(GLib.build_filenamev([GLib.get_home_dir(), '.claude', '.credentials.json'])));
    it('expands a leading ~', () =>
        expect(resolveCredentialsPath('~/x.json')).toBe(GLib.build_filenamev([GLib.get_home_dir(), 'x.json'])));
    it('keeps absolute paths', () => expect(resolveCredentialsPath('/a/b.json')).toBe('/a/b.json'));
});

describe('readCredentials', () => {
    let dir;
    beforeEach(() => {
        dir = makeTempDir();
    });
    afterEach(() => removeDir(dir));

    it('returns token and plan info', async () => {
        const c = await readCredentials(writeFile(dir, 'c.json', JSON.stringify(valid)), {now});
        expect(c).toEqual({accessToken: 'tok', expiresAt: new Date('2026-11-11T12:00:00Z'), subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x'});
    });

    it('accepts a missing expiry', async () => {
        const v = {claudeAiOauth: {accessToken: 'tok'}};
        const c = await readCredentials(writeFile(dir, 'c.json', JSON.stringify(v)), {now});
        expect(c.expiresAt).toBeNull();
        expect(c.subscriptionType).toBeNull();
    });

    it('fails with NoCredentialsError for a missing file', async () => {
        const e = await expect(readCredentials(`${dir}/nope.json`, {now})).toReject(NoCredentialsError);
        expect(e.userMessage).toContain('nope.json');
    });

    it('fails with NoCredentialsError without an OAuth section', async () =>
        expect(readCredentials(writeFile(dir, 'c.json', '{}'), {now})).toReject(NoCredentialsError));

    it('fails with CredentialsMalformedError for invalid JSON', async () =>
        expect(readCredentials(writeFile(dir, 'c.json', '{oops'), {now})).toReject(CredentialsMalformedError));

    it('fails with CredentialsMalformedError without a token', async () => {
        const e = await expect(readCredentials(writeFile(dir, 'c.json', '{"claudeAiOauth":{}}'), {now}))
            .toReject(CredentialsMalformedError);
        expect(e.userMessage).toBe('Could not read Claude credentials: no access token');
    });

    it('fails with NoCredentialsError for a JSON null', async () =>
        expect(readCredentials(writeFile(dir, 'c.json', 'null'), {now})).toReject(NoCredentialsError));

    it('treats a token expiring right now as expired', async () => {
        const v = {claudeAiOauth: {...valid.claudeAiOauth, expiresAt: now.getTime()}};
        await expect(readCredentials(writeFile(dir, 'c.json', JSON.stringify(v)), {now})).toReject(TokenExpiredError);
    });

    it('fails with TokenExpiredError when expired', async () => {
        const v = {claudeAiOauth: {...valid.claudeAiOauth, expiresAt: Date.parse('2026-11-11T09:59:59Z')}};
        await expect(readCredentials(writeFile(dir, 'c.json', JSON.stringify(v)), {now})).toReject(TokenExpiredError);
    });

    it('rethrows unexpected IO errors as CredentialsMalformedError', async () =>
        expect(readCredentials(dir, {now})).toReject(CredentialsMalformedError));
});
