import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/storage/supabase-server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "bompilot",
    supabaseConfigured: isSupabaseConfigured(),
    aiConfigured: Boolean(
      process.env.GEMINI_API_KEY?.trim() ||
        process.env.OPENAI_API_KEY?.trim() ||
        process.env.ANTHROPIC_API_KEY?.trim()
    ),
    timestamp: new Date().toISOString(),
  });
}
