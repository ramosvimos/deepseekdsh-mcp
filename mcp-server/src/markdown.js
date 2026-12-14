import { SITE_ORIGIN } from "./search.js";

const NAMED_ENTITIES = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rarr: "→",
  larr: "←",
  copy: "©",
};

export function decodeEntities(str) {
  return String(str || "")
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full)
    .replace(/&#x([0-9a-f]+);/gi, (full, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    })
    .replace(/&#([0-9]+);/g, (full, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    });
}

export function normalizeSiteUrl(input) {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("Missing path or URL (e.g. '/guides/docker' or '/zh/deepseek-harness-mcp').");

  let url;
  try {
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
      url = new URL(raw);
    } else if (raw.startsWith("//")) {
      throw new Error("Protocol-relative URLs are not allowed.");
    } else {
      url = new URL(raw.startsWith("/") ? raw : `/${raw}`, SITE_ORIGIN);
    }
  } catch (err) {
    throw new Error(err instanceof Error && err.message.includes("not allowed") ? err.message : `Invalid path or URL: "${raw}".`);
  }

  if (url.origin !== SITE_ORIGIN) {
    throw new Error(`Only ${SITE_ORIGIN} URLs are supported (received ${url.origin}).`);
  }
  url.hash = "";
  return url.toString();
}

function cleanInlineHtml(fragment) {
  return fragment
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, code) => `\`${code.replace(/<[^>]+>/g, "").trim()}\``)
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const text = label.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (!text) return "";
      if (href.startsWith("#") || href.startsWith("javascript:")) return text;
      const resolved = href.startsWith("/") ? `${SITE_ORIGIN}${href}` : href;
      return `[${text}](${resolved})`;
    })
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => `**${inner.replace(/<[^>]+>/g, "").trim()}**`)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function extractMarkdownPage(html, { maxChars = 6000, section = "" } = {}) {
  const source = String(html || "");
  const titleMatch = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : "";

  const mainMatch = source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  let body = (mainMatch ? mainMatch[1] : source)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, "")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, "")
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, "")
    .replace(/<button\b[^>]*>[\s\S]*?<\/button>/gi, "");

  // Preserve fenced code blocks with placeholders so whitespace stays intact.
  const codeBlocks = [];
  body = body.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, preInner) => {
    const langMatch = preInner.match(/<code\b[^>]*class=["'][^"']*language-([a-z0-9_-]+)/i);
    const lang = langMatch ? langMatch[1] : "";
    const codeText = decodeEntities(preInner.replace(/<[^>]+>/g, "")).replace(/^\n+|\n+$/g, "");
    const idx = codeBlocks.length;
    codeBlocks.push(`\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`);
    return `\n__CODE_BLOCK_${idx}__\n`;
  });

  // Convert headings
  body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => {
    const text = cleanInlineHtml(inner);
    return text ? `\n\n${"#".repeat(Number(level))} ${text}\n\n` : "\n";
  });

  // Convert table rows
  body = body.replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, (_, rowInner) => {
    const cells = [...rowInner.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) =>
      cleanInlineHtml(m[1]).replace(/\|/g, "\\|"),
    );
    return cells.length ? `\n| ${cells.join(" | ")} |\n` : "\n";
  });

  // Convert list items and blockquotes
  body = body.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
    const text = cleanInlineHtml(inner);
    return text ? `\n- ${text}\n` : "\n";
  });
  body = body.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const text = cleanInlineHtml(inner);
    return text ? `\n> ${text}\n` : "\n";
  });

  // Convert paragraphs and block wrappers
  body = body
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => {
      const text = cleanInlineHtml(inner);
      return text ? `\n${text}\n` : "\n";
    })
    .replace(/<(?:div|section|article|dt|dd|header)\b[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  let markdown = decodeEntities(body)
    .split("\n")
    .map((line) => (line.startsWith("__CODE_BLOCK_") ? line.trim() : line.replace(/[ \t]+/g, " ").trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // Restore fenced code blocks verbatim
  markdown = markdown.replace(/__CODE_BLOCK_(\d+)__/g, (_, i) => codeBlocks[Number(i)] || "").replace(/\n{3,}/g, "\n\n").trim();

  // Optional section extraction by heading substring
  const sectionQuery = String(section || "").trim().toLowerCase();
  let matchedSection = null;
  if (sectionQuery) {
    const lines = markdown.split("\n");
    let startIdx = -1;
    let startLevel = 7;
    for (let i = 0; i < lines.length; i += 1) {
      const h = lines[i].match(/^(#{1,6})\s+(.+)$/);
      if (h && h[2].toLowerCase().includes(sectionQuery)) {
        startIdx = i;
        startLevel = h[1].length;
        matchedSection = h[2].trim();
        break;
      }
    }
    if (startIdx >= 0) {
      let endIdx = lines.length;
      for (let i = startIdx + 1; i < lines.length; i += 1) {
        const h = lines[i].match(/^(#{1,6})\s+/);
        if (h && h[1].length <= startLevel) {
          endIdx = i;
          break;
        }
      }
      markdown = lines.slice(startIdx, endIdx).join("\n").trim();
    }
  }

  const truncated = markdown.length > maxChars;
  const text = truncated ? `${markdown.slice(0, maxChars)}\n...` : markdown;

  return { title, text, truncated, matchedSection };
}
