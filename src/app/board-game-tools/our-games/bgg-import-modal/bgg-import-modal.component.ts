import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ImportResult, UserGamesService } from '../../../shared/services/user-games.service';

/** Asks for a BoardGameGeek username and imports that user's owned base games. Closes with the ImportResult. */
@Component({
  selector: 'app-bgg-import-modal',
  templateUrl: './bgg-import-modal.component.html',
  standalone: true,
  imports: [FormsModule],
})
export class BggImportModalComponent {
  readonly modal = inject(NgbActiveModal);
  private readonly userGames = inject(UserGamesService);

  username = '';
  busy = signal(false);
  error = signal<string | null>(null);
  result = signal<ImportResult | null>(null);

  async submit(): Promise<void> {
    const name = this.username.trim();
    if (!name || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.result.set(await this.userGames.importFromBgg(name));
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
    }
  }

  done(): void {
    this.modal.close(this.result());
  }
}
