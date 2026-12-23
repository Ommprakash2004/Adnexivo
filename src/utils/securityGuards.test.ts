import test from "node:test";
import assert from "node:assert/strict";
import {
  SlidingWindowRateLimiter,
  validatePublicEnquiryPayload,
} from "../lib/security/guards";

test("SlidingWindowRateLimiter enforces max requests and resets after window", () => {
  const limiter = new SlidingWindowRateLimiter(3, 10_000);

  const r1 = limiter.check("ip:1.2.3.4", 1_000);
  const r2 = limiter.check("ip:1.2.3.4", 2_000);
  const r3 = limiter.check("ip:1.2.3.4", 3_000);
  const r4 = limiter.check("ip:1.2.3.4", 4_000);

  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 2);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, true);
  assert.equal(r3.remaining, 0);
  assert.equal(r4.allowed, false);
  assert.ok(r4.retryAfterSeconds > 0);

  // Separate key is independent
  const other = limiter.check("ip:5.6.7.8", 4_000);
  assert.equal(other.allowed, true);

  // Window expires for oldest request at 1_000 + 10_000 = 11_000
  const afterWindow = limiter.check("ip:1.2.3.4", 11_500);
  assert.equal(afterWindow.allowed, true);
});

test("validatePublicEnquiryPayload sanitizes valid payload and forces Website Form source", () => {
  const now = 1_700_000_010_000;
  const res = validatePublicEnquiryPayload(
    {
      company: "  Northwind Labs  ",
      contact_name: "Priya Rao",
      email: "  PRIYA@NORTHWIND.IO ",
      phone: "+1 (415) 555-0199",
      industry: "B2B SaaS",
      notes: "Looking to scale paid acquisition carefully.",
      form_started_at: now - 5_000,
    },
    now
  );

  assert.equal(res.valid, true);
  assert.equal(res.isSpam, false);
  assert.deepEqual(res.payload, {
    company: "Northwind Labs",
    contact_name: "Priya Rao",
    email: "priya@northwind.io",
    phone: "+1 (415) 555-0199",
    industry: "B2B SaaS",
    source: "Website Form",
  });
});

test("validatePublicEnquiryPayload traps honeypot and fast bot submissions silently", () => {
  const now = 1_700_000_010_000;

  const honeypot = validatePublicEnquiryPayload(
    {
      company: "Spam Co",
      contact_name: "Bot",
      email: "bot@spam.test",
      industry: "SEO",
      website_url: "https://evil.example",
      form_started_at: now - 10_000,
    },
    now
  );
  assert.equal(honeypot.valid, true);
  assert.equal(honeypot.isSpam, true);
  assert.equal(honeypot.payload, undefined);

  const tooFast = validatePublicEnquiryPayload(
    {
      company: "Fast Bot Co",
      contact_name: "Bot",
      email: "bot@fast.test",
      industry: "Ads",
      form_started_at: now - 300,
    },
    now
  );
  assert.equal(tooFast.valid, true);
  assert.equal(tooFast.isSpam, true);
});

test("validatePublicEnquiryPayload rejects invalid email, phone, link spam, and oversized notes", () => {
  const now = 1_700_000_010_000;

  const badEmail = validatePublicEnquiryPayload(
    { company: "Acme", contact_name: "Alex", email: "not-an-email", industry: "SaaS", form_started_at: now - 5000 },
    now
  );
  assert.equal(badEmail.valid, false);
  assert.equal(badEmail.isSpam, false);

  const badPhone = validatePublicEnquiryPayload(
    {
      company: "Acme",
      contact_name: "Alex",
      email: "alex@acme.io",
      phone: "DROP TABLE;",
      industry: "SaaS",
      form_started_at: now - 5000,
    },
    now
  );
  assert.equal(badPhone.valid, false);

  const linkSpam = validatePublicEnquiryPayload(
    {
      company: "Acme",
      contact_name: "Alex",
      email: "alex@acme.io",
      industry: "SaaS",
      notes: "Visit https://a.com https://b.com and www.c.com now!",
      form_started_at: now - 5000,
    },
    now
  );
  assert.equal(linkSpam.valid, false);
  assert.equal(linkSpam.isSpam, true);

  const longNotes = validatePublicEnquiryPayload(
    {
      company: "Acme",
      contact_name: "Alex",
      email: "alex@acme.io",
      industry: "SaaS",
      notes: "x".repeat(2050),
      form_started_at: now - 5000,
    },
    now
  );
  assert.equal(longNotes.valid, false);
});
