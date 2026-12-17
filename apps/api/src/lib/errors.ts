export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code = "error",
  ) {
    super(message);
  }
}
export const badRequest = (m = "Некорректный запрос") => new HttpError(400, m, "bad_request");
export const unauthorized = (m = "Требуется авторизация") => new HttpError(401, m, "unauthorized");
export const forbidden = (m = "Недостаточно прав") => new HttpError(403, m, "forbidden");
export const notFound = (m = "Не найдено") => new HttpError(404, m, "not_found");
export const conflict = (m = "Конфликт") => new HttpError(409, m, "conflict");
