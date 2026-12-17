import type { ReactNode } from "react";
import { useState } from "react";
import { useAuth } from "../state/auth";
import { isMiniApp } from "../lib/telegram";
import { Spinner } from "./ui";
import { TelegramLogin } from "./TelegramLogin";

const BOT = import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined;

export function LoginPrompt({ reason }: { reason?: string }) {
  const [err, setErr] = useState("");
  const inTelegram = isMiniApp();
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
      <h2 className="text-xl font-semibold">Войдите через Telegram</h2>
      <p className="mt-2 text-slate-600">{reason ?? "Чтобы продолжить, нужно войти. Регистрация не требуется."}</p>
      <div className="mt-5">
        {inTelegram ? (
          <p className="text-sm text-slate-500">Не удалось войти автоматически. Перезапустите Mini App.</p>
        ) : BOT ? (
          <>
            <TelegramLogin botUsername={BOT} onError={setErr} />
            <p className="mt-4 text-sm text-slate-500">
              Или откройте{" "}
              <a className="text-brand-700 underline" href={`https://t.me/${BOT}`}>
                бота @{BOT}
              </a>{" "}
              в Telegram.
            </p>
          </>
        ) : (
          <p className="text-sm text-slate-500">Вход временно недоступен.</p>
        )}
        {err && <p role="alert" className="mt-3 text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}

export function RequireAuth({ children, reason }: { children: ReactNode; reason?: string }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <LoginPrompt reason={reason} />;
  return <>{children}</>;
}
