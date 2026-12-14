/**
 * Makes the WhatsApp message templates CareQueue sends, from the catalog
 * (lib/notifications/catalog.ts), and prints how Meta's review of each went.
 *
 *   npm run whatsapp:templates              check the texts, create the missing templates, list them
 *   npm run whatsapp:templates -- --check   only check the texts (no calls to Meta)
 *
 * Needs WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID in .env.local.
 * Utility templates are usually reviewed within minutes. Until a template
 * is APPROVED, WhatsApp refuses that message and only the app item is made.
 *
 * A template that already exists is not changed here. To change its text,
 * edit it in WhatsApp Manager, or delete it there and run this again.
 */
import {
  CATALOG,
  TEMPLATE_LANGUAGE,
  blanks,
  templateName,
  type CatalogEntry,
} from "@/lib/notifications/catalog";
import { graphVersion } from "@/lib/notifications/meta";
import { SAMPLES, reviewTemplate } from "@/lib/notifications/template-rules";

/** "{name}" -> "{{name}}", Meta's form for named blanks. */
const toMeta = (text: string) => text.replace(/\{([a-z_]+)\}/g, "{{$1}}");

/** The template Meta is asked to create. The header is the title, with no blanks. */
function templateFor(type: string, entry: CatalogEntry) {
  const names = blanks(entry.body);
  return {
    name: templateName(type as keyof typeof CATALOG),
    language: TEMPLATE_LANGUAGE,
    category: "UTILITY",
    parameter_format: "named",
    components: [
      { type: "HEADER", format: "TEXT", text: entry.title },
      {
        type: "BODY",
        text: toMeta(entry.body),
        ...(names.length && {
          example: {
            body_text_named_params: names.map((name) => ({
              param_name: name,
              example: SAMPLES[name],
            })),
          },
        }),
      },
      ...(entry.actions?.length
        ? [
            {
              type: "BUTTONS",
              buttons: entry.actions.map((action) => ({
                type: "QUICK_REPLY",
                text: action.label,
              })),
            },
          ]
        : []),
    ],
  };
}

type MetaTemplate = {
  name: string;
  language: string;
  status: string;
  rejected_reason?: string;
  components?: { type: string; text?: string }[];
};

async function graph<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await res.json().catch(() => null)) as {
    error?: { code?: number; message?: string; error_user_msg?: string };
  } | null;
  if (!res.ok) {
    throw new Error(
      `${data?.error?.code ?? res.status}: ${data?.error?.error_user_msg ?? data?.error?.message ?? "request failed"}`,
    );
  }
  return data as T;
}

/** Every template on the account, following Meta's pages. */
async function listTemplates(base: string) {
  const all: MetaTemplate[] = [];
  let next: string | undefined =
    `${base}?fields=name,language,status,rejected_reason,components&limit=100`;
  while (next) {
    const page: { data: MetaTemplate[]; paging?: { next?: string } } =
      await graph(next);
    all.push(...page.data);
    next = page.paging?.next;
  }
  return all;
}

async function main() {
  const entries = Object.entries(
    CATALOG as Record<string, CatalogEntry>,
  ).filter(([, entry]) => entry.whatsapp);

  let failed = false;
  for (const [type, entry] of entries) {
    const { mistakes, warnings } = reviewTemplate(entry);
    for (const text of mistakes) console.error(`✗ ${type}: ${text}`);
    for (const text of warnings) console.warn(`! ${type}: ${text}`);
    if (mistakes.length) failed = true;
  }
  if (failed) {
    console.error(
      "\nFix the texts in lib/notifications/catalog.ts, then run this again.",
    );
    process.exit(1);
  }
  console.log(`Texts look fine (${entries.length} templates).`);
  if (process.argv.includes("--check")) return;

  const accountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!process.env.WHATSAPP_ACCESS_TOKEN || !accountId) {
    console.error(
      "Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID in .env.local first.",
    );
    process.exit(1);
  }
  const base = `https://graph.facebook.com/${graphVersion()}/${encodeURIComponent(accountId)}/message_templates`;
  const existing = await listTemplates(base);

  for (const [type, entry] of entries) {
    const wanted = templateFor(type, entry);
    const found = existing.find(
      (t) => t.name === wanted.name && t.language === TEMPLATE_LANGUAGE,
    );
    if (found) {
      const body = found.components?.find((c) => c.type === "BODY")?.text;
      const differs =
        body !== undefined && body !== toMeta(entry.body)
          ? "  (text differs from the catalog)"
          : "";
      const why =
        found.rejected_reason && found.rejected_reason !== "NONE"
          ? `  reason: ${found.rejected_reason}`
          : "";
      console.log(`${wanted.name.padEnd(36)} ${found.status}${why}${differs}`);
      continue;
    }
    try {
      const made: { status?: string } = await graph(base, {
        method: "POST",
        body: JSON.stringify(wanted),
      });
      console.log(
        `${wanted.name.padEnd(36)} created, ${made.status ?? "PENDING"}`,
      );
    } catch (err) {
      failed = true;
      console.error(
        `${wanted.name.padEnd(36)} not created: ${(err as Error).message}`,
      );
    }
  }
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
