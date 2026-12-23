import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLeadWebhookPayload,
  validateLeadWebhookUrl,
  submitLeadToN8nWebhook,
} from "../lib/n8n/leadWebhook";

test("buildLeadWebhookPayload trims fields and hardcodes source to 'Website Form'", () => {
  const payload = buildLeadWebhookPayload({
    company: "  Harborview Dental  ",
    contact_name: " Maya Patel ",
    email: " maya@harborview.example ",
    phone: " +1 415 555 0199 ",
    industry: " Healthcare ",
  });

  assert.deepEqual(payload, {
    company: "Harborview Dental",
    contact_name: "Maya Patel",
    email: "maya@harborview.example",
    phone: "+1 415 555 0199",
    industry: "Healthcare",
    source: "Website Form",
  });
});

test("validateLeadWebhookUrl rejects missing, placeholder, and non-http URLs", () => {
  assert.equal(validateLeadWebhookUrl("").valid, false);
  assert.equal(validateLeadWebhookUrl("https://YOUR_N8N_HOST/webhook/lead").valid, false);
  assert.equal(validateLeadWebhookUrl("ftp://example.com/webhook").valid, false);
  assert.equal(validateLeadWebhookUrl("not-a-url").valid, false);

  const ok = validateLeadWebhookUrl("https://n8n.example.com/webhook/adnexivo-leads");
  assert.equal(ok.valid, true);
  assert.equal(ok.url, "https://n8n.example.com/webhook/adnexivo-leads");
});

test("submitLeadToN8nWebhook fails honestly when webhook URL is not configured", async () => {
  const result = await submitLeadToN8nWebhook(
    {
      company: "Acme Corp",
      contact_name: "Alex",
      email: "alex@acme.example",
      phone: "",
      industry: "SaaS",
    },
    { webhookUrl: "" }
  );

  assert.equal(result.ok, false);
  assert.equal(result.configured, false);
  assert.match(result.error ?? "", /VITE_N8N_LEAD_WEBHOOK_URL/);
});

test("submitLeadToN8nWebhook sends POST JSON with exact required fields", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;

  const mockFetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }) as typeof fetch;

  const result = await submitLeadToN8nWebhook(
    {
      company: "Northstar Dental",
      contact_name: "Elena Morales",
      email: "elena@northstardental.example",
      phone: "+1 555 0100",
      industry: "Dental Care",
    },
    {
      webhookUrl: "https://n8n.example.com/webhook/leads",
      fetchImpl: mockFetch,
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(capturedUrl, "https://n8n.example.com/webhook/leads");
  assert.equal(capturedInit?.method, "POST");
  assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
    company: "Northstar Dental",
    contact_name: "Elena Morales",
    email: "elena@northstardental.example",
    phone: "+1 555 0100",
    industry: "Dental Care",
    source: "Website Form",
  });
});

test("submitLeadToN8nWebhook reports HTTP errors and network failures honestly", async () => {
  const err500Fetch = (async () =>
    new Response("Workflow inactive", { status: 500 })) as typeof fetch;
  const r500 = await submitLeadToN8nWebhook(
    {
      company: "Beta Co",
      contact_name: "Sam",
      email: "sam@beta.example",
      phone: "",
      industry: "Retail",
    },
    { webhookUrl: "https://n8n.example.com/webhook/leads", fetchImpl: err500Fetch }
  );
  assert.equal(r500.ok, false);
  assert.equal(r500.status, 500);
  assert.match(r500.error ?? "", /HTTP 500/);

  const netErrFetch = (async () => {
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;
  const rNet = await submitLeadToN8nWebhook(
    {
      company: "Beta Co",
      contact_name: "Sam",
      email: "sam@beta.example",
      phone: "",
      industry: "Retail",
    },
    { webhookUrl: "https://n8n.example.com/webhook/leads", fetchImpl: netErrFetch }
  );
  assert.equal(rNet.ok, false);
  assert.match(rNet.error ?? "", /Failed to fetch/);
});
