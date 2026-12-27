/**
 * Native MSAL browser provider for Graph Toolkit React
 */

import type { AccountInfo, IPublicClientApplication, RedirectRequest, SilentRequest } from '@azure/msal-browser';
import { IProvider, ProviderState } from './IProvider';
import { clearPersonCache } from '../utils/personCache';

/**
 * Detects MSAL's `InteractionRequiredAuthError` without importing the class.
 *
 * An `instanceof` check only works when this library and the consuming app share the
 * exact same copy of `@azure/msal-browser`. Matching on the error name works across
 * copies and keeps `@azure/msal-browser` a types-only (truly optional) dependency.
 *
 * @param error - The error thrown by `acquireTokenSilent`
 * @returns True when MSAL requires user interaction to issue the token
 */
/** Value of MSAL's `EventType.ACTIVE_ACCOUNT_CHANGED`, inlined to avoid a runtime import. */
const MSAL_ACTIVE_ACCOUNT_CHANGED_EVENT = 'msal:activeAccountChanged';

const isInteractionRequiredError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { name?: unknown }).name === 'InteractionRequiredAuthError';

/** MSAL's error code for starting an interaction while another one is still running. */
const MSAL_INTERACTION_IN_PROGRESS_CODE = 'interaction_in_progress';

const isInteractionInProgressError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  (error as { errorCode?: unknown }).errorCode === MSAL_INTERACTION_IN_PROGRESS_CODE;

const buildScopeKey = (scopes: string[]): string =>
  [...new Set(scopes.map((scope) => scope.toLowerCase()))].sort().join(' ');

/**
 * Details passed to {@link MsalBrowserProviderOptions.onInteractionRequired}.
 */
export interface MsalInteractionRequiredContext {
  /**
   * The scopes the token was requested for.
   */
  scopes: string[];
  /**
   * The error MSAL raised for the silent token request.
   */
  error: unknown;
}

/**
 * Options for {@link MsalBrowserProvider}.
 */
export interface MsalBrowserProviderOptions {
  /**
   * Called before the provider leaves the page for an interactive token request, which
   * happens when a token can no longer be acquired silently (for example after the
   * session expired or when new consent is needed).
   *
   * Use it to save unsaved work or to ask the user first. Return `false` (or a promise
   * resolving to `false`) to stay on the page: the token request then fails with MSAL's
   * original error and the app can call `login()` when it is ready. Concurrent token
   * requests share a single call, and after a `false` answer the callback is not called
   * again for the same scopes until `login()` is called: later token requests fail with
   * MSAL's error straight away, so the user is not asked over and over.
   */
  onInteractionRequired?: (
    context: MsalInteractionRequiredContext
  ) => boolean | void | Promise<boolean | void>;
}

/**
 * Error indicating that an interactive redirect has been initiated and token acquisition
 * will continue after navigation completes.
 */
export class RedirectInProgressError extends Error {
  /**
   * Creates a new instance of RedirectInProgressError.
   *
   * @param message - A human-readable description of the redirect state.
   */
  constructor(message: string) {
    super(message);
    this.name = 'RedirectInProgressError';
  }
}

export class MsalBrowserProvider implements IProvider {
  private readonly msalInstance: IPublicClientApplication;
  private readonly defaultScopes: string[];
  private account: AccountInfo | null = null;
  private state: ProviderState = 'Loading';
  private listeners: Array<() => void> = [];
  private isListeningForAccountChanges = false;
  private readonly onInteractionRequired?: MsalBrowserProviderOptions['onInteractionRequired'];
  /** The interactive redirect currently being started, shared by concurrent token requests. */
  private pendingInteraction: Promise<boolean> | null = null;
  /** Account and scope sets for which the app answered `false` in `onInteractionRequired`. */
  private readonly declinedInteractions = new Set<string>();
  /** Whether this provider has started a redirect that is now leaving the page. */
  private hasStartedRedirect = false;

  constructor(
    msalInstance: IPublicClientApplication,
    defaultScopes: string[],
    options?: MsalBrowserProviderOptions
  ) {
    this.msalInstance = msalInstance;
    this.defaultScopes = defaultScopes;
    this.onInteractionRequired = options?.onInteractionRequired;
  }

  /**
   * Initializes MSAL, completes a pending redirect and resolves the signed-in account.
   *
   * The provider always leaves the `Loading` state, and the original error is rethrown
   * so the app can surface it:
   * - If MSAL itself fails to initialize, the state becomes `SignedOut`. MSAL cannot issue
   *   tokens in that case, so a cached account is deliberately not reported as signed in.
   * - If only redirect handling fails, the state is resolved from any cached account
   *   (otherwise `SignedOut`).
   */
  async initialize(): Promise<void> {
    try {
      await this.msalInstance.initialize();
    } catch (error) {
      this.account = null;
      this.setState('SignedOut');
      throw error;
    }

    this.listenForAccountChanges();

    let redirectError: unknown;
    let hasRedirectError = false;

    try {
      const response = await this.msalInstance.handleRedirectPromise();
      if (response?.account) {
        this.account = response.account;
        this.msalInstance.setActiveAccount(this.account);
        this.setState('SignedIn');
        return;
      }
    } catch (error) {
      redirectError = error;
      hasRedirectError = true;
    }

    try {
      const active = this.msalInstance.getActiveAccount();
      const accounts = this.msalInstance.getAllAccounts();

      this.account = active ?? accounts[0] ?? null;
      if (this.account) {
        this.msalInstance.setActiveAccount(this.account);
      }
    } catch (error) {
      this.account = null;
      if (!hasRedirectError) {
        redirectError = error;
        hasRedirectError = true;
      }
    }

    this.setState(this.account ? 'SignedIn' : 'SignedOut');

    if (hasRedirectError) {
      throw redirectError;
    }
  }

  async login(): Promise<void> {
    const request: RedirectRequest = { scopes: this.defaultScopes };
    // An explicit sign-in is the app's go-ahead for interaction again
    this.declinedInteractions.clear();

    const hadStartedRedirect = this.hasStartedRedirect;
    this.markRedirectStarted();

    try {
      await this.msalInstance.loginRedirect(request);
    } catch (error) {
      this.hasStartedRedirect = hadStartedRedirect;
      throw error;
    }
  }

  async logout(): Promise<void> {
    const account = this.msalInstance.getActiveAccount() ?? this.account ?? undefined;

    // Clear cached account and update provider state before starting logout redirect
    this.declinedInteractions.clear();
    this.account = null;
    this.msalInstance.setActiveAccount(null);
    this.setState('SignedOut');

    // The redirect navigates away, so remove cached person data before starting it
    await clearPersonCache();

    await this.msalInstance.logoutRedirect({ account });
  }

  /**
   * Returns a Graph token, acquired silently when possible.
   *
   * When MSAL requires user interaction, the provider starts a single redirect, however
   * many components asked for a token at the same time, and every caller is rejected with
   * a {@link RedirectInProgressError}. Use the `onInteractionRequired` option to run code
   * before the page is left, or to prevent the redirect.
   *
   * If MSAL reports that an interaction is already in progress and this provider did not
   * start it, MSAL's error is thrown unchanged so the app can recover from an interaction
   * that was abandoned (for example with the browser's Back button).
   */
  async getAccessToken(scopes?: string[]): Promise<string> {
    const targetScopes = scopes && scopes.length > 0 ? scopes : this.defaultScopes;
    const account = this.msalInstance.getActiveAccount() ?? this.account;

    if (!account) {
      throw new Error('No active account. User must sign in first.');
    }

    const silentRequest: SilentRequest = {
      scopes: targetScopes,
      account,
    };

    try {
      const response = await this.msalInstance.acquireTokenSilent(silentRequest);
      return response.accessToken;
    } catch (error) {
      if (isInteractionRequiredError(error)) {
        const redirecting = await this.startInteraction({ scopes: targetScopes, account }, error);

        if (redirecting) {
          throw new RedirectInProgressError('Redirecting for interactive token acquisition.');
        }
      }

      throw error;
    }
  }

  /**
   * Start the interactive redirect unless one is already being started.
   *
   * @param request - The redirect request for the first caller
   * @param error - The interaction-required error raised by the silent request
   * @returns True when a redirect is under way, false when the app prevented it
   */
  private startInteraction(request: RedirectRequest, error: unknown): Promise<boolean> {
    if (this.pendingInteraction) {
      return this.pendingInteraction;
    }

    const interactionKey = `${request.account?.homeAccountId ?? ''}|${buildScopeKey(request.scopes)}`;

    // The app already said no for these scopes; do not ask again on every token request
    if (this.declinedInteractions.has(interactionKey)) {
      return Promise.resolve(false);
    }

    const interaction = (async () => {
      if (this.onInteractionRequired) {
        const proceed = await this.onInteractionRequired({ scopes: request.scopes, error });
        if (proceed === false) {
          this.declinedInteractions.add(interactionKey);
          return false;
        }
      }

      try {
        await this.msalInstance.acquireTokenRedirect(request);
        this.markRedirectStarted();
      } catch (redirectError) {
        // Only a redirect this provider started is known to be leaving the page. MSAL
        // raises the same error for an interaction that was abandoned and never finished,
        // which the app can only recover from when it sees MSAL's own error.
        if (!isInteractionInProgressError(redirectError) || !this.hasStartedRedirect) {
          throw redirectError;
        }
      }

      return true;
    })();

    this.pendingInteraction = interaction;

    const release = () => {
      if (this.pendingInteraction === interaction) {
        this.pendingInteraction = null;
      }
    };
    interaction.then(release, release);

    return interaction;
  }

  /**
   * Remember that this provider started a redirect. The page normally unloads next; when
   * the user comes back to it from the browser's back/forward cache, the redirect is over.
   */
  private markRedirectStarted(): void {
    if (this.hasStartedRedirect) {
      return;
    }

    this.hasStartedRedirect = true;

    if (typeof window !== 'undefined') {
      window.addEventListener(
        'pageshow',
        (event) => {
          if (event.persisted) {
            this.hasStartedRedirect = false;
          }
        },
        { once: true }
      );
    }
  }

  getState(): ProviderState {
    return this.state;
  }

  /**
   * Returns the MSAL home account ID of the signed-in account, used to keep cached
   * person data separate per account. Returns `null` unless the provider is signed in.
   */
  getAccountId(): string | null {
    if (this.state !== 'SignedIn') {
      return null;
    }

    const account = this.msalInstance.getActiveAccount() ?? this.account;
    return account?.homeAccountId ?? null;
  }

  onStateChanged(handler: () => void): void {
    this.listeners.push(handler);
  }

  removeStateChangedHandler(handler: () => void): void {
    this.listeners = this.listeners.filter((listener) => listener !== handler);
  }

  /**
   * Follow MSAL's active account when the app changes it (for example through
   * `setActiveAccount` in a multi-account app), so account-scoped data is reloaded.
   * Clearing the active account signs the provider out instead of keeping the
   * previous account as a fallback.
   */
  private listenForAccountChanges(): void {
    if (this.isListeningForAccountChanges) {
      return;
    }

    this.isListeningForAccountChanges = true;
    this.msalInstance.addEventCallback?.((event) => {
      if (event.eventType !== MSAL_ACTIVE_ACCOUNT_CHANGED_EVENT) {
        return;
      }

      this.account = this.msalInstance.getActiveAccount();
      this.setState(this.account ? 'SignedIn' : 'SignedOut');
    });
  }

  private setState(next: ProviderState): void {
    this.state = next;
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Ignore listener errors
      }
    }
  }
}
