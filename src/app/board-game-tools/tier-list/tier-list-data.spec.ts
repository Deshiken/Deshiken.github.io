import { TierGame, addGames, emptyBoard, moveGame, parseBoard, removeGame } from './tier-list-data';

const game = (bggId: number): TierGame => ({ bggId, name: `Game ${bggId}`, thumbnail: null });

describe('tier list data', () => {
  it('adds new games to unranked and skips ones already on the board', () => {
    const board = { ...emptyBoard(), S: [game(1)] };
    const next = addGames(board, [game(1), game(2)]);
    expect(next.S).toEqual([game(1)]);
    expect(next.unranked).toEqual([game(2)]);
  });

  it('moves a game between rows at an index', () => {
    const board = { ...emptyBoard(), A: [game(1), game(2)], unranked: [game(3)] };
    const next = moveGame(board, 3, 'A', 1);
    expect(next.A.map(g => g.bggId)).toEqual([1, 3, 2]);
    expect(next.unranked).toEqual([]);
    expect(board.A.length).toBe(2);
  });

  it('reorders within a row', () => {
    const board = { ...emptyBoard(), A: [game(1), game(2), game(3)] };
    expect(moveGame(board, 1, 'A', 2).A.map(g => g.bggId)).toEqual([2, 3, 1]);
    expect(moveGame(board, 3, 'A', 0).A.map(g => g.bggId)).toEqual([3, 1, 2]);
  });

  it('removes a game', () => {
    expect(removeGame({ ...emptyBoard(), E: [game(1)] }, 1)).toEqual(emptyBoard());
  });

  it('drops malformed and duplicate entries when reading a stored board', () => {
    const parsed = parseBoard({ S: [game(1), { name: 'no id' }, null], B: [game(1)], C: 'nope', Z: [game(4)] });
    expect(parsed).toEqual({ ...emptyBoard(), S: [game(1)] });
    expect(parseBoard(null)).toEqual(emptyBoard());
  });
});
