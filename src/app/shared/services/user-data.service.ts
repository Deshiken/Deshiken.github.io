import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { BackendService } from './backend.service';

/**
 * Per-user JSON storage in the `user_data` table (see migrations/).
 * Keys match the existing localStorage keys, e.g. 'savedDraftList'.
 * Row-level security limits every query to the signed-in user's own rows.
 */
@Injectable({ providedIn: 'root' })
export class UserDataService {
  private readonly backend = inject(BackendService);
  private readonly auth = inject(AuthService);

  /** True when values can be saved to the backend (configured and signed in). */
  get available(): boolean {
    return this.backend.enabled && this.auth.isSignedIn();
  }

  async load<T>(key: string): Promise<T | null> {
    const { data, error } = await this.backend.require()
      .from('user_data')
      .select('value')
      .eq('key', key)
      .maybeSingle();
    if (error) throw error;
    return (data?.value as T | undefined) ?? null;
  }

  async save<T>(key: string, value: T): Promise<void> {
    const { error } = await this.backend.require()
      .from('user_data')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'owner_id,key' });
    if (error) throw error;
  }

  async remove(key: string): Promise<void> {
    const { error } = await this.backend.require().from('user_data').delete().eq('key', key);
    if (error) throw error;
  }
}
