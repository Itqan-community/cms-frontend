import { Routes } from '@angular/router';

export const shelvesRoutes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./components/shelves-page/shelves-page.component').then(
        (m) => m.ShelvesPageComponent
      ),
  },
];
