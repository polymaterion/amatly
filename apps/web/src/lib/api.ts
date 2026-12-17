import type {
  CategoryDto,
  CityDto,
  ListingDto,
  ListingInput,
  ListingsPageDto,
  MeDto,
} from "@amatly/shared";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "error",
    public issues?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: "same-origin",
      headers: body !== undefined ? { "content-type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Нет соединения с сервером. Проверьте интернет и повторите.", "network");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (data as { message?: string } | null)?.message ?? "Что-то пошло не так",
      (data as { error?: string } | null)?.error,
      (data as { issues?: { path: string; message: string }[] } | null)?.issues,
    );
  }
  return data as T;
}

export interface ListingFilters {
  q?: string;
  cityId?: number;
  categoryId?: number;
  sort?: "new" | "old";
  page?: number;
}

const qs = (f: ListingFilters) => {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.cityId) p.set("cityId", String(f.cityId));
  if (f.categoryId) p.set("categoryId", String(f.categoryId));
  if (f.sort && f.sort !== "new") p.set("sort", f.sort);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export interface UploadedImage {
  key: string;
  url: string;
  thumbUrl: string;
}

export interface AdminReport {
  id: number;
  listingId: number;
  listingTitle: string;
  reporterId: number;
  reason: string;
  comment: string | null;
  status: string;
  createdAt: string;
}

export interface AdminUser {
  id: number;
  telegramId: number;
  name: string;
  username: string | null;
  role: string;
  status: string;
  createdAt: string;
}

export const api = {
  me: () => request<MeDto>("GET", "/me"),
  loginTelegram: (initData: string) => request<MeDto>("POST", "/auth/telegram", { initData }),
  loginWidget: (data: Record<string, unknown>) => request<MeDto>("POST", "/auth/telegram-widget", data),
  logout: () => request<{ ok: true }>("POST", "/auth/logout"),

  categories: () => request<CategoryDto[]>("GET", "/categories"),
  cities: () => request<CityDto[]>("GET", "/cities"),

  listings: (f: ListingFilters) => request<ListingsPageDto>("GET", `/listings${qs(f)}`),
  listing: (id: number | string) => request<ListingDto>("GET", `/listings/${id}`),
  createListing: (b: Partial<ListingInput>) => request<ListingDto>("POST", "/listings", b),
  updateListing: (id: number, b: Partial<ListingInput>) => request<ListingDto>("PATCH", `/listings/${id}`, b),
  deleteListing: (id: number) => request<void>("DELETE", `/listings/${id}`),
  resubmit: (id: number) => request<{ ok: true }>("POST", `/listings/${id}/resubmit`),
  myListings: () => request<ListingDto[]>("GET", "/me/listings"),

  favorites: () => request<ListingDto[]>("GET", "/me/favorites"),
  addFavorite: (id: number) => request<{ ok: true }>("POST", `/favorites/${id}`),
  removeFavorite: (id: number) => request<void>("DELETE", `/favorites/${id}`),

  report: (listingId: number, reason: string, comment?: string) =>
    request<{ id: number }>("POST", "/reports", { listingId, reason, comment }),

  async uploadImage(file: File): Promise<UploadedImage> {
    const fd = new FormData();
    fd.append("file", file);
    let res: Response;
    try {
      res = await fetch("/api/v1/uploads/images", { method: "POST", body: fd, credentials: "same-origin" });
    } catch {
      throw new ApiError(0, "Нет соединения с сервером", "network");
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data?.message ?? "Не удалось загрузить фото", data?.error);
    return data as UploadedImage;
  },

  admin: {
    listings: (status?: string, page = 1) =>
      request<ListingsPageDto>(
        "GET",
        `/admin/listings?${new URLSearchParams({ ...(status ? { status } : {}), page: String(page) })}`,
      ),
    approve: (id: number) => request<{ ok: true }>("POST", `/admin/listings/${id}/approve`),
    reject: (id: number, comment: string) =>
      request<{ ok: true }>("POST", `/admin/listings/${id}/reject`, { comment }),
    remove: (id: number) => request<void>("DELETE", `/admin/listings/${id}`),
    reports: (status?: string) => request<AdminReport[]>("GET", `/admin/reports${status ? `?status=${status}` : ""}`),
    resolveReport: (id: number) => request<unknown>("POST", `/admin/reports/${id}/resolve`),
    dismissReport: (id: number) => request<unknown>("POST", `/admin/reports/${id}/dismiss`),
    users: () => request<AdminUser[]>("GET", "/admin/users"),
    block: (id: number) => request<{ ok: true }>("POST", `/admin/users/${id}/block`),
    unblock: (id: number) => request<{ ok: true }>("POST", `/admin/users/${id}/unblock`),
    cities: () => request<CityDto[]>("GET", "/admin/cities"),
    addCity: (name: string) => request<CityDto>("POST", "/admin/cities", { name }),
    patchCity: (id: number, p: { isActive?: boolean; name?: string }) =>
      request<CityDto>("PATCH", `/admin/cities/${id}`, p),
    deleteCity: (id: number) => request<void>("DELETE", `/admin/cities/${id}`),
    categories: () => request<CategoryDto[]>("GET", "/admin/categories"),
    addCategory: (name: string) => request<CategoryDto>("POST", "/admin/categories", { name }),
    patchCategory: (id: number, p: { isActive?: boolean; name?: string }) =>
      request<CategoryDto>("PATCH", `/admin/categories/${id}`, p),
    deleteCategory: (id: number) => request<void>("DELETE", `/admin/categories/${id}`),
  },
};
