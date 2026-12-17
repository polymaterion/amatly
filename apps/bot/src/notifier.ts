import type { TelegramApi } from "./telegram.js";

export interface PendingNotification {
  id: number;
  telegramId: number;
  text: string;
  attempts: number;
}

export interface ApiClient {
  fetchPending(): Promise<PendingNotification[]>;
  report(id: number, ok: boolean, attempts: number): Promise<void>;
}

export function createApiClient(baseUrl: string, token: string, fetchFn: typeof fetch = fetch): ApiClient {
  const headers = { "x-bot-token": token, "content-type": "application/json" };
  return {
    async fetchPending() {
      const res = await fetchFn(`${baseUrl}/api/v1/internal/notifications`, { headers });
      if (!res.ok) throw new Error(`API ${res.status}`);
      return (await res.json()) as PendingNotification[];
    },
    async report(id, ok, attempts) {
      await fetchFn(`${baseUrl}/api/v1/internal/notifications/${id}/result`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ok, attempts }),
      });
    },
  };
}

/**
 * Доставляет уведомления из очереди. Если пользователь заблокировал бота (403),
 * повторять бессмысленно — считаем доставленным, чтобы не зацикливаться.
 */
export async function deliverPending(
  api: Pick<TelegramApi, "sendMessage">,
  client: ApiClient,
  log: (msg: string) => void = console.log,
): Promise<number> {
  const items = await client.fetchPending();
  let sent = 0;
  for (const n of items) {
    try {
      await api.sendMessage(n.telegramId, n.text);
      await client.report(n.id, true, n.attempts);
      sent++;
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (code === 403 || code === 400) {
        log(`notification ${n.id}: получатель недоступен (код ${code}), пропускаем`);
        await client.report(n.id, true, n.attempts);
      } else {
        log(`notification ${n.id}: ошибка отправки, повторим позже`);
        await client.report(n.id, false, n.attempts);
      }
    }
  }
  return sent;
}
