import { Component, ElementRef, OnDestroy, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GameSearchResult, UserGamesService } from '../../services/user-games.service';

const SEARCH_DELAY_MS = 150;

/** Type-ahead search over BGG's base games. Projected content (e.g. messages) shows under the input. */
@Component({
  selector: 'app-game-search',
  templateUrl: './game-search.component.html',
  styleUrls: ['./game-search.component.scss'],
  standalone: true,
  imports: [FormsModule],
})
export class GameSearchComponent implements OnDestroy {
  private readonly userGames = inject(UserGamesService);
  private readonly searchInput = viewChild.required<ElementRef<HTMLInputElement>>('searchInput');

  readonly label = input('Game name');
  /** Id of the chosen game while the parent handles it; blocks further input meanwhile. */
  readonly busyId = input<number | null>(null);
  readonly gameSelected = output<GameSearchResult>();
  readonly queryChanged = output<void>();

  query = signal('');
  results = signal<GameSearchResult[]>([]);
  activeIndex = signal(-1);
  searching = signal(false);
  error = signal<string | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: AbortController | undefined;

  onQueryChange(): void {
    this.queryChanged.emit();
    this.error.set(null);
    clearTimeout(this.timer);
    this.inFlight?.abort();
    const q = this.query().trim();
    if (!q) {
      this.results.set([]);
      this.searching.set(false);
      return;
    }
    this.searching.set(true);
    this.timer = setTimeout(() => void this.search(q), SEARCH_DELAY_MS);
  }

  private async search(q: string): Promise<void> {
    const controller = new AbortController();
    this.inFlight = controller;
    try {
      const results = await this.userGames.search(q, controller.signal);
      if (controller.signal.aborted) return; // a newer keystroke owns the list now
      this.results.set(results);
      this.activeIndex.set(results.length ? 0 : -1);
    } catch (e) {
      if (controller.signal.aborted) return;
      this.error.set(e instanceof Error ? e.message : String(e));
      this.results.set([]);
    } finally {
      if (this.inFlight === controller) this.searching.set(false);
    }
  }

  onKeydown(event: KeyboardEvent): void {
    const count = this.results().length;
    if (!count) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.update(i => (i + 1) % count);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.update(i => (i <= 0 ? count - 1 : i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const game = this.results()[this.activeIndex()];
      if (game) this.select(game);
    }
  }

  select(game: GameSearchResult): void {
    if (this.busyId() === null) this.gameSelected.emit(game);
  }

  /** Empties the search and returns focus to it, ready for the next game. */
  reset(): void {
    this.query.set('');
    this.onQueryChange();
    this.searchInput().nativeElement.focus();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.inFlight?.abort();
  }
}
