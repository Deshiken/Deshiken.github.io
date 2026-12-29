import { Component, inject } from '@angular/core';
import { ActivatedRoute, ChildrenOutletContexts, Router, RouterLink, RouterOutlet } from '@angular/router';
import { SlideInOutAnimation } from './shared/animations/slideInOutAnimation';
import { AuthService } from './shared/services/auth.service';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.scss'],
    animations: [
        SlideInOutAnimation
    ],
    standalone: true,
    imports: [
      RouterLink,
      RouterOutlet
    ]
})
export class AppComponent {
  title = 'board-game-helper';
  readonly auth = inject(AuthService);
  
  constructor (
    public router: Router,
    private route: ActivatedRoute,
    private contexts: ChildrenOutletContexts
  ) { }

  /* Returns the animation property's value set in the data from a routing.module
      Ex: data{ animation: 'slideInOutAnimation'} */
  async signOut() {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }

  getRouteAnimationData() {
    const animation =  this.contexts.getContext('primary')?.route?.snapshot?.data?.['animation'];
    return animation;
  }

}
