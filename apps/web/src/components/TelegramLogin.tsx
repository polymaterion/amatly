import { useEffect, useRef } from "react";
import { useAuth } from "../state/auth";

interface Props {
  botUsername: string;
  onError?: (msg: string) => void;
}

declare global {
  interface Window {
    __amatlyTgAuth?: (user: Record<string, unknown>) => void;
  }
}

/**
 * Официальный Telegram Login Widget.
 * Скрипт загружается только на странице входа и только вне Mini App (там вход автоматический).
 */
export function TelegramLogin({ botUsername, onError }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { loginWidget } = useAuth();

  useEffect(() => {
    const host = ref.current;
    if (!host || !botUsername) return;
    window.__amatlyTgAuth = (user) => {
      loginWidget(user).catch((e: Error) => onError?.(e.message));
    };
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://telegram.org/js/telegram-widget.js?22";
    s.setAttribute("data-telegram-login", botUsername);
    s.setAttribute("data-size", "large");
    s.setAttribute("data-radius", "12");
    s.setAttribute("data-onauth", "__amatlyTgAuth(user)");
    s.setAttribute("data-request-access", "write");
    host.appendChild(s);
    return () => {
      host.innerHTML = "";
      delete window.__amatlyTgAuth;
    };
  }, [botUsername, loginWidget, onError]);

  return <div ref={ref} className="flex min-h-12 justify-center" />;
}
