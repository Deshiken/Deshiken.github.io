import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AboutComponent } from './about/about.component';
import { HomePageComponent } from './home-page/home-page.component';
import { SignInComponent } from './sign-in/sign-in.component';
import { TinyEpicDungeonsHomeComponent } from './tiny-epic-dungeons/tiny-epic-dungeons-home/tiny-epic-dungeons-home.component';

const routes: Routes = [
  { 
    path: '', 
    component: HomePageComponent,
    data: {
      metaDescription: "We can't find the page you're looking for, but have some other pages to explore",
      title: 'Page not found | My Say | Say Insurance ®',
      animation: 'home' //can be used to specify routing animation state/transition
    } 
  },
  {
    path: 'about',
    component: AboutComponent,
  },
  {
    path: 'sign-in',
    component: SignInComponent,
  },
  { 
    path: 'tools', 
    data: { animation: 'isRight' }, //can be used to specify routing animation state/transition
    loadChildren: () => import('./board-game-tools/board-game-tools.module').then(m => m.BoardGameToolsModule) 
  },
  { 
    path: 'holas', 
    data: { animation: 'isRight' }, //can be used to specify routing animation state/transition
    loadChildren: () => import('./holas/holas.module').then(m => m.HolasModule) 
  },
  { 
    path: 'kemet', 
    data: { animation: 'isRight' }, //can be used to specify routing animation state/transition
    loadChildren: () => import('./kemet/kemet.module').then(m => m.KemetModule) 
  },
  { 
    path: 'uprising', 
    data: { animation: 'isRight' }, //can be used to specify routing animation state/transition
    loadChildren: () => import('./uprising/uprising.module').then(m => m.UprisingModule) 
  },
  { 
    path: 'uprising-tactics', 
    data: { animation: 'isRight' }, //can be used to specify routing animation state/transition
    loadChildren: () => import('./uprising-tactics/routes').then(m => m.UPRISING_TACTICS_ROUTES) 
  },
  {
    path: 'descent',
    loadChildren: () => import('./descent/descent-routes').then(mod => mod.DESCENT_ROUTES)
  },
  {
    path: 'tanares',
    loadChildren: () => import('./tanares-adventures/tanares-routes').then(mod => mod.TANARES_ROUTES)
  },
  {
    path: 'tanares',
    loadChildren: () => import('./tanares-adventures/tanares-routes').then(mod => mod.TANARES_ROUTES)
  },
  {
    path: 'tiny-epic-dungeons',
    component: TinyEpicDungeonsHomeComponent,
  }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, {useHash: true})],
  exports: [RouterModule]
})
export class AppRoutingModule { }
