import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.goog",
  "169.254.169.254",
  "100.100.100.200",
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (
    normalized.startsWith("fe80:") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd")
  ) {
    return true;
  }
  if (normalized.startsWith("::ffff:")) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isPrivateIpv4(v4);
  }
  return false;
}

export interface WebhookUrlValidationResult {
  valid: boolean;
  reason?: string;
  normalizedUrl?: string;
}

export function validateWebhookUrl(rawUrl: string): WebhookUrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "Webhook URL is required." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Webhook URL is not a valid URL." };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTPS webhook URLs are permitted." };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Webhook URL must not embed credentials." };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    return { valid: false, reason: "Internal or metadata webhook hosts are blocked." };
  }

  const ipType = net.isIP(host);
  if (ipType === 4 && isPrivateIpv4(host)) {
    return { valid: false, reason: "Private or loopback IPv4 webhook destinations are blocked." };
  }
  if (ipType === 6 && isPrivateIpv6(host)) {
    return { valid: false, reason: "Private or loopback IPv6 webhook destinations are blocked." };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export async function validateWebhookUrlWithDns(
  rawUrl: string
): Promise<WebhookUrlValidationResult> {
  const syncCheck = validateWebhookUrl(rawUrl);
  if (!syncCheck.valid || !syncCheck.normalizedUrl) {
    return syncCheck;
  }

  const host = new URL(syncCheck.normalizedUrl).hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (net.isIP(host) !== 0) {
    return syncCheck;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) {
      return { valid: false, reason: "Webhook hostname could not be resolved." };
    }
    for (const rec of records) {
      if (rec.family === 4 && isPrivateIpv4(rec.address)) {
        return {
          valid: false,
          reason: "Webhook hostname resolves to a private or loopback IPv4 address.",
        };
      }
      if (rec.family === 6 && isPrivateIpv6(rec.address)) {
        return {
          valid: false,
          reason: "Webhook hostname resolves to a private or loopback IPv6 address.",
        };
      }
    }
  } catch {
    return { valid: false, reason: "Webhook hostname failed DNS resolution." };
  }

  return syncCheck;
}

export function sanitizeQuoteText(
  raw: string,
  maxChars = 20000
): { text: string; truncated: boolean; originalLength: number } {
  const cleaned = raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const originalLength = cleaned.length;
  if (originalLength <= maxChars) {
    return { text: cleaned, truncated: false, originalLength };
  }
  return {
    text: cleaned.slice(0, maxChars).trim(),
    truncated: true,
    originalLength,
  };
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function hashClientIp(ip: string): string {
  return crypto.createHash("sha256").update(`bompilot:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Escapes an RFC-4180 CSV cell and neutralizes Excel/Sheets formula injection.
 */
export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}
