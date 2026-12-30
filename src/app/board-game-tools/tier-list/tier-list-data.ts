export const TIERS = ['S', 'A', 'B', 'C', 'D', 'E'] as const;
export type Tier = typeof TIERS[number];
/** A tier, or the holding area for games not placed yet. */
export type TierRow = Tier | 'unranked';
export const TIER_ROWS: readonly TierRow[] = [...TIERS, 'unranked'];

export interface TierGame {
  bggId: number;
  name: string;
  /** BoardGameGeek image URL; null when BGG has no image. */
  thumbnail: string | null;
}

export type TierBoard = Record<TierRow, TierGame[]>;

export function emptyBoard(): TierBoard {
  return { S: [], A: [], B: [], C: [], D: [], E: [], unranked: [] };
}

export function boardGames(board: TierBoard): TierGame[] {
  return TIER_ROWS.flatMap(row => board[row]);
}

/** Adds games to the unranked row, skipping any already on the board. */
export function addGames(board: TierBoard, games: TierGame[]): TierBoard {
  const present = new Set(boardGames(board).map(game => game.bggId));
  const added = games.filter(game => !present.has(game.bggId));
  return added.length ? { ...board, unranked: [...board.unranked, ...added] } : board;
}

export function removeGame(board: TierBoard, bggId: number): TierBoard {
  const next = emptyBoard();
  for (const row of TIER_ROWS) next[row] = board[row].filter(game => game.bggId !== bggId);
  return next;
}

/** Puts a game at an index of a row (the end by default), taking it out of its current row. */
export function moveGame(board: TierBoard, bggId: number, to: TierRow, index = Infinity): TierBoard {
  const game = boardGames(board).find(g => g.bggId === bggId);
  if (!game) return board;
  const next = removeGame(board, bggId);
  next[to].splice(index, 0, game);
  return next;
}

/** Reads a stored board, dropping anything malformed or duplicated. */
export function parseBoard(value: unknown): TierBoard {
  const board = emptyBoard();
  const source = (value ?? {}) as Partial<Record<TierRow, unknown>>;
  const seen = new Set<number>();
  for (const row of TIER_ROWS) {
    const games = source[row];
    if (!Array.isArray(games)) continue;
    for (const game of games) {
      if (!Number.isInteger(game?.bggId) || typeof game.name !== 'string' || seen.has(game.bggId)) continue;
      seen.add(game.bggId);
      board[row].push({
        bggId: game.bggId,
        name: game.name,
        thumbnail: typeof game.thumbnail === 'string' ? game.thumbnail : null,
      });
    }
  }
  return board;
}
