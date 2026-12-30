import { Component, OnInit, effect, inject, signal } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { AuthService } from '../../../shared/services/auth.service';
import { UserGame, UserGamesService } from '../../../shared/services/user-games.service';
import { AddGameModalComponent } from '../add-game-modal/add-game-modal.component';
import { BggImportModalComponent } from '../bgg-import-modal/bgg-import-modal.component';
import { Game, GameLength, gameData } from './our-games-data';

@Component({
    selector: 'app-our-games',
    templateUrl: './our-games.component.html',
    styleUrls: ['./our-games.component.scss'],
    standalone: false
})

export class OurGamesComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly userGames = inject(UserGamesService);
  private readonly modalService = inject(NgbModal);

  /** The built-in list, shown until the signed-in user has imported games. */
  gameData = gameData;
  /** The signed-in user's imported games, or null when there are none (or signed out). */
  importedGames = signal<Game[] | null>(null);
  loadError = signal<string | null>(null);

  sortOptions = SortOption;
  sortOption: SortOption = SortOption.Alphabetical;

  constructor() {
    // Load the user's games whenever someone signs in; drop them on sign-out.
    effect(() => {
      if (this.auth.isSignedIn()) {
        void this.loadImportedGames();
      } else {
        this.importedGames.set(null);
      }
    });
  }

  ngOnInit() {
    this.sortGameList(this.sortOption);
  }

  get games(): Game[] {
    return this.importedGames() ?? this.gameData;
  }

  async loadImportedGames(): Promise<void> {
    this.loadError.set(null);
    try {
      const rows = await this.userGames.list();
      this.importedGames.set(rows.length ? rows.map(toGame) : null);
    } catch (e) {
      this.loadError.set('Your imported games could not be loaded. Please refresh to try again.');
      console.error(e);
    }
  }

  openAddGame(): void {
    const ref = this.modalService.open(AddGameModalComponent, { backdrop: 'static' });
    ref.result.then(
      result => { if (result?.added) void this.loadImportedGames(); },
      () => { /* dismissed */ },
    );
  }

  openImport(): void {
    const ref = this.modalService.open(BggImportModalComponent, { backdrop: 'static' });
    ref.result.then(
      result => { if (result?.imported) void this.loadImportedGames(); },
      () => { /* dismissed */ },
    );
  }

  playerCountText(game: Game): string {
    const { minimumNumberOfPlayers: min, maximumNumberOfPlayers: max } = game.playerCount;
    if (!min && !max) return 'Unknown';
    if (!max || min === max) return `${min || max}`;
    return `${min || 1}–${max}`;
  }

  sortOptionChangeEvent(event: any) {
    console.log('Sort option changed to: ', event.target.value);
    this.sortGameList(event.target.value);
    this.sortOption = event.target.value;
  }

  sortGameList(sortOption: SortOption) {
    switch (sortOption) {
      case SortOption.Alphabetical:
        return this.gameData.sort((a, b) => a.name.localeCompare(b.name));
      default:
        return this.gameData;
      // Add more cases for other sort options
    }   
  }
  
  removeGame(game: Game) {
    this.gameData = this.gameData.filter(g => g !== game);
  }
}

/** Turns a stored BGG game into the card shape the page already renders. */
function toGame(row: UserGame): Game {
  return {
    name: row.name,
    playerCount: {
      minimumNumberOfPlayers: row.min_players ?? 0,
      maximumNumberOfPlayers: row.max_players ?? 0,
    },
    length: lengthFromMinutes(row.playing_time),
    gameStyles: [],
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

enum SortOption {
  Alphabetical = "Alphabetical",
  SpellCostHighest = "Spell Cost Highest",
  SpellCostLowest = "Spell Cost Lowest",
  PreparedSpells = "Prepared Spells",
  InstantSpells = "Instant Spells",
  CombatSpells = "Combat Spells",
}
