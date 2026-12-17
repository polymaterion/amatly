import { useCallback, useState } from "react";

const KEY = "amatly_city";

/** Запоминаем выбранный город; при недоступном localStorage (приватный режим) работаем без него. */
export function useSelectedCity(): [number | undefined, (id: number | undefined) => void] {
  const [city, setCity] = useState<number | undefined>(() => {
    try {
      const v = Number(localStorage.getItem(KEY));
      return Number.isSafeInteger(v) && v > 0 ? v : undefined;
    } catch {
      return undefined;
    }
  });
  const set = useCallback((id: number | undefined) => {
    setCity(id);
    try {
      if (id) localStorage.setItem(KEY, String(id));
      else localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }, []);
  return [city, set];
}
