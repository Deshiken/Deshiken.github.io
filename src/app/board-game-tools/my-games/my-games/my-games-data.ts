import type { UserGame } from '../../../shared/services/user-games.service';

/** A game as the My Games and Random Game pages display it. */
export interface Game {
  bggId: number,
  name: string,
  playerCount: {
    /** 0 when BoardGameGeek doesn't say. */
    minimumNumberOfPlayers: number,
    /** 0 when BoardGameGeek doesn't say. */
    maximumNumberOfPlayers: number
  },
  length?: GameLength
  /** BoardGameGeek categories. */
  categories: string[];
  /** BoardGameGeek mechanics. */
  mechanics: string[];
  thumbnail?: string;
  bggLink: string
}

export enum GameLength {
  Short = 'Short',
  Medium = 'Medium',
  Long = 'Long',
  ExtraLong = 'Extra Long'
}

/** Turns a stored game (public.user_games) into the shape the pages render. */
export function toGame(row: UserGame): Game {
  return {
    bggId: row.bgg_id,
    name: row.name,
    playerCount: {
      minimumNumberOfPlayers: row.min_players ?? 0,
      maximumNumberOfPlayers: row.max_players ?? 0,
    },
    length: lengthFromMinutes(row.playing_time),
    categories: row.categories,
    mechanics: row.mechanics,
    thumbnail: row.thumbnail ?? undefined,
    bggLink: `https://boardgamegeek.com/boardgame/${row.bgg_id}`,
  };
}

function lengthFromMinutes(minutes: number | null): GameLength | undefined {
  if (!minutes) return undefined;
  if (minutes < 45) return GameLength.Short;
  if (minutes <= 90) return GameLength.Medium;
  if (minutes <= 180) return GameLength.Long;
  return GameLength.ExtraLong;
}

/** "1–4", "2", or "Unknown". */
export function playerCountText(game: Game): string {
  const { minimumNumberOfPlayers: min, maximumNumberOfPlayers: max } = game.playerCount;
  if (!min && !max) return 'Unknown';
  if (!max || min === max) return `${min || max}`;
  return `${min || 1}–${max}`;
}
