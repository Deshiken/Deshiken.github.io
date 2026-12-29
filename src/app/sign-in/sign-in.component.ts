import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../shared/services/auth.service';

@Component({
  selector: 'app-sign-in',
  templateUrl: './sign-in.component.html',
  standalone: true,
  imports: [FormsModule],
})
export class SignInComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  mode = signal<'signIn' | 'signUp'>('signIn');
  busy = signal(false);
  error = signal<string | null>(null);
  info = signal<string | null>(null);

  name = '';
  email = '';
  password = '';

  toggleMode(): void {
    this.mode.update(m => (m === 'signIn' ? 'signUp' : 'signIn'));
    this.error.set(null);
    this.info.set(null);
  }

  async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.info.set(null);
    try {
      if (this.mode() === 'signUp') {
        await this.auth.signUp(this.email, this.password, this.name || undefined);
      } else {
        await this.auth.signIn(this.email, this.password);
      }
      await this.router.navigateByUrl('/');
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      // Sign-up that needs email verification is not a failure.
      if (this.mode() === 'signUp' && message.startsWith('Check your email')) {
        this.info.set(message);
        this.mode.set('signIn');
      } else {
        this.error.set(message);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
