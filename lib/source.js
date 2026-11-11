// Combines credentials and the HTTP client into the Poller's fetch function.
import {readCredentials} from './credentials.js';

export function makeFetcher({client, credentialsPath, now = () => new Date()}) {
    return async cancellable => {
        const creds = await readCredentials(credentialsPath(), {now: now()});
        const usage = await client.fetchUsage(creds.accessToken, cancellable);
        return {...usage, plan: {subscriptionType: creds.subscriptionType, rateLimitTier: creds.rateLimitTier}};
    };
}
