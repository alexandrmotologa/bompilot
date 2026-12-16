import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { validateWebhookUrlWithDns } from "@/lib/utils/security";

const WebhookRequestSchema = z.object({
  webhookUrl: z.string().max(1024).optional(),
  event: z.string().min(1).max(80),
  projectName: z.string().min(1).max(200),
  summary: z.record(z.string(), z.unknown()),
});

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as unknown;
    const parsed = WebhookRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid webhook dispatch payload." },
        { status: 400 }
      );
    }

    const targetUrl =
      parsed.data.webhookUrl?.trim() ||
      process.env.BOMPILOT_OUTBOX_WEBHOOK_URL?.trim() ||
      "";

    if (!targetUrl) {
      return NextResponse.json({
        dispatched: false,
        queuedOnly: true,
        message:
          "Award recorded in #supply-chain-awards outbox. Configure an HTTPS webhook URL to deliver live POST payloads.",
      });
    }

    const ssrfCheck = await validateWebhookUrlWithDns(targetUrl);
    if (!ssrfCheck.valid || !ssrfCheck.normalizedUrl) {
      return NextResponse.json(
        {
          dispatched: false,
          error: ssrfCheck.reason ?? "Webhook destination blocked by anti-SSRF policy.",
        },
        { status: 400 }
      );
    }

    const res = await fetch(ssrfCheck.normalizedUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "bompilot-outbox/1.0",
      },
      body: JSON.stringify({
        source: "bompilot",
        channel: "#supply-chain-awards",
        event: parsed.data.event,
        projectName: parsed.data.projectName,
        summary: parsed.data.summary,
        dispatchedAt: new Date().toISOString(),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          dispatched: false,
          statusCode: res.status,
          error: `Remote webhook endpoint returned HTTP ${res.status}.`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      dispatched: true,
      statusCode: res.status,
      destination: ssrfCheck.normalizedUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Webhook delivery failed.";
    return NextResponse.json({ dispatched: false, error: message }, { status: 502 });
  }
}
