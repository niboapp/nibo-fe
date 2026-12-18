import { Routes } from '@angular/router';
import { MainLayoutComponent } from './core/layout/main-layout/main-layout.component';
import { writerGuard } from './core/guards/role.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: 'signup',
    loadComponent: () =>
      import('./features/auth/signup/signup.component').then(m => m.SignupComponent)
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password.component').then(m => m.ForgotPasswordComponent)
  },
  {
    path: 'accept-invite',
    loadComponent: () =>
      import('./features/auth/accept-invite/accept-invite.component').then(m => m.AcceptInviteComponent)
  },
  {
    path: 'app',
    component: MainLayoutComponent,
    children: [
      { path: '', redirectTo: 'overview', pathMatch: 'full' },
      {
        path: 'overview',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent)
      },
      {
        path: 'products',
        loadComponent: () =>
          import('./features/products/product-list/product-list.component').then(m => m.ProductListComponent)
      },
      {
        path: 'products/add',
        canActivate: [writerGuard],
        loadComponent: () =>
          import('./features/products/add-product/add-product.component').then(m => m.AddProductComponent)
      },
      {
        path: 'products/:id/edit',
        canActivate: [writerGuard],
        loadComponent: () =>
          import('./features/products/add-product/add-product.component').then(m => m.AddProductComponent)
      },
      {
        path: 'retailers',
        loadComponent: () =>
          import('./features/retailers/retailer-list/retailer-list.component').then(m => m.RetailerListComponent)
      },
      {
        path: 'retailers/add',
        canActivate: [writerGuard],
        loadComponent: () =>
          import('./features/retailers/add-retailer/add-retailer.component').then(m => m.AddRetailerComponent)
      },
      {
        path: 'retailers/:id/edit',
        canActivate: [writerGuard],
        loadComponent: () =>
          import('./features/retailers/edit-retailer/edit-retailer.component').then(m => m.EditRetailerComponent)
      },
      {
        path: 'team',
        loadComponent: () =>
          import('./features/teams/team-list/team-list.component').then(m => m.TeamListComponent)
      },
      {
        path: 'reviews',
        loadComponent: () =>
          import('./features/reviews/review-list/review-list.component').then(m => m.ReviewListComponent)
      },
      {
        path: 'profile',
        loadComponent: () =>
          import('./features/profile/profile.component').then(m => m.ProfileComponent)
      },
    ]
  },
  {
    path: 'add-business',
    loadComponent: () =>
      import('./features/onboarding/add-business/add-business.component').then(m => m.AddBusinessComponent)
  },
  {
    path: 'where2buy/:username',
    loadComponent: () =>
      import('./features/storefront/storefront.component').then(m => m.StorefrontComponent)
  },
  {
    path: 'where2buy/:username/product/:productId',
    loadComponent: () =>
      import('./features/storefront/product-view/product-view.component').then(m => m.StorefrontProductViewComponent)
  },
  { path: '**', redirectTo: 'login' }
];
