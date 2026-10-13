import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  verifyModelProvenance,
  certifyCustomModel,
  listCertifiedModels,
} from "@/lib/agent-passport/model-provenance";

export const dynamic = "force-dynamic";

const certifySchema = z.object({
  modelId: z.string().min(2),
  provider: z.string().min(2),
  checkpointDigest: z.string().min(32),
  trainingDatasetDigest: z.string().min(32),
  certifier: z.string().min(2),
  watermarkKeyId: z.string().optional(),
});

/**
 * GET /api/agent-passport/provenance/model
 *
 * Lists all certified models or verifies a specific model with ?modelId=...
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const modelId = searchParams.get("modelId");
  const provider = searchParams.get("provider") || undefined;
  const digest = searchParams.get("digest") || undefined;

  if (modelId) {
    const result = verifyModelProvenance({
      modelId,
      expectedProvider: provider,
      claimedCheckpointDigest: digest,
    });
    return NextResponse.json(result);
  }

  return NextResponse.json({
    models: listCertifiedModels(),
    total: listCertifiedModels().length,
  });
}

/**
 * POST /api/agent-passport/provenance/model
 *
 * Admin endpoint to certify a new model weight checkpoint in the sovereign registry.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const isAdmin = isConfiguredAdmin({
    email: session?.user?.email,
    githubHandle: (session?.user as any)?.githubUsername,
  });

  if (!isAdmin) {
    return NextResponse.json({ error: "Unauthorized: Administrator access required to certify models." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = certifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid certification format", issues: parsed.error.issues }, { status: 400 });
  }

  const certified = await certifyCustomModel(parsed.data);
  return NextResponse.json({
    success: true,
    model: certified,
  }, { status: 201 });
}
