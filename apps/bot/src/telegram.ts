export interface TgUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number };
    text?: string;
  };
}

export interface InlineButton {
  text: string;
  web_app?: { url: string };
  url?: string;
}

export class TelegramApi {
  private base: string;
  constructor(
    token: string,
    private fetchFn: typeof fetch = fetch,
  ) {
    this.base = `https://api.telegram.org/bot${token}`;
  }

  private async call<T>(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
    const res = await this.fetchFn(`${this.base}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    let json: { ok: boolean; result?: T; description?: string; error_code?: number };
    try {
      json = (await res.json()) as typeof json;
    } catch {
      // не JSON: прокси, блокировка, 5xx-страница — сообщаем по-человечески
      const err = new Error(`Telegram ${method}: неожиданный ответ (HTTP ${res.status})`) as Error & { code?: number };
      err.code = res.status;
      throw err;
    }
    if (!json.ok) {
      const err = new Error(`Telegram ${method}: ${json.description ?? res.status}`) as Error & { code?: number };
      err.code = json.error_code;
      throw err;
    }
    return json.result as T;
  }

  getUpdates(offset: number, timeoutSec: number, signal?: AbortSignal) {
    // принимаем только личные сообщения; группы и каналы не читаются
    return this.call<TgUpdate[]>(
      "getUpdates",
      { offset, timeout: timeoutSec, allowed_updates: ["message"] },
      signal,
    );
  }

  sendMessage(chatId: number, text: string, buttons?: InlineButton[][]) {
    return this.call("sendMessage", {
      chat_id: chatId,
      text,
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });
  }

  setMyCommands() {
    return this.call("setMyCommands", {
      commands: [
        { command: "start", description: "Открыть Amatly" },
        { command: "post", description: "Разместить объявление" },
        { command: "help", description: "Помощь" },
      ],
    });
  }

  /** Кнопка меню чата открывает Mini App. */
  setChatMenuButton(url: string) {
    return this.call("setChatMenuButton", {
      menu_button: { type: "web_app", text: "Открыть Amatly", web_app: { url } },
    });
  }
}
