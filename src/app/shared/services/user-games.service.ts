import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { BackendService } from './backend.service';

/** A row of public.user_games (see migrations/). */
export interface UserGame {
  bgg_id: number;
  name: string;
  year_published: number | null;
  min_players: number | null;
  max_players: number | null;
  playing_time: number | null;
  thumbnail: string | null;
  categories: string[];
  mechanics: string[];
}

export interface ImportResult {
  imported: number;
  message?: string;
}

/** The signed-in user's games imported from BoardGameGeek. */
@Injectable({ providedIn: 'root' })
export class UserGamesService {
  private readonly backend = inject(BackendService);
  private readonly auth = inject(AuthService);

  async list(): Promise<UserGame[]> {
    const { data, error } = await this.backend.require()
      .from('user_games')
      .select('bgg_id, name, year_published, min_players, max_players, playing_time, thumbnail, categories, mechanics')
      .order('name');
    if (error) throw error;
    return (data ?? []) as UserGame[];
  }

  /** Imports the owned base games of a BGG user via our /api server (it holds the BGG token). */
  async importFromBgg(bggUsername: string): Promise<ImportResult> {
    const token = await this.auth.getToken();
    let response: Response;
    try {
      response = await fetch('/api/bgg/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ username: bggUsername }),
      });
    } catch {
      throw new Error('Could not reach the import service. Check your connection and try again.');
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? `Import failed (${response.status}).`);
    return body as ImportResult;
  }
}
