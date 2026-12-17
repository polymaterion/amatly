import { describe, expect, it, vi } from "vitest";
import { handleUpdate } from "../src/handlers.js";
import { deliverPending, type ApiClient } from "../src/notifier.js";
import { TelegramApi } from "../src/telegram.js";

const URL = "https://amatly.ru";
const msg = (text: string, type = "private") => ({
  update_id: 1,
  message: { message_id: 1, chat: { id: 5, type }, from: { id: 5 }, text },
});

describe("handleUpdate", () => {
  it("/start отправляет приветствие с кнопкой Mini App", async () => {
    const api = { sendMessage: vi.fn().mockResolvedValue({}) };
    await handleUpdate(api, URL, msg("/start"));
    expect(api.sendMessage).toHaveBeenCalledOnce();
    const [, text, kb] = api.sendMessage.mock.calls[0]!;
    expect(text).toContain("Amatly");
    expect(JSON.stringify(kb)).toContain('"web_app":{"url":"https://amatly.ru"}');
    expect(JSON.stringify(kb)).toContain("https://amatly.ru/new");
  });

  it("игнорирует сообщения из групп и каналов", async () => {
    const api = { sendMessage: vi.fn() };
    await handleUpdate(api, URL, msg("/start", "group"));
    await handleUpdate(api, URL, msg("привет", "supergroup"));
    await handleUpdate(api, URL, msg("привет", "channel"));
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it("понимает /start@bot_name и произвольный текст", async () => {
    const api = { sendMessage: vi.fn().mockResolvedValue({}) };
    await handleUpdate(api, URL, msg("/start@amatly_bot"));
    expect(api.sendMessage.mock.calls[0]![1]).toContain("Amatly");
    await handleUpdate(api, URL, msg("что-то"));
    expect(api.sendMessage).toHaveBeenCalledTimes(2);
  });
});

describe("deliverPending", () => {
  const client = (items: { id: number; telegramId: number; text: string; attempts: number }[]) => {
    const report = vi.fn().mockResolvedValue(undefined);
    const c: ApiClient = { fetchPending: async () => items, report };
    return { c, report };
  };

  it("отправляет и подтверждает доставку", async () => {
    const api = { sendMessage: vi.fn().mockResolvedValue({}) };
    const { c, report } = client([{ id: 1, telegramId: 9, text: "hi", attempts: 0 }]);
    expect(await deliverPending(api, c, () => {})).toBe(1);
    expect(api.sendMessage).toHaveBeenCalledWith(9, "hi");
    expect(report).toHaveBeenCalledWith(1, true, 0);
  });

  it("временная ошибка → повтор позже (ok=false)", async () => {
    const api = { sendMessage: vi.fn().mockRejectedValue(Object.assign(new Error("net"), { code: 500 })) };
    const { c, report } = client([{ id: 2, telegramId: 9, text: "hi", attempts: 1 }]);
    expect(await deliverPending(api, c, () => {})).toBe(0);
    expect(report).toHaveBeenCalledWith(2, false, 1);
  });

  it("пользователь заблокировал бота (403) → не зацикливаемся", async () => {
    const api = { sendMessage: vi.fn().mockRejectedValue(Object.assign(new Error("blocked"), { code: 403 })) };
    const { c, report } = client([{ id: 3, telegramId: 9, text: "hi", attempts: 0 }]);
    await deliverPending(api, c, () => {});
    expect(report).toHaveBeenCalledWith(3, true, 0);
  });
});

describe("TelegramApi", () => {
  it("getUpdates запрашивает только личные сообщения", async () => {
    const f = vi.fn().mockResolvedValue({ json: async () => ({ ok: true, result: [] }) });
    await new TelegramApi("T", f as unknown as typeof fetch).getUpdates(0, 1);
    const body = JSON.parse((f.mock.calls[0]![1] as { body: string }).body);
    expect(body.allowed_updates).toEqual(["message"]);
  });

  it("ответ не в формате JSON даёт понятную ошибку с HTTP-кодом", async () => {
    const f = vi.fn().mockResolvedValue({ status: 502, json: async () => { throw new SyntaxError("Unexpected token"); } });
    await expect(new TelegramApi("T", f as unknown as typeof fetch).sendMessage(1, "x")).rejects.toThrow(/HTTP 502/);
  });

  it("ошибка Telegram превращается в исключение с кодом", async () => {
    const f = vi.fn().mockResolvedValue({
      status: 403,
      json: async () => ({ ok: false, description: "Forbidden", error_code: 403 }),
    });
    await expect(new TelegramApi("T", f as unknown as typeof fetch).sendMessage(1, "x")).rejects.toMatchObject({ code: 403 });
  });
});
