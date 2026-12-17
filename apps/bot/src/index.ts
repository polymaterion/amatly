import { loadConfig } from "./config.js";
import { TelegramApi } from "./telegram.js";
import { handleUpdate } from "./handlers.js";
import { createApiClient, deliverPending } from "./notifier.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cfg = loadConfig();
  const api = new TelegramApi(cfg.TELEGRAM_BOT_TOKEN);
  const client = createApiClient(cfg.API_INTERNAL_URL, cfg.BOT_INTERNAL_TOKEN);
  const ac = new AbortController();

  const stop = () => {
    console.log("Бот останавливается");
    ac.abort();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);

  await api.setMyCommands().catch((e) => console.error("setMyCommands:", e.message));
  await api.setChatMenuButton(cfg.PUBLIC_URL).catch((e) => console.error("setChatMenuButton:", e.message));

  // Цикл уведомлений
  const notifyLoop = (async () => {
    while (!ac.signal.aborted) {
      try {
        await deliverPending(api, client);
      } catch (e) {
        console.error("notify:", (e as Error).message);
      }
      await sleep(cfg.NOTIFY_INTERVAL_MS);
    }
  })();

  // Long polling входящих сообщений
  let offset = 0;
  while (!ac.signal.aborted) {
    try {
      const updates = await api.getUpdates(offset, 25, ac.signal);
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          await handleUpdate(api, cfg.PUBLIC_URL, u);
        } catch (e) {
          console.error("handleUpdate:", (e as Error).message);
        }
      }
    } catch (e) {
      if (ac.signal.aborted) break;
      console.error("getUpdates:", (e as Error).message);
      await sleep(3000);
    }
  }
  await notifyLoop;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
