import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { CategoryDto, CityDto } from "@amatly/shared";
import { api } from "../lib/api";

interface Dicts {
  categories: CategoryDto[];
  cities: CityDto[];
  loaded: boolean;
}
const Ctx = createContext<Dicts>({ categories: [], cities: [], loaded: false });

export function DictionariesProvider({ children, initial }: { children: ReactNode; initial?: Partial<Dicts> }) {
  const [state, setState] = useState<Dicts>({
    categories: initial?.categories ?? [],
    cities: initial?.cities ?? [],
    loaded: Boolean(initial?.categories?.length),
  });
  useEffect(() => {
    if (state.loaded) return;
    Promise.all([api.categories(), api.cities()])
      .then(([categories, cities]) => setState({ categories, cities, loaded: true }))
      .catch(() => setState((s) => ({ ...s, loaded: true })));
  }, [state.loaded]);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useDictionaries = () => useContext(Ctx);
