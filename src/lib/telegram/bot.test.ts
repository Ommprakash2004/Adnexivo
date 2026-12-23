import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  TelegramLeadSessionStore,
  extractEstimatedBudget,
  formatTelegramEventMessage,
  isAiStudioPreviewHostname,
  isValidTelegramChatId,
  isValidTelegramWebhookSecretFormat,
  isValidWebhookHttpsUrl,
  processTelegramLeadUpdate,
  redactTelegramSecrets,
  sanitizeTelegramInput,
} from "./bot";

describe("isValidTelegramChatId", () => {
  it("accepts valid numeric IDs and @channel handles", () => {
    assert.equal(isValidTelegramChatId("123456789"), true);
    assert.equal(isValidTelegramChatId("-1001234567890"), true);
    assert.equal(isValidTelegramChatId("@AdNexivoAlerts"), true);
  });

  it("rejects empty, malformed, or overly short IDs", () => {
    assert.equal(isValidTelegramChatId(""), false);
    assert.equal(isValidTelegramChatId("123"), false);
    assert.equal(isValidTelegramChatId("@ab"), false);
    assert.equal(isValidTelegramChatId("https://t.me/foo"), false);
    assert.equal(isValidTelegramChatId("12345; DROP TABLE leads"), false);
  });
});

describe("isValidWebhookHttpsUrl", () => {
  it("accepts public HTTPS URLs", () => {
    assert.equal(isValidWebhookHttpsUrl("https://agency.example.com/api/telegram/webhook"), true);
  });

  it("rejects HTTP, localhost, private IPs, metadata hosts, credentials, and traversal", () => {
    assert.equal(isValidWebhookHttpsUrl("http://agency.example.com/api/telegram/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://localhost/api/telegram/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://127.0.0.1/api/telegram/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://169.254.169.254/latest/meta-data"), false);
    assert.equal(isValidWebhookHttpsUrl("https://10.0.0.5/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://192.168.1.10/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://172.16.4.2/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://user:pass@agency.example.com/webhook"), false);
    assert.equal(isValidWebhookHttpsUrl("https://agency.example.com/../secret"), false);
  });

  it("validates Telegram webhook secret_token format and detects AI Studio preview hosts", () => {
    assert.equal(isValidTelegramWebhookSecretFormat("AdNexivo_Secret-2026_abc123"), true);
    assert.equal(isValidTelegramWebhookSecretFormat("bad secret with spaces"), false);
    assert.equal(isValidTelegramWebhookSecretFormat("bad/secret=base64+chars"), false);
    assert.equal(isValidTelegramWebhookSecretFormat(""), false);

    assert.equal(
      isAiStudioPreviewHostname("https://ais-dev-7fl2zetb4cthqbxbqvd5mt-38135338363.asia-southeast1.run.app/api/telegram/webhook"),
      true
    );
    assert.equal(
      isAiStudioPreviewHostname("https://ais-pre-7fl2zetb4cthqbxbqvd5mt-38135338363.asia-southeast1.run.app/api/telegram/webhook"),
      true
    );
    assert.equal(
      isAiStudioPreviewHostname("https://adnexivo-prod.example.com/api/telegram/webhook"),
      false
    );
  });
});

describe("sanitizeTelegramInput & redactTelegramSecrets", () => {
  it("strips control characters and clamps length", () => {
    assert.equal(sanitizeTelegramInput("  hello\u0000\u0007\nworld  ", 20), "hello\nworld");
    assert.equal(sanitizeTelegramInput("abcdef", 4), "abcd");
  });

  it("redacts bot URLs, token patterns, and explicit secrets", () => {
    const fakeToken = "123456789:AAHfakeTokenValue_1234567890abcdef";
    const raw = `Fetch failed for https://api.telegram.org/bot${fakeToken}/getMe secret=my-super-secret`;
    const scrubbed = redactTelegramSecrets(raw, ["my-super-secret"]);
    assert.equal(scrubbed.includes(fakeToken), false);
    assert.equal(scrubbed.includes("my-super-secret"), false);
    assert.equal(scrubbed.includes("/bot[REDACTED]"), true);
    assert.equal(scrubbed.includes("[REDACTED]"), true);
  });
});

describe("TelegramLeadSessionStore", () => {
  it("expires stale sessions and enforces maxEntries", () => {
    const store = new TelegramLeadSessionStore(1000, 2);
    store.set("10001", { stepIndex: 0, answers: {}, updatedAt: 0 }, 0);
    store.set("10002", { stepIndex: 0, answers: {}, updatedAt: 100 }, 100);
    store.set("10003", { stepIndex: 0, answers: {}, updatedAt: 200 }, 200);
    assert.equal(store.size, 2);
    assert.equal(store.get("10001", 200), null);
    assert.equal(store.get("10002", 2000), null); // expired
    assert.notEqual(store.get("10003", 500), null);
  });
});

describe("processTelegramLeadUpdate", () => {
  it("ignores bot-sent messages and empty updates", () => {
    const store = new TelegramLeadSessionStore();
    const res = processTelegramLeadUpdate(
      { message: { text: "/start", chat: { id: 999999 }, from: { id: 1, is_bot: true } } },
      store
    );
    assert.equal(res.ignored, true);
  });

  it("handles /start, /help, /cancel, email validation, and full lead capture", () => {
    const store = new TelegramLeadSessionStore();
    const chatId = 555666777;
    const baseFrom = { id: 555666777, username: "maya_ops", first_name: "Maya" };

    const help = processTelegramLeadUpdate(
      { message: { text: "/help", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.equal(help.command, "help");
    assert.ok(help.replyText?.includes("/lead"));

    const start = processTelegramLeadUpdate(
      { message: { text: "/start", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.equal(start.command, "start");
    assert.ok(start.replyText?.includes("full name"));

    const s1 = processTelegramLeadUpdate(
      { message: { text: "Maya Lin", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.ok(s1.replyText?.includes("company"));

    const s2 = processTelegramLeadUpdate(
      { message: { text: "Northstar Labs", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.ok(s2.replyText?.includes("email"));

    const badEmail = processTelegramLeadUpdate(
      { message: { text: "not-an-email", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.equal(badEmail.completedLead, null);
    assert.ok(badEmail.replyText?.includes("valid email"));

    const s3 = processTelegramLeadUpdate(
      { message: { text: "maya@northstar.io", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.ok(s3.replyText?.includes("budget"));

    const s4 = processTelegramLeadUpdate(
      { message: { text: "$15k", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.ok(s4.replyText?.includes("goal"));

    const done = processTelegramLeadUpdate(
      { message: { text: "Scale paid search leads", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.ok(done.completedLead);
    assert.equal(done.completedLead?.source, "Telegram Bot");
    assert.equal(done.completedLead?.contactName, "Maya Lin");
    assert.equal(done.completedLead?.company, "Northstar Labs");
    assert.equal(done.completedLead?.email, "maya@northstar.io");
    assert.equal(done.completedLead?.estimatedValue, 15000);
    assert.equal(store.size, 0);

    // Verify /cancel clears an active flow
    processTelegramLeadUpdate(
      { message: { text: "/lead", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.equal(store.size, 1);
    const canceled = processTelegramLeadUpdate(
      { message: { text: "/cancel", chat: { id: chatId }, from: baseFrom } },
      store
    );
    assert.equal(canceled.command, "cancel");
    assert.equal(store.size, 0);
  });

  it("parses budget estimates safely", () => {
    assert.equal(extractEstimatedBudget("$5,000"), 5000);
    assert.equal(extractEstimatedBudget("12.5k / mo"), 12500);
    assert.equal(extractEstimatedBudget("unsure"), 0);
  });
});

describe("formatTelegramEventMessage", () => {
  it("formats agency notification messages clearly", () => {
    const msg = formatTelegramEventMessage("invoice_paid", {
      title: "INV-1042 — Acme Corp",
      summary: "Retainer cleared",
      amount: "$4,500",
      actor: "admin@adnexivo.com",
    });
    assert.ok(msg.includes("Invoice Paid"));
    assert.ok(msg.includes("INV-1042"));
    assert.ok(msg.includes("$4,500"));
  });
});
