import { Injectable } from '@angular/core';
import { BackendClient, createClient } from '@aws-amplifygen3/backend-client-js';
import { backendEnv } from '../../../environments/backend-env';

/** Holds the single Amplify Gen 3 backend client (auth + data API) for the app. */
@Injectable({ providedIn: 'root' })
export class BackendService {
  /** Null when the build had no backend URL/key (e.g. plain `ng serve`). */
  readonly client: BackendClient | null =
    backendEnv.url && backendEnv.publishableKey
      ? createClient(backendEnv.url, backendEnv.publishableKey)
      : null;

  get enabled(): boolean {
    return this.client !== null;
  }

  /** The client, or an error explaining why there isn't one. */
  require(): BackendClient {
    if (!this.client) {
      throw new Error('No backend configured. Start the app with `aws amplifygen3 local run`.');
    }
    return this.client;
  }
}
