/**
 * Real-Time Merkle Streaming Ledger (SSE / SIEM Pipeline) — Phase 7
 *
 * Broadcasts live cryptographic execution events, policy authorization decisions,
 * and rolling Merkle root checkpoints to enterprise SIEM platforms in real time.
 */

import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";

export interface LedgerStreamEvent {
  eventId: string;
  sequenceNumber: number;
  type: "RECEIPT_EMITTED" | "DECISION_RECORDED" | "CHUNK_COMMITTED" | "REVOCATION_ROLLED";
  timestamp: string;
  data: Record<string, unknown>;
  cumulativeHash: string;
}

class LedgerEventBroker extends EventEmitter {
  private sequence = 0;
  private lastHash = createHash("sha256").update("genesis_event").digest("hex");

  public publish(
    type: LedgerStreamEvent["type"],
    data: Record<string, unknown>
  ): LedgerStreamEvent {
    this.sequence++;
    const timestamp = new Date().toISOString();
    const eventId = `evt_${this.sequence}_${Date.now()}`;
    const payload = `${this.sequence}:${this.lastHash}:${type}:${timestamp}:${JSON.stringify(data)}`;
    const cumulativeHash = createHash("sha256").update(payload).digest("hex");
    this.lastHash = cumulativeHash;

    const event: LedgerStreamEvent = {
      eventId,
      sequenceNumber: this.sequence,
      type,
      timestamp,
      data,
      cumulativeHash,
    };

    this.emit("event", event);
    return event;
  }
}

export const ledgerEventBroker = new LedgerEventBroker();
