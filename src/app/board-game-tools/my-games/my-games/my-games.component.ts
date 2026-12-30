import { Component, effect, inject, signal } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { AuthService } from '../../../shared/services/auth.service';
import { UserGamesService } from '../../../shared/services/user-games.service';
import { AddGameModalComponent } from '../add-game-modal/add-game-modal.component';
import { BggImportModalComponent } from '../bgg-import-modal/bgg-import-modal.component';
import { Game, playerCountText, toGame } from './my-games-data';

@Component({
    selector: 'app-my-games',
    templateUrl: './my-games.component.html',
    styleUrls: ['./my-games.component.scss'],
    standalone: false
})

export class MyGamesComponent {
  readonly auth = inject(AuthService);
  private readonly userGames = inject(UserGamesService);
  private readonly modalService = inject(NgbModal);

  /** The signed-in user's games; null until loaded (or when signed out). */
  games = signal<Game[] | null>(null);
  loadError = signal<string | null>(null);
  /** BGG id of the game being removed, to disable its button meanwhile. */
  removingId = signal<number | null>(null);
  readonly playerCountText = playerCountText;

  constructor() {
    // Load the user's games whenever someone signs in; drop them on sign-out.
    effect(() => {
      if (this.auth.isSignedIn()) {
        void this.loadGames();
      } else {
        this.games.set(null);
      }
    });
  }

  async loadGames(): Promise<void> {
    this.loadError.set(null);
    try {
      this.games.set((await this.userGames.list()).map(toGame));
    } catch (e) {
      this.loadError.set('Your games could not be loaded. Please refresh to try again.');
      console.error(e);
    }
  }

  async removeGame(game: Game): Promise<void> {
    if (this.removingId() !== null) return;
    this.removingId.set(game.bggId);
    this.loadError.set(null);
    try {
      await this.userGames.remove(game.bggId);
      this.games.update(games => games?.filter(g => g.bggId !== game.bggId) ?? null);
    } catch (e) {
      this.loadError.set(`${game.name} could not be removed. Please try again.`);
      console.error(e);
    } finally {
      this.removingId.set(null);
    }
  }

  openAddGame(): void {
    const ref = this.modalService.open(AddGameModalComponent, { backdrop: 'static' });
    ref.result.then(
      result => { if (result?.added) void this.loadGames(); },
      () => { /* dismissed */ },
    );
  }

  openImport(): void {
    const ref = this.modalService.open(BggImportModalComponent, { backdrop: 'static' });
    ref.result.then(
      result => { if (result?.imported) void this.loadGames(); },
      () => { /* dismissed */ },
    );
  }
}
