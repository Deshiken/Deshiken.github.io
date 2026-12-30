import { Component, ElementRef, effect, inject, signal, ViewChild } from '@angular/core';
import { SharedModule } from "src/app/shared/shared.module";
import { Game, GameLength, toGame } from '../my-games/my-games/my-games-data';
import { RandomService } from 'src/app/shared/services/random.service';
import { AuthService } from 'src/app/shared/services/auth.service';
import { UserGamesService } from 'src/app/shared/services/user-games.service';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { KeyValuePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

@Component({
    selector: 'app-random-game-picker',
    imports: [SharedModule, KeyValuePipe, FormsModule, RouterLink],
    templateUrl: './random-game-picker.component.html',
    styleUrl: './random-game-picker.component.scss'
})
export class RandomGamePickerComponent {
  public randomService = inject(RandomService);
  public modalService = inject(NgbModal);
  readonly auth = inject(AuthService);
  private readonly userGames = inject(UserGamesService);

  @ViewChild('randomGameModal') randomGameModal!: ElementRef;
  /** All of the signed-in user's games; null until loaded (or when signed out). */
  allGames = signal<Game[] | null>(null);
  /** The games left after filters and removals: the pick comes from these. */
  gameList: Array<Game> = [];
  /** Filter choices, taken from the categories and mechanics in the user's games. */
  categoryOptions: string[] = [];
  mechanicOptions: string[] = [];
  loadError = signal<string | null>(null);
  readonly tagFilters: { kind: TagFilter; label: string }[] = [
    { kind: 'categories', label: 'Category' },
    { kind: 'mechanics', label: 'Mechanism' },
  ];
  GameLength = GameLength; // Expose the Enum to the template
  randomGame: Game | undefined = undefined;

  filterOptions: {
    gameLength?: GameLength;
    categories: string[];
    mechanics: string[];
    numberOfPlayers: {
      minimumNumberOfPlayers: number;
      maximumNumberOfPlayers: number;
    };
  } = {
    gameLength: undefined,
    categories: [],
    mechanics: [],
    numberOfPlayers: {
      minimumNumberOfPlayers: 1,
      maximumNumberOfPlayers: 10
    }
  }

  constructor() {
    effect(() => {
      if (this.auth.isSignedIn()) {
        void this.loadGames();
      } else {
        this.allGames.set(null);
        this.gameList = [];
      }
    });
  }

  async loadGames(): Promise<void> {
    this.loadError.set(null);
    try {
      const games = (await this.userGames.list()).map(toGame);
      this.allGames.set(games);
      this.categoryOptions = uniqueSorted(games.flatMap(game => game.categories));
      this.mechanicOptions = uniqueSorted(games.flatMap(game => game.mechanics));
      this.applyAllFilters();
    } catch (e) {
      this.loadError.set('Your games could not be loaded. Please refresh to try again.');
      console.error(e);
    }
  }

  pickRandomGame() {
    if (this.gameList.length === 0) return;
    this.randomGame = this.randomService.getRandomEntryFromArray(this.gameList);
    this.modalService.open(this.randomGameModal, { centered: true });
  }

  filterByGameLength(event: any) {
    this.filterOptions.gameLength = event.target.value || undefined;
    this.applyAllFilters();
  }

  optionsFor(kind: TagFilter): string[] {
    return kind === 'categories' ? this.categoryOptions : this.mechanicOptions;
  }

  addFilter(kind: TagFilter, event: any) {
    const value = event.target.value;
    if (value && !this.filterOptions[kind].includes(value)) {
      this.filterOptions[kind].push(value);
      this.applyAllFilters();
    }
    event.target.value = '';
  }

  removeFilter(kind: TagFilter, valueToRemove: string) {
    this.filterOptions[kind] = this.filterOptions[kind].filter(value => value !== valueToRemove);
    this.applyAllFilters();
  }

  applyAllFilters() {
    const { gameLength, categories, mechanics, numberOfPlayers } = this.filterOptions;
    this.gameList = (this.allGames() ?? []).filter(game => {
      const matchesLength = gameLength ? game.length === gameLength : true;
      const matchesCategory = categories.length > 0 ? categories.some(c => game.categories.includes(c)) : true;
      const matchesMechanic = mechanics.length > 0 ? mechanics.some(m => game.mechanics.includes(m)) : true;
      // A player count BoardGameGeek doesn't list (0) doesn't rule a game out.
      const { minimumNumberOfPlayers: min, maximumNumberOfPlayers: max } = game.playerCount;
      const matchesPlayerCount = (!min || min >= numberOfPlayers.minimumNumberOfPlayers)
        && (!max || max <= numberOfPlayers.maximumNumberOfPlayers);
      return matchesLength && matchesCategory && matchesMechanic && matchesPlayerCount;
    });
  }
}

type TagFilter = 'categories' | 'mechanics';

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}
