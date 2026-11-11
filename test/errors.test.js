import {describe, it, expect} from './harness.js';
import {NoCredentialsError, CredentialsMalformedError, TokenExpiredError, HttpError, NetworkError, RateLimitedError} from '../lib/errors.js';

describe('errors', () => {
    it('have names and user-facing messages', () => {
        expect(new NoCredentialsError('/x').userMessage).toBe('No Claude credentials found at /x. Log in with `claude` first.');
        expect(new CredentialsMalformedError('bad').userMessage).toBe('Could not read Claude credentials: bad');
        expect(new TokenExpiredError().userMessage).toBe('Token expired. Run `claude` to refresh it.');
        expect(new HttpError(500).userMessage).toBe('Usage request failed (HTTP 500)');
        expect(new HttpError(500).status).toBe(500);
        expect(new NetworkError('offline').userMessage).toBe('Network error: offline');
        expect(new RateLimitedError(120).retryAfter).toBe(120);
        expect(new RateLimitedError(null).userMessage).toBe('Rate limited by the usage API; backing off');
        expect(new TokenExpiredError().name).toBe('TokenExpiredError');
    });
    it('are Errors', () => expect(new HttpError(1) instanceof Error).toBeTruthy());
});
