import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy } from 'react';
import { Navigate, Outlet, RouterProvider, createBrowserRouter } from 'react-router';
import { ToastProvider } from '../components/Toast';
import { Button, Spinner } from '../components/ui';
import { AuthPage } from '../features/auth/AuthPage';
import { AuthProvider, useAuth } from '../features/auth/AuthProvider';
import { WardrobePage } from '../features/wardrobe/WardrobePage';
import { useI18n } from '../i18n';
import { ApiError } from '../lib/api';
import { Layout } from './Layout';

// Cada pantalla se descarga cuando se visita por primera vez: la app crece sin hacerse lenta al abrir.
const GarmentPage = lazy(() => import('../features/wardrobe/GarmentPage').then((m) => ({ default: m.GarmentPage })));
const CreatePage = lazy(() => import('../features/outfits/CreatePage').then((m) => ({ default: m.CreatePage })));
const LooksPage = lazy(() => import('../features/outfits/LooksPage').then((m) => ({ default: m.LooksPage })));
const AdvisorPage = lazy(() => import('../features/advisor/AdvisorPage').then((m) => ({ default: m.AdvisorPage })));
const ProfilePage = lazy(() => import('../features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

function RequireAuth() {
  const { status, retry } = useAuth();
  const { t } = useI18n();
  if (status === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner />
      </div>
    );
  }
  if (status === 'offline') {
    return (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6">
        <h1 className="text-2xl font-bold">{t('offline.title')}</h1>
        <p className="text-stone">{t('offline.body')}</p>
        <Button variant="solid" onClick={retry}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  if (status === 'anonymous') return <Navigate to="/login" replace />;
  return <Outlet />;
}

// Rutas de la app. Cada funcionalidad nueva añade aquí su página.
const router = createBrowserRouter([
  { path: '/login', element: <AuthPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <Navigate to="/wardrobe" replace /> },
          { path: '/wardrobe', element: <WardrobePage /> },
          { path: '/wardrobe/:id', element: <GarmentPage /> },
          { path: '/create', element: <CreatePage /> },
          { path: '/looks', element: <LooksPage /> },
          { path: '/advice', element: <AdvisorPage /> },
          { path: '/profile', element: <ProfilePage /> },
          { path: '*', element: <Navigate to="/wardrobe" replace /> },
        ],
      },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
