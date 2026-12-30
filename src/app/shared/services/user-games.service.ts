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

export interface GameSearchResult {
  id: number;
  name: string;
  year: number | null;
}

/** What a game card needs: BGG id, name and BGG image. */
export type GameSummary = Pick<UserGame, 'bgg_id' | 'name' | 'thumbnail'>;

export interface AddResult {
  added: boolean;
  alreadyAdded?: boolean;
  name: string;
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

  /** Removes one game from the user's list (row-level security limits it to their own rows). */
  async remove(bggId: number): Promise<void> {
    const { error } = await this.backend.require().from('user_games').delete().eq('bgg_id', bggId);
    if (error) throw error;
  }

  /** Imports the owned base games of a BGG user via our /api server (it holds the BGG token). */
  importFromBgg(bggUsername: string): Promise<ImportResult> {
    return this.callApi<ImportResult>('/api/bgg/import', { method: 'POST', body: { username: bggUsername } });
  }

  /** Up to 10 base games whose names match the query (searched on our server). Works signed out. */
  async search(query: string, signal?: AbortSignal): Promise<GameSearchResult[]> {
    const { results } = await this.callApi<{ results: GameSearchResult[] }>(
      `/api/bgg/search?q=${encodeURIComponent(query)}`, { signal, anonymous: true });
    return results;
  }

  /** Name and image of any base game, without adding it to the user's games. Works signed out. */
  async lookup(bggId: number): Promise<GameSummary> {
    const { game } = await this.callApi<{ game: GameSummary }>(`/api/bgg/game?id=${bggId}`, { anonymous: true });
    return game;
  }

  /** Adds one game (details fetched from BGG on our server) to the user's games. */
  addGame(bggId: number): Promise<AddResult> {
    return this.callApi<AddResult>('/api/bgg/add', { method: 'POST', body: { id: bggId } });
  }

  private async callApi<T>(
    path: string,
    options: { method?: string; body?: unknown; signal?: AbortSignal; anonymous?: boolean } = {},
  ): Promise<T> {
    const token = options.anonymous ? null : await this.auth.getToken();
    let response: Response;
    try {
      response = await fetch(path, {
        method: options.method ?? 'GET',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: options.signal,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      throw new Error('Could not reach the server. Check your connection and try again.');
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status}).`);
    return body as T;
  }
}
