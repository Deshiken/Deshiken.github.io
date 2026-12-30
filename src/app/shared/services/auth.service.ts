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

  /** A fresh JWT for the signed-in user, to authorize calls to our own /api server. */
  async getToken(): Promise<string> {
    const { data, error } = await this.backend.require().auth.token();
    if (error || !data?.token) throw error ?? new Error('Please sign in again.');
    return data.token;
  }

  async signOut(): Promise<void> {
    const { error } = await this.backend.require().auth.signOut();
    if (error) throw error;
  }
}
