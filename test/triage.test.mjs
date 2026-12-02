import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

let child;
const PORT = 3210;
const base = `http://127.0.0.1:${PORT}`;

before(async () => {
  child = spawn(process.execPath, ["server.mjs"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: "ignore",
  });
  // ждём поднятия сервера
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(base + "/");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error("server did not start");
});

after(() => child?.kill());

async function triage(body) {
  const res = await fetch(base + "/api/triage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

test("пустой ввод → 400 invalid_input", async () => {
  assert.deepEqual(await triage({ text: "   " }), {
    status: 400,
    data: { status: "invalid_input" },
  });
});

test("битый JSON → 400 invalid_input", async () => {
  assert.deepEqual(await triage("{not json"), {
    status: 400,
    data: { status: "invalid_input" },
  });
});

test("таймаут модели → 200 manual_review", async () => {
  const { status, data } = await triage({ text: "[timeout] доставка" });
  assert.equal(status, 200);
  assert.deepEqual(data, { status: "manual_review", topic: null, draft: null });
});

test("ошибка модели → 200 manual_review", async () => {
  const { data } = await triage({ text: "[error]" });
  assert.equal(data.status, "manual_review");
});

test("невалидная тема → 200 manual_review", async () => {
  const { data } = await triage({ text: "[bad-topic] цена" });
  assert.equal(data.status, "manual_review");
});

test("пустой черновик → 200 manual_review", async () => {
  const { data } = await triage({ text: "[empty-draft] доставка" });
  assert.equal(data.status, "manual_review");
});

test("успешный разбор → 200 ready", async () => {
  const { status, data } = await triage({ text: "Сколько стоит доставка?" });
  assert.equal(status, 200);
  assert.equal(data.status, "ready");
  assert.ok(["delivery", "pricing", "other"].includes(data.topic));
  assert.ok(data.draft.trim().length > 0);
});