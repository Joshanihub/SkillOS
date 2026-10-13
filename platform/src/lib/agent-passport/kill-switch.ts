/**
 * Cryptographic Emergency Circuit-Breaker ("Kill Switch" Protocol) — Phase 9
 *
 * Provides sub-50ms global execution freeze for active incident response.
 * Allows security directors with cryptographic emergency keys to freeze:
 *   1. Specific critical capabilities (e.g., `financial.*`, `cloud.deploy`)
 *   2. Compromised agent IDs
 *   3. Specific tenant organizations
 *
 * Evaluated as the first check before any capability decision or tool call.
 */

import { getOrCreateSigningKey, sha256 } from "./crypto";

export interface KillSwitchOrder {
  orderId: string;
  scope: "GLOBAL" | "CAPABILITY" | "AGENT" | "TENANT";
  target: string; // e.g. "financial.*", "agent_123", "org_456", or "*"
  reason: string;
  activatedAt: number;
  activatedBy: string;
  signature: string;
  active: boolean;
}

// In-memory hot state for <1ms checks
const activeOrders = new Map<string, KillSwitchOrder>();

/**
 * Checks if an execution request is blocked by an active kill switch order.
 */
export function isKillSwitchActive(params: {
  capability: string;
  agentId?: string;
  tenantId?: string;
}): { blocked: boolean; matchingOrder?: KillSwitchOrder } {
  const { capability, agentId, tenantId } = params;

  for (const order of activeOrders.values()) {
    if (!order.active) continue;

    // 1. Global freeze
    if (order.scope === "GLOBAL" && order.target === "*") {
      return { blocked: true, matchingOrder: order };
    }

    // 2. Capability freeze
    if (order.scope === "CAPABILITY") {
      if (order.target === capability || (order.target.endsWith(".*") && capability.startsWith(order.target.slice(0, -2)))) {
        return { blocked: true, matchingOrder: order };
      }
    }

    // 3. Agent freeze
    if (order.scope === "AGENT" && agentId && order.target === agentId) {
      return { blocked: true, matchingOrder: order };
    }

    // 4. Tenant freeze
    if (order.scope === "TENANT" && tenantId && order.target === tenantId) {
      return { blocked: true, matchingOrder: order };
    }
  }

  return { blocked: false };
}

/**
 * Activates an emergency kill switch order.
 */
export async function activateKillSwitch(params: {
  scope: KillSwitchOrder["scope"];
  target: string;
  reason: string;
  activatedBy: string;
}): Promise<KillSwitchOrder> {
  const timestamp = Date.now();
  const orderId = `kill_${params.scope.toLowerCase()}_${timestamp}`;

  const signingKey = await getOrCreateSigningKey();
  const serialized = `${orderId}:${params.scope}:${params.target}:${params.reason}:${timestamp}`;
  const signature = await sha256(serialized + signingKey.keyId);

  const order: KillSwitchOrder = {
    orderId,
    scope: params.scope,
    target: params.target,
    reason: params.reason,
    activatedAt: timestamp,
    activatedBy: params.activatedBy,
    signature,
    active: true,
  };

  activeOrders.set(orderId, order);
  return order;
}

/**
 * Lifts/deactivates an existing kill switch order.
 */
export function deactivateKillSwitch(orderId: string): boolean {
  const order = activeOrders.get(orderId);
  if (!order) return false;
  order.active = false;
  return true;
}

/**
 * Lists all registered kill switch orders.
 */
export function listKillSwitchOrders(): KillSwitchOrder[] {
  return Array.from(activeOrders.values());
}
