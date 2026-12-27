// @vitest-environment node
import { describe, expect, it } from "vitest";
import { checkChunks, loadHelpLibrary, parseArticle, scanForSensitive } from "../kb";

const ARTICLE = `---
audience: patient
---
# Booking

## How do I book?
Open Book and pick a time.

## Can I book two visits on one day?
No, one active booking a day.
`;

describe("parseArticle", () => {
  it("makes one chunk per section, with the title in the embedded text", () => {
    const chunks = parseArticle("booking", ARTICLE.replace(/\n/g, "\r\n"));
    expect(chunks.map((c) => c._id)).toEqual(["booking#how-do-i-book", "booking#can-i-book-two-visits-on-one-day"]);
    expect(chunks[0]).toMatchObject({ audience: "patient", title: "Booking: How do I book?", text: "Booking: How do I book?\nOpen Book and pick a time." });
    expect(chunks[0].hash).toMatch(/^[0-9a-f]{16}$/);
  });

  it("changes the hash only when the text or audience changes", () => {
    const [a] = parseArticle("booking", ARTICLE);
    const [b] = parseArticle("booking", ARTICLE.replace("audience: patient", "audience: all"));
    const [c] = parseArticle("booking", ARTICLE);
    expect(a.hash).toBe(c.hash);
    expect(a.hash).not.toBe(b.hash);
  });

  it("refuses a file without a valid audience or title", () => {
    expect(() => parseArticle("x", "# Title\n## A\nB")).toThrow(/audience/);
    expect(() => parseArticle("x", "---\naudience: everyone\n---\n# T\n## A\nB")).toThrow(/audience/);
    expect(() => parseArticle("x", "---\naudience: all\n---\n## A\nB")).toThrow(/Title/);
  });
});

describe("the safety scan", () => {
  it.each([
    ["Call us on 08031234567", "a phone number"],
    ["Write to help@clinic.ng", "an email address"],
    ["Patient 6b10aa0e7b71966d758b9b41", "a database id"],
    ["mongodb+srv://user:pass@cluster0.example.net", "a connection string"],
    ["key sk-ant-api03-abcdefghijklmnopqrstuvwx", "an API key"],
    ["Set ANTHROPIC_API_KEY first", "a secret setting name"],
    ["password: hunter2", "a secret value"],
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc", "a sign-in token"],
    ["Card 4111111111111111", "a long number (phone, card, NIN or account)"],
    // Spaced, dashed, hidden or look-alike forms.
    ["Call +234 803 123 4567", "a phone number"],
    ["Call 0803-123-4567", "a phone number"],
    ["Card 4111 1111 1111 1111", "a long number (phone, card, NIN or account)"],
    ["Call ０８０３１２３４５６７", "a phone number"],
    ["Write to ade [at] gmail [dot] com", "a hidden email address"],
    ["The test password is Passw0rd1", "a password"],
    ["Signing secret whsec_abcdefghijklmnop1234", "an API key"],
  ])("flags %j", (text, expected) => {
    expect(scanForSensitive(text)).toContain(expected);
  });

  it("lets normal help text through, emergency number included", () => {
    expect(scanForSensitive("In an emergency call 112. A waitlist offer lasts 45 minutes, and you can change clinic 2 times a year.")).toEqual([]);
    expect(scanForSensitive("Your password is never shown to staff. Book 08:00 to 17:00, up to 60 days ahead.")).toEqual([]);
  });

  it("rejects empty, too long, duplicate and unsafe sections", () => {
    const [good] = parseArticle("a", ARTICLE);
    const problems = checkChunks([
      good,
      good,
      { ...good, _id: "a#empty", text: good.title },
      { ...good, _id: "a#long", text: `${good.title}\n${"word ".repeat(400)}` },
      { ...good, _id: "a#phone", text: `${good.title}\nCall 08031234567` },
    ]);
    expect(problems).toEqual([
      expect.stringContaining("same heading"),
      expect.stringContaining("empty"),
      expect.stringContaining("longer than"),
      expect.stringContaining("a phone number"),
      expect.stringContaining("a long number"),
    ]);
    expect(checkChunks([])).toEqual(["The help library is empty."]);
  });
});

describe("the real help library", () => {
  it("parses and passes the safety scan", async () => {
    const chunks = await loadHelpLibrary();
    expect(chunks.length).toBeGreaterThan(10);
    expect(checkChunks(chunks)).toEqual([]);
    expect(new Set(chunks.map((c) => c.audience))).toEqual(new Set(["all", "patient", "doctor", "admin"]));
  });
});
