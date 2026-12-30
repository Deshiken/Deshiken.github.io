import { Component, inject, signal } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { GameSearchComponent } from '../../../shared/components/game-search/game-search.component';
import { AddResult, GameSearchResult, UserGamesService } from '../../../shared/services/user-games.service';

/** Search BGG's base games by name and add one to the user's games. Closes with the AddResult when a game was added. */
@Component({
  selector: 'app-add-game-modal',
  templateUrl: './add-game-modal.component.html',
  standalone: true,
  imports: [GameSearchComponent],
})
export class AddGameModalComponent {
  readonly modal = inject(NgbActiveModal);
  private readonly userGames = inject(UserGamesService);

  adding = signal<GameSearchResult | null>(null);
  error = signal<string | null>(null);
  /** Set when the chosen game is already in the user's list. */
  notice = signal<string | null>(null);

  clearMessages(): void {
    this.error.set(null);
    this.notice.set(null);
  }

  async select(game: GameSearchResult): Promise<void> {
    if (this.adding()) return;
    this.adding.set(game);
    this.clearMessages();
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
}
