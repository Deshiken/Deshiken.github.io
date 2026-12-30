import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { AddResult, GameSearchResult, UserGamesService } from '../../../shared/services/user-games.service';

const SEARCH_DELAY_MS = 150;

/** Search BGG's base games by name and add one to the user's games. Closes with the AddResult when a game was added. */
@Component({
  selector: 'app-add-game-modal',
  templateUrl: './add-game-modal.component.html',
  styleUrls: ['./add-game-modal.component.scss'],
  standalone: true,
  imports: [FormsModule],
})
export class AddGameModalComponent implements OnDestroy {
  readonly modal = inject(NgbActiveModal);
  private readonly userGames = inject(UserGamesService);

  query = '';
  results = signal<GameSearchResult[]>([]);
  activeIndex = signal(-1);
  searching = signal(false);
  adding = signal<GameSearchResult | null>(null);
  error = signal<string | null>(null);
  /** Set when the chosen game is already in the user's list. */
  notice = signal<string | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: AbortController | undefined;

  onQueryChange(): void {
    this.error.set(null);
    this.notice.set(null);
    clearTimeout(this.timer);
    this.inFlight?.abort();
    const q = this.query.trim();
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
      if (game) void this.select(game);
    }
  }

  async select(game: GameSearchResult): Promise<void> {
    if (this.adding()) return;
    this.adding.set(game);
    this.error.set(null);
    this.notice.set(null);
    try {
      const result: AddResult = await this.userGames.addGame(game.id);
      if (result.alreadyAdded) {
        this.notice.set(`${result.name} is already in your games.`);
      } else {
        this.modal.close(result);
      }
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.adding.set(null);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.inFlight?.abort();
  }
}
