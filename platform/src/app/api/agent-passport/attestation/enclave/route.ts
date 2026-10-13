import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createEnclaveAttestation,
  verifyEnclaveAttestation,
  type EnclaveMeasurement,
} from "@/lib/agent-passport/tee-attestation";

export const dynamic = "force-dynamic";

const attestationSchema = z.object({
  enclaveType: z.enum(["aws-nitro", "intel-sgx", "gcp-confidential", "simulated-tee"]).default("aws-nitro"),
  measurements: z.object({
    pcr0: z.string().min(32),
    pcr1: z.string().min(32),
    pcr2: z.string().min(32),
  }),
  agentPublicKey: z.string().min(32),
  nonce: z.string().optional(),
});

const verifySchema = z.object({
  attestationDoc: z.any(),
  expectedPcr0: z.string().optional(),
});

/**
 * POST /api/agent-passport/attestation/enclave
 *
 * Generates or verifies a hardware TEE enclave remote attestation document.
 */
export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Verification mode
  if (body.action === "verify") {
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid verification payload", issues: parsed.error.issues }, { status: 400 });
    }
    const result = await verifyEnclaveAttestation(parsed.data.attestationDoc, parsed.data.expectedPcr0);
    return NextResponse.json(result);
  }

  // Generation mode
  const parsed = attestationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid attestation request format", issues: parsed.error.issues }, { status: 400 });
  }

  const { enclaveType, measurements, agentPublicKey, nonce } = parsed.data;
  const doc = await createEnclaveAttestation({
    enclaveType,
    measurements,
    agentPublicKey,
    nonce,
  });

  return NextResponse.json({
    success: true,
    attestation: doc,
  }, { status: 201 });
}
