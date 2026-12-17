import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../state/auth";
import { getWebApp } from "../lib/telegram";

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-xs ${isActive ? "text-brand-700 font-semibold" : "text-slate-500"}`;

export function Layout() {
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  // Кнопка «Назад» Telegram: показываем везде, кроме главной
  useEffect(() => {
    const wa = getWebApp();
    if (!wa) return;
    const back = () => nav(-1);
    if (loc.pathname !== "/") {
      wa.BackButton.show();
      wa.BackButton.onClick(back);
    } else {
      wa.BackButton.hide();
    }
    return () => wa.BackButton.offClick(back);
  }, [loc.pathname, nav]);

  // Прокрутка вверх при смене страницы
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 text-xl font-bold text-brand-700">
            <img src="/favicon.svg" alt="" width={28} height={28} />
            Amatly
          </Link>
          {user?.role === "admin" && (
            <Link to="/admin" className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
              Админка
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 py-4 pb-24">
        <Outlet />
      </main>

      <nav
        aria-label="Основная навигация"
        className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-3xl border-t border-slate-200 bg-white"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <NavLink to="/" end className={tab}>
          <span aria-hidden className="text-xl">⌂</span>Главная
        </NavLink>
        <NavLink to="/search" className={tab}>
          <span aria-hidden className="text-xl">⌕</span>Поиск
        </NavLink>
        <NavLink to="/new" className={tab}>
          <span aria-hidden className="text-xl">＋</span>Разместить
        </NavLink>
        <NavLink to="/favorites" className={tab}>
          <span aria-hidden className="text-xl">♡</span>Избранное
        </NavLink>
        <NavLink to="/my" className={tab}>
          <span aria-hidden className="text-xl">☺</span>Профиль
        </NavLink>
      </nav>
    </div>
  );
}
