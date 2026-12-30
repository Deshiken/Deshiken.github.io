import { Injectable, inject } from '@angular/core';
import { BackendService } from './backend.service';

/** A saved tier list as shown in the list picker. */
export interface TierListSummary {
  id: string;
  name: string;
  updated_at: string;
}

/**
 * The signed-in user's named tier lists (public.user_tier_lists, see migrations/).
 * Row-level security limits every query to their own rows.
 */
@Injectable({ providedIn: 'root' })
export class UserTierListsService {
  private readonly backend = inject(BackendService);

  /** Most recently saved first. */
  async list(): Promise<TierListSummary[]> {
    const { data, error } = await this.backend.require()
      .from('user_tier_lists')
      .select('id, name, updated_at')
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as TierListSummary[];
  }

  async load(id: string): Promise<{ name: string; board: unknown }> {
    const { data, error } = await this.backend.require()
      .from('user_tier_lists')
      .select('name, board')
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Tier list not found.');
    return data as { name: string; board: unknown };
  }

  /** Creates the list, or updates it if this id was saved before. */
  async save(id: string, name: string, board: unknown): Promise<TierListSummary> {
    const summary = { id, name, updated_at: new Date().toISOString() };
    const { error } = await this.backend.require()
      .from('user_tier_lists')
      .upsert({ ...summary, board }, { onConflict: 'id' });
    if (error) throw error;
    return summary;
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.backend.require().from('user_tier_lists').delete().eq('id', id);
    if (error) throw error;
  }
}
