// Typed errors with user-facing messages shown in the dropdown.

export class UsageError extends Error {
    constructor(userMessage) {
        super(userMessage);
        this.name = new.target.name;
        this.userMessage = userMessage;
    }
}

export class NoCredentialsError extends UsageError {
    constructor(path) {
        super(`No Claude credentials found at ${path}. Log in with \`claude\` first.`);
    }
}

export class CredentialsMalformedError extends UsageError {
    constructor(detail) {
        super(`Could not read Claude credentials: ${detail}`);
    }
}

export class TokenExpiredError extends UsageError {
    constructor() {
        super('Token expired. Run `claude` to refresh it.');
    }
}

export class HttpError extends UsageError {
    constructor(status) {
        super(`Usage request failed (HTTP ${status})`);
        this.status = status;
    }
}

export class RateLimitedError extends UsageError {
    constructor(retryAfter) {
        super('Rate limited by the usage API; backing off');
        this.retryAfter = retryAfter;
    }
}

export class NetworkError extends UsageError {
    constructor(detail) {
        super(`Network error: ${detail}`);
    }
}
