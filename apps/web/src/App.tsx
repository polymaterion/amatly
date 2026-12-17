import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Home } from "./pages/Home";
import { Search } from "./pages/Search";
import { ListingPage } from "./pages/ListingPage";
import { ListingFormPage } from "./pages/ListingForm";
import { MyListingsPage } from "./pages/MyListings";
import { FavoritesPage } from "./pages/Favorites";
import { AdminPage } from "./pages/Admin";
import { Link } from "react-router-dom";

function NotFound() {
  return (
    <div className="py-10 text-center">
      <h1 className="text-xl font-semibold">Страница не найдена</h1>
      <Link to="/" className="mt-4 inline-block text-brand-700 underline">На главную</Link>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="search" element={<Search />} />
        <Route path="listing/:slug" element={<ListingPage />} />
        <Route path="new" element={<ListingFormPage />} />
        <Route path="edit/:id" element={<ListingFormPage />} />
        <Route path="my" element={<MyListingsPage />} />
        <Route path="favorites" element={<FavoritesPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
