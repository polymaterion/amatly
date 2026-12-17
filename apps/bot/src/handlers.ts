import type { InlineButton, TelegramApi, TgUpdate } from "./telegram.js";

export const WELCOME =
  "Привет! Это Amatly — бесплатная доска объявлений для туркмен в России.\n\n" +
  "Ищите работу, жильё, услуги и товары или размещайте своё объявление.";

export const HELP =
  "Команды:\n/start — открыть Amatly\n/post — разместить объявление\n/help — помощь\n\n" +
  "Объявления проходят модерацию. Как только решение будет принято, вы получите уведомление здесь.";

export function buildKeyboards(publicUrl: string): { main: InlineButton[][] } {
  const base = publicUrl.replace(/\/$/, "");
  return {
    main: [
      [{ text: "Открыть Amatly", web_app: { url: base } }],
      [{ text: "Разместить объявление", web_app: { url: `${base}/new` } }],
      [{ text: "Сайт amatly.ru", url: base }],
    ],
  };
}

/** Обрабатывает одно обновление. Реагирует только на личные сообщения. */
export async function handleUpdate(api: Pick<TelegramApi, "sendMessage">, publicUrl: string, u: TgUpdate) {
  const m = u.message;
  if (!m || m.chat.type !== "private" || typeof m.text !== "string") return;
  const kb = buildKeyboards(publicUrl);
  const cmd = m.text.trim().split(/[\s@]/)[0]?.toLowerCase();

  switch (cmd) {
    case "/start":
      await api.sendMessage(m.chat.id, WELCOME, kb.main);
      break;
    case "/post":
      await api.sendMessage(m.chat.id, "Откройте форму размещения объявления:", [kb.main[1]!]);
      break;
    case "/help":
      await api.sendMessage(m.chat.id, HELP, [kb.main[0]!]);
      break;
    default:
      await api.sendMessage(m.chat.id, "Нажмите кнопку, чтобы открыть Amatly.", [kb.main[0]!]);
  }
}
