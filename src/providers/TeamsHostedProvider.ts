import { IProvider, ProviderState } from './IProvider';
import { clearPersonCache } from '../utils/personCache';

type StateListener = () => void;

export interface ExchangeForGraphTokenParams {
  ssoToken: string;
  scopes: string[];
}

export interface ExchangedGraphToken {
  accessToken: string;
  /**
   * When the token expires: a `Date`, an epoch timestamp in milliseconds or seconds, or
   * a date string (for example ISO 8601). When omitted or unreadable, the expiry is read
   * from the token itself if it is a JWT, and otherwise the token is only reused for a
   * short time.
   */
  expiresAt?: number | string | Date | null;
}

export interface TeamsHostedProviderOptions {
  defaultScopes: string[];
  getTeamsSsoToken: (scopes: string[]) => Promise<string>;
  exchangeForGraphToken: (
    params: ExchangeForGraphTokenParams
  ) => Promise<string | ExchangedGraphToken>;
  refreshSkewMs?: number;
  /**
   * Returns a stable identifier for the signed-in user. It scopes the persisted person
   * cache to that account. When omitted, data for the current user (`userId="me"`) is
   * not persisted.
   *
   * The callback is synchronous, so resolve asynchronous sources such as the TeamsJS
   * context before constructing the provider:
   *
   * @example
   * ```ts
   * const context = await app.getContext();
   * const provider = new TeamsHostedProvider({
   *   // ...
   *   getAccountId: () => context.user?.id,
   * });
   * ```
   */
  getAccountId?: () => string | null | undefined;
}

export interface BackendTokenExchangeResponse extends ExchangedGraphToken {
  accessToken: string;
}

export interface CreateBackendTokenExchangeOptions {
  endpoint: string;
  fetchFn?: typeof fetch;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

const DEFAULT_REFRESH_SKEW_MS = 60_000;
/** How long a token is reused when its expiry cannot be determined at all. */
const UNKNOWN_EXPIRY_TOKEN_LIFETIME_MS = 5 * 60_000;
/** Numeric timestamps below this are epoch seconds (as milliseconds they would be in 1973). */
const EPOCH_SECONDS_THRESHOLD = 100_000_000_000;
const SIGNED_OUT_DURING_REQUEST_MESSAGE =
  'The provider was signed out while the Graph token was being acquired.';

/**
 * Convert the expiry reported by a token exchange into epoch milliseconds.
 *
 * @param expiresAt - A `Date`, epoch milliseconds or seconds, or a date string
 * @returns Epoch milliseconds, or `undefined` when the value cannot be interpreted
 */
const toEpochMs = (expiresAt: unknown): number | undefined => {
  if (expiresAt instanceof Date) {
    const time = expiresAt.getTime();
    return Number.isFinite(time) ? time : undefined;
  }

  if (typeof expiresAt === 'string') {
    const trimmed = expiresAt.trim();
    if (!trimmed) {
      return undefined;
    }

    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) {
      return toEpochMs(numeric);
    }

    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0) {
    return expiresAt < EPOCH_SECONDS_THRESHOLD ? expiresAt * 1000 : expiresAt;
  }

  return undefined;
};

/**
 * Read the `exp` claim of a JWT access token without validating it.
 *
 * @param accessToken - The access token, which may be opaque
 * @returns The expiry in epoch milliseconds, or `undefined` when the token is not a readable JWT
 */
const readJwtExpiryMs = (accessToken: string): number | undefined => {
  const segments = accessToken.split('.');
  if (segments.length !== 3 || typeof atob !== 'function') {
    return undefined;
  }

  try {
    const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as {
      exp?: unknown;
    };

    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0
      ? payload.exp * 1000
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Creates a typed callback for exchanging a Teams SSO token with a backend
 * endpoint that performs OBO and returns a Graph token.
 */
export function createBackendTokenExchange(options: CreateBackendTokenExchangeOptions) {
  const fetchFn = options.fetchFn ?? fetch;

  return async ({
    ssoToken,
    scopes,
  }: ExchangeForGraphTokenParams): Promise<BackendTokenExchangeResponse> => {
    const response = await fetchFn(options.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ssoToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ scopes }),
    });

    const payload = await response
      .json()
      .catch(() => ({ error: response.statusText || 'Token exchange failed' }));

    if (!response.ok) {
      const message = payload?.error || payload?.message || response.statusText;
      throw new Error(`Backend token exchange failed: ${message}`);
    }

    if (!payload?.accessToken) {
      throw new Error('Backend token exchange response did not include accessToken.');
    }

    return {
      accessToken: payload.accessToken,
      expiresAt: payload.expiresAt,
    };
  };
}

/**
 * Teams-hosted auth provider for Graph Toolkit React.
 *
 * This provider does not perform Teams interactive login itself.
 * The consumer application must handle TeamsJS login/token acquisition and
 * provide callbacks for SSO token retrieval and backend Graph token exchange.
 */
export class TeamsHostedProvider implements IProvider {
  private readonly defaultScopes: string[];
  private readonly getTeamsSsoTokenFn: (scopes: string[]) => Promise<string>;
  private readonly exchangeForGraphTokenFn: (
    params: ExchangeForGraphTokenParams
  ) => Promise<string | ExchangedGraphToken>;
  private readonly refreshSkewMs: number;
  private readonly getAccountIdFn?: () => string | null | undefined;
  private state: ProviderState = 'SignedOut';
  private listeners: StateListener[] = [];
  private readonly tokenCache = new Map<string, CachedToken>();
  private readonly pendingTokenRequests = new Map<string, Promise<string>>();
  /** Advanced on every sign-out so requests started before it cannot sign the provider back in. */
  private sessionId = 0;
  /** Set by `logout()` and cleared by `login()`. While set, no Graph token is requested. */
  private isLoggedOut = false;

  constructor(options: TeamsHostedProviderOptions) {
    if (!options.defaultScopes || options.defaultScopes.length === 0) {
      throw new Error('TeamsHostedProvider requires at least one default scope.');
    }

    this.defaultScopes = [...new Set(options.defaultScopes)];
    this.getTeamsSsoTokenFn = options.getTeamsSsoToken;
    this.exchangeForGraphTokenFn = options.exchangeForGraphToken;
    this.refreshSkewMs = options.refreshSkewMs ?? DEFAULT_REFRESH_SKEW_MS;
    this.getAccountIdFn = options.getAccountId;
  }

  /**
   * Signs in by acquiring a Graph token for the default scopes.
   *
   * A call that is still pending when `logout()` runs is rejected and leaves the state
   * to the sign-out, and to any `login()` that follows it.
   */
  async login(): Promise<void> {
    this.isLoggedOut = false;
    const sessionId = this.sessionId;

    try {
      await this.getAccessToken();

      if (sessionId !== this.sessionId) {
        throw new Error(SIGNED_OUT_DURING_REQUEST_MESSAGE);
      }

      this.setState('SignedIn');
    } catch (error) {
      // Only the session this call started in is ended. After a sign-out, a newer
      // `login()` may already be running and must not be torn down by this one failing.
      if (sessionId === this.sessionId) {
        this.endSession();
        this.setState('SignedOut');
      }

      throw error;
    }
  }

  async logout(): Promise<void> {
    this.isLoggedOut = true;
    this.endSession();
    this.setState('SignedOut');

    // Remove cached person data before the caller can sign in as another account
    await clearPersonCache();
  }

  /**
   * Returns a Graph token for the requested scopes.
   *
   * Tokens are reused until shortly before they expire, and concurrent calls for the same
   * scopes share one SSO and exchange round trip. A call that is still pending when
   * `logout()` runs is rejected instead of signing the provider back in, and so is every
   * call made after `logout()` until `login()` is called again: a component that is still
   * loading data when the user signs out must not sign them back in.
   */
  async getAccessToken(scopes?: string[]): Promise<string> {
    if (this.isLoggedOut) {
      throw new Error('The provider is signed out. Call login() before requesting a Graph token.');
    }

    const targetScopes = this.normalizeScopes(scopes);
    const cacheKey = this.buildScopeKey(targetScopes);
    const cached = this.tokenCache.get(cacheKey);

    if (cached && this.isTokenValid(cached)) {
      return cached.accessToken;
    }

    const pending = this.pendingTokenRequests.get(cacheKey);
    if (pending) {
      return pending;
    }

    const request = this.requestToken(targetScopes, cacheKey, this.sessionId);
    this.pendingTokenRequests.set(cacheKey, request);

    const forget = () => {
      if (this.pendingTokenRequests.get(cacheKey) === request) {
        this.pendingTokenRequests.delete(cacheKey);
      }
    };
    request.then(forget, forget);

    return request;
  }

  getState(): ProviderState {
    return this.state;
  }

  /**
   * Returns the account identifier supplied through the `getAccountId` option while
   * signed in, used to keep cached person data separate per account. Returns `null`
   * when signed out.
   */
  getAccountId(): string | null {
    if (this.state !== 'SignedIn') {
      return null;
    }

    return this.getAccountIdFn?.() ?? null;
  }

  onStateChanged(handler: () => void): void {
    this.listeners.push(handler);
  }

  removeStateChangedHandler(handler: () => void): void {
    this.listeners = this.listeners.filter((listener) => listener !== handler);
  }

  private normalizeScopes(scopes?: string[]): string[] {
    const source = scopes && scopes.length > 0 ? scopes : this.defaultScopes;
    const deduplicated = [...new Set(source.filter(Boolean))];

    if (deduplicated.length === 0) {
      throw new Error('At least one scope is required to request a Graph token.');
    }

    return deduplicated;
  }

  private buildScopeKey(scopes: string[]): string {
    return [...scopes].sort().join(' ');
  }

  private async requestToken(scopes: string[], cacheKey: string, sessionId: number): Promise<string> {
    const ssoToken = await this.getTeamsSsoTokenFn(scopes);
    if (!ssoToken) {
      throw new Error('Teams SSO token acquisition returned empty token.');
    }

    const exchanged = await this.exchangeForGraphTokenFn({ ssoToken, scopes });
    const normalized = this.normalizeExchangedToken(exchanged);

    if (sessionId !== this.sessionId) {
      throw new Error(SIGNED_OUT_DURING_REQUEST_MESSAGE);
    }

    this.tokenCache.set(cacheKey, normalized);
    this.setState('SignedIn');

    return normalized.accessToken;
  }

  private isTokenValid(token: CachedToken): boolean {
    return Date.now() + this.refreshSkewMs < token.expiresAtMs;
  }

  private normalizeExchangedToken(token: string | ExchangedGraphToken): CachedToken {
    const accessToken = typeof token === 'string' ? token : token?.accessToken;

    if (!accessToken) {
      throw new Error('Graph token exchange returned empty access token.');
    }

    const reportedExpiryMs = typeof token === 'string' ? undefined : toEpochMs(token.expiresAt);

    return {
      accessToken,
      expiresAtMs:
        reportedExpiryMs ??
        readJwtExpiryMs(accessToken) ??
        // Unknown expiry: reuse the token briefly instead of until sign-out, so an expired
        // token cannot keep failing Graph calls.
        Date.now() + this.refreshSkewMs + UNKNOWN_EXPIRY_TOKEN_LIFETIME_MS,
    };
  }

  /** Drop cached tokens and detach requests that are still in flight. */
  private endSession(): void {
    this.sessionId += 1;
    this.tokenCache.clear();
    this.pendingTokenRequests.clear();
  }

  private setState(nextState: ProviderState): void {
    if (this.state === nextState) {
      return;
    }

    this.state = nextState;
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // ignore listener errors
      }
    }
  }
}
