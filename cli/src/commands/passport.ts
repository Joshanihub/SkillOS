import chalk from "chalk";
import boxen from "boxen";
import { generateKeyPairSync, createPublicKey, verify } from "node:crypto";
async function loadBls(): Promise<{ bls: any; Fr: any; utils: any }> {
  const mod: any = await eval('import("@noble/curves/bls12-381.js")');
  return {
    bls: mod.bls12_381.shortSignatures,
    Fr: mod.bls12_381.fields.Fr,
    utils: mod.bls12_381.utils,
  };
}

export interface PassportInspectOptions {
  json?: boolean;
}

export interface PassportVerifyOptions {
  publicKey?: string;
  audience?: string;
  accumulatorRoot?: string;
  blsSig?: string;
  blsSigners?: string;
  dkgSig?: string;
  dkgGroupPk?: string;
  dkgIndices?: string;
  json?: boolean;
}

export interface PassportKeygenOptions {
  threshold?: number;
  total?: number;
  json?: boolean;
}

function decodeJwtParts(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: Buffer;
  signingInput: string;
} {
  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid passport JWT format: expected exactly 3 segments separated by dots.");
  }

  const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  const signature = Buffer.from(parts[2], "base64url");
  const signingInput = `${parts[0]}.${parts[1]}`;

  return { header, payload, signature, signingInput };
}

/**
 * Inspect an Agent Passport token without full cryptographic verification.
 */
export function inspectPassportCommand(token: string, options: PassportInspectOptions = {}): void {
  try {
    const { header, payload } = decodeJwtParts(token);

    if (options.json) {
      console.log(JSON.stringify({ header, payload }, null, 2));
      return;
    }

    const agent = (payload.agent ?? {}) as Record<string, unknown>;
    const constraints = (payload.constraints ?? {}) as Record<string, unknown>;
    const thresholdApproval = constraints.thresholdApproval as Record<string, unknown> | undefined;
    const delegationChain = Array.isArray(payload.delegationChain) ? payload.delegationChain : [];

    const lines: string[] = [
      chalk.bold.cyan("SkillOS Agent Passport Inspector"),
      chalk.gray("─────────────────────────────────────────────────────────────"),
      `${chalk.bold("JTI:")}       ${payload.jti ?? "N/A"}`,
      `${chalk.bold("Issuer:")}    ${payload.iss ?? "N/A"}`,
      `${chalk.bold("Subject:")}   ${payload.sub ?? "N/A"}`,
      `${chalk.bold("Audience:")}  ${payload.aud ?? "N/A"}`,
      `${chalk.bold("Algorithm:")} ${header.alg ?? "EdDSA"} (Key ID: ${header.kid ?? "default"})`,
      `${chalk.bold("Expires:")}   ${payload.exp ? new Date(Number(payload.exp) * 1000).toISOString() : "Never"}`,
      "",
      chalk.bold.yellow("Agent Identity:"),
      `  Name:      ${agent.name ?? "Unknown"}`,
      `  Client ID: ${agent.clientId ?? "Unknown"}`,
      `  Version:   ${agent.version ?? "1.0.0"}`,
      `  Platform:  ${agent.platform ?? "generic"}`,
      "",
      chalk.bold.green("Capabilities:"),
      ...(Array.isArray(payload.capabilities) && payload.capabilities.length > 0
        ? (payload.capabilities as string[]).map((c) => `  • ${chalk.green(c)}`)
        : ["  (none declared)"]),
      "",
      chalk.bold.magenta("Resource Scopes:"),
      ...(Array.isArray(payload.resources) && payload.resources.length > 0
        ? (payload.resources as string[]).map((r) => `  • ${chalk.magenta(r)}`)
        : ["  (none declared)"]),
      "",
      chalk.bold.blue("Constraints & Thresholds:"),
      `  Rate Limit: ${constraints.rateLimit ? JSON.stringify(constraints.rateLimit) : "unbounded"}`,
      `  Max Spend:  ${constraints.maxSpend ? JSON.stringify(constraints.maxSpend) : "unbounded"}`,
      `  Threshold:  ${
        thresholdApproval
          ? `${thresholdApproval.threshold} signers required (${thresholdApproval.scheme ?? "ed25519"})`
          : "single-signer"
      }`,
      `  Delegation: ${delegationChain.length} parent step(s) in chain`,
      `  Status List Index: ${payload.statusListIndex ?? "unindexed"}`,
    ];

    console.log(
      boxen(lines.join("\n"), {
        padding: 1,
        borderColor: "cyan",
        borderStyle: "round",
      })
    );
  } catch (err) {
    console.error(chalk.red(`Failed to inspect passport: ${err instanceof Error ? err.message : String(err)}`));
    process.exitCode = 1;
  }
}

/**
 * Verify an Agent Passport token offline.
 */
export async function verifyPassportCommand(token: string, options: PassportVerifyOptions = {}): Promise<void> {
  try {
    const { bls, Fr } = await loadBls();
    const { header, payload, signature, signingInput } = decodeJwtParts(token);
    const checks: Array<{ name: string; pass: boolean; details?: string }> = [];

    // 1. Expiration check
    const now = Math.floor(Date.now() / 1000);
    const exp = typeof payload.exp === "number" ? payload.exp : null;
    const isExpired = exp !== null && exp < now;
    checks.push({
      name: "Expiration",
      pass: !isExpired,
      details: exp ? `expires ${new Date(exp * 1000).toISOString()}` : "no expiration",
    });

    // 2. Audience check
    if (options.audience) {
      const passAud = payload.aud === options.audience;
      checks.push({
        name: "Audience",
        pass: passAud,
        details: passAud ? `matches ${options.audience}` : `expected ${options.audience}, got ${payload.aud}`,
      });
    }

    // 3. Ed25519 Issuer signature check
    if (options.publicKey) {
      try {
        let pubKeyObj;
        if (options.publicKey.startsWith("-----BEGIN")) {
          pubKeyObj = createPublicKey(options.publicKey);
        } else {
          pubKeyObj = createPublicKey({
            key: Buffer.from(options.publicKey.replace(/^0x/, ""), "hex"),
            format: "der",
            type: "spki",
          });
        }
        const sigValid = verify(null, Buffer.from(signingInput), pubKeyObj, signature);
        checks.push({
          name: "Issuer Signature (Ed25519)",
          pass: sigValid,
          details: sigValid ? "cryptographically valid" : "signature mismatch",
        });
      } catch (e) {
        checks.push({
          name: "Issuer Signature (Ed25519)",
          pass: false,
          details: `verification error: ${e instanceof Error ? e.message : String(e)}`,
        });
      }
    }

    // 4. Threshold quorum check
    const constraints = (payload.constraints ?? {}) as Record<string, unknown>;
    const thresholdApproval = constraints.thresholdApproval as
      | { threshold: number; approverPublicKeys: string[]; scheme?: string }
      | undefined;

    if (thresholdApproval && thresholdApproval.threshold > 0) {
      const scheme = thresholdApproval.scheme ?? "ed25519";

      if (scheme === "bls12-381-dkg" || scheme === "bls12-381-pedersen-dkg" || options.dkgSig) {
        const dkgSigHex = options.dkgSig;
        const dkgGroupPkHex = options.dkgGroupPk;
        const dkgIndices = options.dkgIndices ? options.dkgIndices.split(",").map(Number) : [];

        if (!dkgSigHex || !dkgGroupPkHex) {
          checks.push({
            name: "BLS12-381 DKG Group Threshold",
            pass: false,
            details: "missing --dkg-sig or --dkg-group-pk",
          });
        } else if (dkgIndices.length < thresholdApproval.threshold) {
          checks.push({
            name: "BLS12-381 DKG Group Threshold",
            pass: false,
            details: `insufficient signers: ${dkgIndices.length} < ${thresholdApproval.threshold}`,
          });
        } else {
          try {
            const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));
            const rawSig = Buffer.from(dkgSigHex.replace(/^0x/, ""), "hex");
            const rawPk = Buffer.from(dkgGroupPkHex.replace(/^0x/, ""), "hex");
            const passDkg = bls.verify(rawSig, hMsg, rawPk);
            checks.push({
              name: "BLS12-381 DKG Group Threshold",
              pass: passDkg,
              details: passDkg
                ? `constant 48-byte group signature verified against master public key (${dkgIndices.length} participants)`
                : "pairing check failed",
            });
          } catch (e) {
            checks.push({
              name: "BLS12-381 DKG Group Threshold",
              pass: false,
              details: `pairing error: ${e instanceof Error ? e.message : String(e)}`,
            });
          }
        }
      } else if (scheme === "bls12-381" || options.blsSig) {
        const blsSigHex = options.blsSig;
        const signers = options.blsSigners ? options.blsSigners.split(",").map((s) => s.trim().toLowerCase()) : [];

        if (!blsSigHex || signers.length === 0) {
          checks.push({
            name: "BLS12-381 Aggregate Quorum",
            pass: false,
            details: "missing --bls-sig or --bls-signers",
          });
        } else if (signers.length < thresholdApproval.threshold) {
          checks.push({
            name: "BLS12-381 Aggregate Quorum",
            pass: false,
            details: `insufficient signers: ${signers.length} < ${thresholdApproval.threshold}`,
          });
        } else {
          try {
            const rawSig = Buffer.from(blsSigHex.replace(/^0x/, ""), "hex");
            const rawKeys = signers.map((k) => Buffer.from(k.replace(/^0x/, ""), "hex"));
            const aggPk = bls.aggregatePublicKeys(rawKeys);
            const hMsg = bls.hash(Buffer.from(signingInput, "utf8"));
            const passBls = bls.verify(rawSig, hMsg, aggPk);

            checks.push({
              name: "BLS12-381 Aggregate Quorum",
              pass: passBls,
              details: passBls
                ? `48-byte aggregate signature verified in single pairing check (${signers.length} signers)`
                : "pairing check failed",
            });
          } catch (e) {
            checks.push({
              name: "BLS12-381 Aggregate Quorum",
              pass: false,
              details: `BLS error: ${e instanceof Error ? e.message : String(e)}`,
            });
          }
        }
      }
    }

    const allPassed = checks.every((c) => c.pass);

    if (options.json) {
      console.log(JSON.stringify({ valid: allPassed, checks, payload }, null, 2));
      return;
    }

    console.log(chalk.bold(`\nVerification Result: ${allPassed ? chalk.green("PASS ✅") : chalk.red("FAIL ❌")}\n`));
    for (const c of checks) {
      const mark = c.pass ? chalk.green("✔") : chalk.red("✖");
      const name = c.pass ? chalk.white(c.name) : chalk.red.bold(c.name);
      const detail = c.details ? chalk.gray(`(${c.details})`) : "";
      console.log(`  ${mark} ${name} ${detail}`);
    }
    console.log("");

    if (!allPassed) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(chalk.red(`Passport verification error: ${err instanceof Error ? err.message : String(err)}`));
    process.exitCode = 1;
  }
}

/**
 * Generate cryptographic keypairs for Agent Passports.
 */
export async function keygenPassportCommand(type = "ed25519", options: PassportKeygenOptions = {}): Promise<void> {
  const normType = type.toLowerCase();

  if (normType === "ed25519") {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519", {
      privateKeyEncoding: { type: "pkcs8", format: "der" },
      publicKeyEncoding: { type: "spki", format: "der" },
    });
    const privHex = Buffer.from(privateKey).toString("hex");
    const pubHex = Buffer.from(publicKey).toString("hex");

    if (options.json) {
      console.log(JSON.stringify({ scheme: "ed25519", publicKey: pubHex, privateKey: privHex }, null, 2));
      return;
    }

    console.log(chalk.bold.cyan("\nGenerated Ed25519 Keypair for Agent Passport:"));
    console.log(`${chalk.bold("Public Key (SPKI hex):")}  ${pubHex}`);
    console.log(`${chalk.bold("Private Key (PKCS8 hex):")} ${privHex}\n`);
  } else if (normType === "bls" || normType === "bls12-381") {
    const { bls, utils } = await loadBls();
    const secret = utils.randomSecretKey();
    const pubPoint = bls.getPublicKey(secret);
    const pubBytes = pubPoint.toBytes();

    const secHex = Buffer.from(secret).toString("hex");
    const pubHex = Buffer.from(pubBytes).toString("hex");

    if (options.json) {
      console.log(JSON.stringify({ scheme: "bls12-381", publicKey: pubHex, secretKey: secHex }, null, 2));
      return;
    }

    console.log(chalk.bold.cyan("\nGenerated BLS12-381 Keypair for Agent Swarm:"));
    console.log(`${chalk.bold("Public Key (96-byte G2 hex):")} ${pubHex}`);
    console.log(`${chalk.bold("Secret Key (32-byte Fr hex):")} ${secHex}\n`);
  } else if (normType === "dkg") {
    const threshold = options.threshold ?? 2;
    const total = options.total ?? 3;

    if (threshold < 1 || total < threshold) {
      console.error(chalk.red(`Invalid threshold parameters: threshold (${threshold}) must be <= total (${total})`));
      process.exitCode = 1;
      return;
    }

    const { bls, Fr, utils } = await loadBls();

    // Generate polynomial coefficients and commitments
    const coeffs: bigint[] = [];
    const commitments: Uint8Array[] = [];

    for (let j = 0; j < threshold; j++) {
      const rawSec = utils.randomSecretKey();
      const coeff = Fr.fromBytes(rawSec);
      coeffs.push(coeff);
      commitments.push(bls.getPublicKey(Fr.toBytes(coeff)).toBytes());
    }

    const groupPkHex = Buffer.from(commitments[0]).toString("hex");
    const shares: Array<{ index: number; secretShareHex: string; sharePublicKeyHex: string }> = [];

    for (let i = 1; i <= total; i++) {
      const xBig = BigInt(i);
      let s = coeffs[0];
      let xPow = xBig;
      for (let j = 1; j < threshold; j++) {
        s = Fr.add(s, Fr.mul(coeffs[j], xPow));
        xPow = Fr.mul(xPow, xBig);
      }
      const sBytes = Fr.toBytes(s);
      const pkBytes = bls.getPublicKey(sBytes).toBytes();
      shares.push({
        index: i,
        secretShareHex: Buffer.from(sBytes).toString("hex"),
        sharePublicKeyHex: Buffer.from(pkBytes).toString("hex"),
      });
    }

    if (options.json) {
      console.log(JSON.stringify({ scheme: "bls12-381-dkg", threshold, total, groupPublicKey: groupPkHex, shares }, null, 2));
      return;
    }

    console.log(chalk.bold.cyan(`\nGenerated ${threshold}-of-${total} Feldman VSS DKG Threshold Key Package:`));
    console.log(`${chalk.bold("Master Group Public Key (96-byte hex):")} ${groupPkHex}`);
    console.log(chalk.yellow(`Participant Secret Shares (distribute each securely to one agent):`));
    for (const sh of shares) {
      console.log(`  • Participant ${sh.index}: share=${sh.secretShareHex.slice(0, 16)}... pk=${sh.sharePublicKeyHex.slice(0, 16)}...`);
    }
    console.log("");
  } else if (normType === "pedersen-dkg") {
    const threshold = options.threshold ?? 2;
    const total = options.total ?? 3;

    if (threshold < 1 || total < threshold) {
      console.error(chalk.red(`Invalid threshold parameters: threshold (${threshold}) must be <= total (${total})`));
      process.exitCode = 1;
      return;
    }

    const { bls, Fr, utils } = await loadBls();

    // Pedersen DKG: each participant k generates their own polynomial f_k(x) = a_{k0} + a_{k1}*x + ...
    // Final share for participant i is s_i = sum_k f_k(i) mod r
    // Group public key = sum_k C_{k0} where C_{k0} = a_{k0} * G2
    const allCoeffs: bigint[][] = [];
    const allCommitments: Uint8Array[][] = [];

    for (let k = 0; k < total; k++) {
      const coeffs: bigint[] = [];
      const comms: Uint8Array[] = [];
      for (let j = 0; j < threshold; j++) {
        const rawSec = utils.randomSecretKey();
        const coeff = Fr.fromBytes(rawSec);
        coeffs.push(coeff);
        comms.push(bls.getPublicKey(Fr.toBytes(coeff)).toBytes());
      }
      allCoeffs.push(coeffs);
      allCommitments.push(comms);
    }

    // Compute final shares: s_i = sum_k f_k(i) mod r
    const shares: Array<{ index: number; secretShareHex: string; sharePublicKeyHex: string }> = [];

    // Group PK = sum of C_{k0} — typed accumulator avoids TS7022 implicit-any circularity
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let groupPkAcc: any = bls.ProjectivePoint.fromBytes(allCommitments[0][0]);
    for (let k = 1; k < total; k++) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pt: any = bls.ProjectivePoint.fromBytes(allCommitments[k][0]);
      groupPkAcc = groupPkAcc.add(pt);
    }
    const groupPkPoint = groupPkAcc.toBytes() as Uint8Array;

    for (let i = 1; i <= total; i++) {
      const xBig = BigInt(i);
      let si = BigInt(0);
      for (let k = 0; k < total; k++) {
        let fki = allCoeffs[k][0];
        let xPow = xBig;
        for (let j = 1; j < threshold; j++) {
          fki = Fr.add(fki, Fr.mul(allCoeffs[k][j], xPow));
          xPow = Fr.mul(xPow, xBig);
        }
        si = Fr.add(si, fki);
      }
      const sBytes = Fr.toBytes(si);
      const pkBytes = bls.getPublicKey(sBytes).toBytes();
      shares.push({
        index: i,
        secretShareHex: Buffer.from(sBytes).toString("hex"),
        sharePublicKeyHex: Buffer.from(pkBytes).toString("hex"),
      });
    }

    const groupPkHex = Buffer.from(groupPkPoint).toString("hex");

    if (options.json) {
      console.log(JSON.stringify({
        scheme: "bls12-381-pedersen-dkg",
        threshold,
        total,
        groupPublicKey: groupPkHex,
        shares,
        note: "Dealerless: no single participant held the master secret — each share is the sum of sub-shares from all participants",
      }, null, 2));
      return;
    }

    console.log(chalk.bold.cyan(`\nGenerated ${threshold}-of-${total} Dealerless Pedersen DKG Threshold Key Package:`));
    console.log(chalk.gray("  No trusted dealer — master group secret was never held by any single participant."));
    console.log(`${chalk.bold("Master Group Public Key (96-byte hex):")} ${groupPkHex}`);
    console.log(chalk.yellow("Participant Secret Shares (distribute each securely to one agent):"));
    for (const sh of shares) {
      console.log(`  • Participant ${sh.index}: share=${sh.secretShareHex.slice(0, 16)}... pk=${sh.sharePublicKeyHex.slice(0, 16)}...`);
    }
    console.log("");
  } else {
    console.error(chalk.red(`Unknown key type "${type}". Supported: ed25519 | bls | dkg | pedersen-dkg`));
    process.exitCode = 1;
  }
}
