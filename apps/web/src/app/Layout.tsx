import { Bookmark, CircleUserRound, Scissors, Shirt, Sparkles } from 'lucide-react';
import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router';
import { Spinner, cx } from '../components/ui';
import { isGenerating, useLatestGeneration } from '../features/outfits/api';
import { GenerationWatcher } from '../features/outfits/GenerationWatcher';
import { useI18n, type TKey } from '../i18n';

/**
 * Navegación: barra inferior en el móvil, columna lateral en pantallas grandes.
 * Para añadir una sección nueva basta con añadirla a NAV y a las rutas.
 */
const NAV = [
  { to: '/wardrobe', label: 'nav.wardrobe', icon: Shirt },
  { to: '/create', label: 'nav.create', icon: Scissors, primary: true },
  { to: '/looks', label: 'nav.looks', icon: Bookmark },
  { to: '/advice', label: 'nav.advice', icon: Sparkles },
  { to: '/profile', label: 'nav.profile', icon: CircleUserRound },
] as const satisfies readonly { to: string; label: TKey; icon: unknown; primary?: boolean }[];

export function Layout() {
  const { t } = useI18n();
  const { data: job } = useLatestGeneration();
  const generating = isGenerating(job);
  return (
    <div className="min-h-dvh lg:flex">
      <GenerationWatcher />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-paper focus:p-2">
        {t('nav.skip')}
      </a>

      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:bg-denim lg:px-5 lg:py-8 lg:text-chalk">
        <p className="font-display text-3xl font-extrabold tracking-tight" style={{ fontVariationSettings: "'wdth' 78" }}>
          ModaNet
        </p>
        <div className="selvedge mt-2 w-20" aria-hidden />
        <nav aria-label={t('nav.main')} className="mt-10 flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon, ...rest }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cx(
                  'flex h-11 items-center gap-3 rounded-full px-4 font-medium',
                  'primary' in rest && !isActive && 'text-tape',
                  isActive ? 'bg-chalk text-denim' : 'hover:bg-white/10',
                )
              }
            >
              <Icon className="size-5" aria-hidden />
              {t(label)}
            </NavLink>
          ))}
        </nav>
      </aside>

      <main id="main" className="mx-auto w-full max-w-6xl px-5 pb-28 pt-[env(safe-area-inset-top)] lg:px-10 lg:pb-12">
        <Suspense fallback={<Spinner className="pt-8" />}>
          <Outlet />
        </Suspense>
      </main>

      <nav
        aria-label={t('nav.main')}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="mx-auto flex max-w-md items-stretch justify-around">
          {NAV.map(({ to, label, icon: Icon, ...rest }) => (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                className={({ isActive }) =>
                  cx('flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium', isActive ? 'text-denim' : 'text-stone')
                }
              >
                {({ isActive }) =>
                  'primary' in rest ? (
                    <>
                      <span className={cx('relative grid h-8 w-14 place-items-center rounded-full', isActive ? 'bg-denim text-tape' : 'bg-tape text-denim')}>
                        <Icon className={cx('size-5', generating && 'animate-spin [animation-duration:2.4s]')} aria-hidden />
                        {generating && <span className="sr-only">{t('nav.generating')}</span>}
                      </span>
                      {t(label)}
                    </>
                  ) : (
                    <>
                      <span className={cx('grid h-8 w-14 place-items-center rounded-full', isActive && 'bg-denim/8')}>
                        <Icon className="size-5" aria-hidden strokeWidth={isActive ? 2.4 : 2} />
                      </span>
                      {t(label)}
                    </>
                  )
                }
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
