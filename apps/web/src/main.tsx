import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { AuthProvider } from "./state/auth";
import { DictionariesProvider } from "./state/dictionaries";
import "./index.css";

declare global {
  interface Window {
    __AMATLY_STATE__?: { categories?: never[]; cities?: never[] };
  }
}

const tree = (
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <DictionariesProvider initial={window.__AMATLY_STATE__}>
          <App />
        </DictionariesProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);

// Сервер кладёт в #root упрощённую разметку для поисковых роботов и первого кадра.
// Она не совпадает с React-деревом, поэтому гидратация не используется:
// createRoot заменяет содержимое контейнера полностью.
createRoot(document.getElementById("root")!).render(tree);
