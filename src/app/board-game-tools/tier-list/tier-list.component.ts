import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { GameSearchComponent } from '../../shared/components/game-search/game-search.component';
import { AuthService } from '../../shared/services/auth.service';
import { GameSearchResult, GameSummary, UserGamesService } from '../../shared/services/user-games.service';
import { TierListSummary, UserTierListsService } from '../../shared/services/user-tier-lists.service';
import { SharedModule } from '../../shared/shared.module';
import {
  TIERS, TIER_ROWS, TierBoard, TierGame, TierRow, addGames, boardGames, emptyBoard, moveGame, parseBoard, removeGame,
} from './tier-list-data';

/** localStorage key for unsaved changes. */
const STORAGE_KEY = 'gameTierList';

/** Unsaved changes kept in this browser, so a refresh or signing in doesn't lose them. */
interface Draft {
  /** Who made the changes; null when signed out. Never shown to a different user. */
  userId: string | null;
  /** Id the list has, or will get, in the database. */
  id: string;
  name: string;
  board: TierBoard;
}

@Component({
  selector: 'app-tier-list',
  templateUrl: './tier-list.component.html',
  styleUrls: ['./tier-list.component.scss'],
  standalone: true,
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, DatePipe, FormsModule, GameSearchComponent, RouterLink, SharedModule],
})
export class TierListComponent {
  readonly auth = inject(AuthService);
  private readonly tierLists = inject(UserTierListsService);
  private readonly userGames = inject(UserGamesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly search = viewChild(GameSearchComponent);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  readonly rows = TIER_ROWS;
  /** Touch needs a short press to drag, so swiping over cards still scrolls the page. */
  readonly dragDelay = { touch: 200, mouse: 0 };

  /** Id of the open list; new lists get one before they are first saved. */
  listId = signal<string>(crypto.randomUUID());
  name = signal('');
  board = signal<TierBoard>(emptyBoard());
  readonly gameCount = computed(() => boardGames(this.board()).length);
  /** False while finding out who is signed in or loading a list. */
  ready = signal(false);
  dirty = signal(false);

  /** The signed-in user's saved lists, most recently saved first. */
  savedLists = signal<TierListSummary[]>([]);
  listsError = signal(false);
  /** Whether the open list has been saved before. */
  readonly isSaved = computed(() => this.savedLists().some(list => list.id === this.listId()));
  saving = signal(false);
  deleting = signal(false);
  readonly busy = computed(() => this.saving() || this.deleting());
  /** Why saving, opening or deleting a list failed. */
  listError = signal<string | null>(null);

  addingId = signal<number | null>(null);
  addError = signal<string | null>(null);
  addNotice = signal<string | null>(null);

  myGames = signal<TierGame[]>([]);
  myGamesError = signal(false);
  filter = signal('');
  /** The user's games that aren't on the board yet. */
  readonly availableGames = computed(() => {
    const onBoard = new Set(boardGames(this.board()).map(game => game.bggId));
    return this.myGames().filter(game => !onBoard.has(game.bggId));
  });
  readonly filteredGames = computed(() => {
    const text = this.filter().trim().toLowerCase();
    return this.availableGames().filter(game => game.name.toLowerCase().includes(text));
  });

  private readonly userId = computed(() => this.auth.user()?.id ?? null);
  /** User the board was loaded for; undefined before the first load. */
  private loadedFor: string | null | undefined;

  constructor() {
    effect(() => {
      const userId = this.userId();
      if (userId === null && this.auth.isPending()) return; // session still loading
      untracked(() => {
        if (userId !== this.loadedFor) void this.loadFor(userId);
      });
    });
  }

  private async loadFor(userId: string | null): Promise<void> {
    this.loadedFor = userId;
    this.ready.set(false);
    this.show(crypto.randomUUID(), '', emptyBoard());
    this.savedLists.set([]);
    this.listsError.set(false);
    this.myGames.set([]);

    if (userId !== null) {
      void this.loadMyGames();
      await this.loadLists();
      if (this.loadedFor !== userId) return; // signed out or switched user meanwhile
    }

    const draft = readDraft(userId);
    const latest = this.savedLists()[0];
    if (draft) {
      this.show(draft.id, draft.name, draft.board);
      this.dirty.set(true);
    } else if (latest) {
      await this.open(latest.id);
      return;
    }
    this.ready.set(true);
  }

  async loadLists(): Promise<void> {
    const userId = this.loadedFor;
    this.listsError.set(false);
    try {
      const lists = await this.tierLists.list();
      if (this.loadedFor === userId) this.savedLists.set(lists);
    } catch (e) {
      console.error(e);
      if (this.loadedFor === userId) this.listsError.set(true);
    }
  }

  /** Puts a list on the page as having no unsaved changes. */
  private show(id: string, name: string, board: TierBoard): void {
    this.listId.set(id);
    this.name.set(name);
    this.board.set(board);
    this.dirty.set(false);
    this.listError.set(null);
  }

  /** Loads a saved list in place of what is on the page. */
  private async open(id: string): Promise<void> {
    const userId = this.loadedFor;
    this.ready.set(false);
    try {
      const list = await this.tierLists.load(id);
      if (this.loadedFor !== userId) return;
      this.show(id, list.name, parseBoard(list.board));
      clearDraft();
    } catch (e) {
      console.error(e);
      if (this.loadedFor !== userId) return;
      this.listError.set('That tier list could not be loaded. Please try again.');
    }
    this.ready.set(true);
  }

  async openSaved(list: TierListSummary): Promise<void> {
    if (this.busy() || !this.confirmDiscard()) return;
    await this.open(list.id);
  }

  startNew(): void {
    if (this.busy() || !this.confirmDiscard()) return;
    this.show(crypto.randomUUID(), '', emptyBoard());
    clearDraft();
    this.nameInput()?.nativeElement.focus();
  }

  async deleteSaved(list: TierListSummary): Promise<void> {
    if (this.busy() || !confirm(`Delete "${list.name}"? This can't be undone.`)) return;
    const userId = this.loadedFor;
    this.deleting.set(true);
    this.listError.set(null);
    try {
      await this.tierLists.remove(list.id);
      if (this.loadedFor !== userId) return;
      this.savedLists.update(lists => lists.filter(l => l.id !== list.id));
      if (this.listId() === list.id) { // it was open: start afresh
        this.show(crypto.randomUUID(), '', emptyBoard());
        clearDraft();
      }
    } catch (e) {
      console.error(e);
      if (this.loadedFor === userId) this.listError.set(`"${list.name}" could not be deleted. Please try again.`);
    } finally {
      this.deleting.set(false);
    }
  }

  /** Goes back to the last saved version of the open list. */
  async revert(): Promise<void> {
    if (!this.busy() && this.confirmDiscard()) await this.open(this.listId());
  }

  private confirmDiscard(): boolean {
    return !this.dirty() || confirm('Discard your unsaved changes to this tier list?');
  }

  async loadMyGames(): Promise<void> {
    const userId = this.loadedFor;
    this.myGamesError.set(false);
    try {
      const games = (await this.userGames.list()).map(toTierGame);
      if (this.loadedFor === userId) this.myGames.set(games);
    } catch (e) {
      console.error(e);
      if (this.loadedFor === userId) this.myGamesError.set(true);
    }
  }

  private change(board: TierBoard): void {
    if (board === this.board()) return;
    this.board.set(board);
    this.keepDraft();
  }

  rename(name: string): void {
    this.name.set(name);
    this.keepDraft();
  }

  private keepDraft(): void {
    this.dirty.set(true);
    writeDraft({ userId: this.loadedFor ?? null, id: this.listId(), name: this.name(), board: this.board() });
  }

  drop(event: CdkDragDrop<unknown, unknown, TierGame>, to: TierRow): void {
    if (event.container === event.previousContainer && event.currentIndex === event.previousIndex) return;
    this.change(moveGame(this.board(), event.item.data.bggId, to, event.currentIndex));
  }

  /** Keyboard alternative to dragging: a tier's letter moves the focused card, U unranks it. */
  onCardKeydown(event: KeyboardEvent, game: TierGame): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toUpperCase();
    const row = key === 'U' ? 'unranked' : TIERS.find(tier => tier === key);
    if (row) {
      event.preventDefault();
      this.change(moveGame(this.board(), game.bggId, row));
      // The card is re-created in its new row; keep focus on it.
      afterNextRender(() => {
        this.host.nativeElement.querySelector<HTMLElement>(`[data-game-id="${game.bggId}"]`)?.focus();
      }, { injector: this.injector });
    } else if (event.key === 'Delete') {
      this.remove(game);
    }
  }

  add(games: TierGame[]): void {
    this.change(addGames(this.board(), games));
  }

  remove(game: TierGame): void {
    this.change(removeGame(this.board(), game.bggId));
  }

  clearBoard(): void {
    if (confirm('Remove every game from the tier list?')) this.change(emptyBoard());
  }

  clearAddMessages(): void {
    this.addError.set(null);
    this.addNotice.set(null);
  }

  async addFromSearch(result: GameSearchResult): Promise<void> {
    if (this.addingId() !== null) return;
    this.clearAddMessages();
    if (boardGames(this.board()).some(game => game.bggId === result.id)) {
      this.addNotice.set(`${result.name} is already on your tier list.`);
      return;
    }
    const userId = this.loadedFor;
    this.addingId.set(result.id);
    try {
      const game = this.myGames().find(g => g.bggId === result.id) ?? toTierGame(await this.userGames.lookup(result.id));
      if (this.loadedFor !== userId) return;
      this.add([game]);
      this.search()?.reset();
    } catch (e) {
      this.addError.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.addingId.set(null);
    }
  }

  async save(): Promise<void> {
    if (this.busy()) return;
    const typedName = this.name();
    const name = typedName.trim();
    if (!name) {
      this.listError.set('Give your tier list a name before saving it.');
      this.nameInput()?.nativeElement.focus();
      return;
    }
    const userId = this.loadedFor;
    const board = this.board();
    this.saving.set(true);
    this.listError.set(null);
    try {
      const saved = await this.tierLists.save(this.listId(), name, board);
      if (this.loadedFor !== userId) return;
      this.savedLists.update(lists => [saved, ...lists.filter(list => list.id !== saved.id)]);
      if (this.board() === board && this.name() === typedName) { // nothing changed while saving
        this.name.set(name);
        this.dirty.set(false);
        clearDraft();
      }
    } catch (e) {
      console.error(e);
      if (this.loadedFor === userId) this.listError.set('Your tier list could not be saved. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }
}

function toTierGame(game: GameSummary): TierGame {
  return { bggId: game.bgg_id, name: game.name, thumbnail: game.thumbnail };
}

/** This user's unsaved changes, or ones made while signed out. */
function readDraft(userId: string | null): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Draft | null;
    if (!draft || (draft.userId !== null && draft.userId !== userId)) return null;
    const board = parseBoard(draft.board);
    const name = typeof draft.name === 'string' ? draft.name : '';
    // A blank signed-out draft holds nothing worth showing over a saved list.
    if (draft.userId === null && !name.trim() && !boardGames(board).length) return null;
    return { userId, id: typeof draft.id === 'string' ? draft.id : crypto.randomUUID(), name, board };
  } catch {
    return null;
  }
}

function writeDraft(draft: Draft): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the list still works until the page closes.
  }
}

function clearDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}
