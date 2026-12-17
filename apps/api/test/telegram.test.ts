import { describe, expect, it } from "vitest";
import { createHash, createHmac } from "node:crypto";
import { verifyInitData, verifyLoginWidget } from "../src/lib/telegram.js";
import { BOT_TOKEN, makeInitData } from "./helpers.js";

describe("verifyInitData", () => {
  it("принимает корректную подпись", () => {
    const u = verifyInitData(makeInitData({ id: 42, username: "bob" }), BOT_TOKEN);
    expect(u?.id).toBe(42);
    expect(u?.username).toBe("bob");
  });
  it("отвергает подмену данных (Telegram ID)", () => {
    expect(verifyInitData(makeInitData({ id: 42 }, { tamper: true }), BOT_TOKEN)).toBeNull();
  });
  it("отвергает подпись, сделанную другим токеном", () => {
    expect(verifyInitData(makeInitData({ id: 42 }, { token: "999:OTHER" }), BOT_TOKEN)).toBeNull();
  });
  it("отвергает устаревшие данные", () => {
    const old = Math.floor(Date.now() / 1000) - 3 * 24 * 3600;
    expect(verifyInitData(makeInitData({ id: 42 }, { authDate: old }), BOT_TOKEN)).toBeNull();
  });
  it("отвергает пустые данные и отсутствие hash", () => {
    expect(verifyInitData("", BOT_TOKEN)).toBeNull();
    expect(verifyInitData("auth_date=1&user=%7B%7D", BOT_TOKEN)).toBeNull();
  });
  it("не работает без токена бота", () => {
    expect(verifyInitData(makeInitData({ id: 42 }), "")).toBeNull();
  });
});

describe("verifyLoginWidget", () => {
  function sign(fields: Record<string, string | number>, token = BOT_TOKEN) {
    const dcs = Object.entries(fields)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${k}=${v}`)
      .join("\n");
    const secret = createHash("sha256").update(token).digest();
    return createHmac("sha256", secret).update(dcs).digest("hex");
  }
  const now = () => Math.floor(Date.now() / 1000);

  it("принимает корректную подпись", () => {
    const f = { id: 7, first_name: "Ann", username: "ann_x", auth_date: now() };
    const u = verifyLoginWidget({ ...f, hash: sign(f) }, BOT_TOKEN);
    expect(u?.id).toBe(7);
  });
  it("отвергает изменённый id", () => {
    const f = { id: 7, first_name: "Ann", auth_date: now() };
    expect(verifyLoginWidget({ ...f, id: 8, hash: sign(f) }, BOT_TOKEN)).toBeNull();
  });
  it("отвергает устаревшую авторизацию", () => {
    const f = { id: 7, auth_date: now() - 5 * 24 * 3600 };
    expect(verifyLoginWidget({ ...f, hash: sign(f) }, BOT_TOKEN)).toBeNull();
  });
});
