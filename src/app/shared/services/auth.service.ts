import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import type { BackendClient } from '@aws-amplifygen3/backend-client-js';
import { BackendService } from './backend.service';

type SessionState = ReturnType<BackendClient['auth']['$store']['get']>;

/** Sign-in state and actions, exposed as Angular signals. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly backend = inject(BackendService);
  private readonly state = signal<SessionState | null>(null);

  readonly user = computed(() => this.state()?.data?.user ?? null);
  readonly isSignedIn = computed(() => this.user() !== null);
  readonly isPending = computed(() => this.state()?.isPending ?? false);
  readonly enabled = this.backend.enabled;

  constructor() {
    const auth = this.backend.client?.auth;
    if (!auth) return;
    this.state.set(auth.$store.get());
    const unsubscribe = auth.$store.subscribe(value => this.state.set(value));
    inject(DestroyRef).onDestroy(unsubscribe);
  }

  async signUp(email: string, password: string, name?: string): Promise<void> {
    const { data, error } = await this.backend.require().auth.signUp.email({ email, password, name });
    if (error) throw error;
    // With email verification on, there is no session until the link is clicked.
    if (!data.session) throw new Error('Check your email to verify your account, then sign in.');
  }

  async signIn(email: string, password: string): Promise<void> {
    const { data, error } = await this.backend.require().auth.signIn.email({ email, password });
    if (error) throw error;
    if (data?.twoFactorRedirect) throw new Error('Two-factor sign-in is not supported yet.');
  }

  private cachedToken: { token: string; expiresAt: number; userId: string } | null = null;

  /** A JWT for the signed-in user, to authorize calls to our own /api server. Reused until near expiry. */
  async getToken(): Promise<string> {
    const userId = this.user()?.id;
    const cached = this.cachedToken;
    if (cached && cached.userId === userId && Date.now() < cached.expiresAt) return cached.token;

    const { data, error } = await this.backend.require().auth.token();
    if (error || !data?.token) throw error ?? new Error('Please sign in again.');
    this.cachedToken = { token: data.token, expiresAt: tokenExpiry(data.token), userId: userId ?? '' };
    return data.token;
  }

  async signOut(): Promise<void> {
    this.cachedToken = null;
    const { error } = await this.backend.require().auth.signOut();
    if (error) throw error;
  }
}

/** When to stop reusing a JWT: a minute before its `exp`, or right away if it can't be read. */
function tokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' ? payload.exp * 1000 - 60_000 : 0;
  } catch {
    return 0;
  }
}
