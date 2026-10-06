/**
 * Information-Flow Isolation (IFC) Layer
 *
 * Resolves the architectural tension:
 * Multi-Turn Information-Flow Isolation vs. Permanent Session Contamination.
 *
 * In naive systems, processing a single 'restricted' document in Turn 2 permanently
 * contaminates the entire multi-turn session, forcing all subsequent unrelated queries
 * into restricted local execution (causing performance and cost penalties).
 *
 * This module replaces monolithic session escalation with Fine-Grained Context Channels:
 *
 *   Session -> { Channel_A: Public } || { Channel_B: Restricted } || { Channel_C: Public }
 *
 * Information flow is governed by the Bell-LaPadula simple security property:
 * Flow(Channel_1 -> Channel_2) is ALLOWED iff Classification(Channel_1) <= Classification(Channel_2)
 * unless a verified sanitization filter declassifies the content.
 */

import {
  DataClassification,
  TrustBoundary,
  CLASSIFICATION_PRECEDENCE,
  SecurityEgressViolationError,
} from "./egress-policy-boundary";
import { type ModelMessage } from "../adapters";

export interface ContextChannel {
  channelId: string;
  classification: DataClassification;
  messages: ModelMessage[];
  createdAt: number;
  lastUpdatedAt: number;
  quarantined: boolean;
  taintSources: string[];
}

export interface ChannelFlowResult {
  allowed: boolean;
  sourceClassification: DataClassification;
  targetClassification: DataClassification;
  reason?: string;
  sanitizedContent?: string;
}

export class InformationFlowController {
  private channels = new Map<string, ContextChannel>();

  /**
   * Create or retrieve a named context channel with explicit classification boundary
   */
  getOrCreateChannel(channelId: string, initialClassification: DataClassification = "public"): ContextChannel {
    const existing = this.channels.get(channelId);
    if (existing) return existing;

    const channel: ContextChannel = {
      channelId,
      classification: initialClassification,
      messages: [],
      createdAt: Date.now(),
      lastUpdatedAt: Date.now(),
      quarantined: initialClassification === "restricted",
      taintSources: [],
    };
    this.channels.set(channelId, channel);
    return channel;
  }

  /**
   * Append a message to a channel while enforcing monotonicity within that channel
   */
  appendMessage(
    channelId: string,
    message: ModelMessage,
    messageClassification?: DataClassification,
    taintSource?: string
  ): ContextChannel {
    const channel = this.getOrCreateChannel(channelId);
    const msgClass = messageClassification || "public";

    // Monotonicity within channel: Channel classification can escalate but never downgrade
    if (CLASSIFICATION_PRECEDENCE[msgClass] > CLASSIFICATION_PRECEDENCE[channel.classification]) {
      channel.classification = msgClass;
      if (msgClass === "restricted") {
        channel.quarantined = true;
      }
    }

    if (taintSource) {
      channel.taintSources.push(taintSource);
    }

    channel.messages.push(message);
    channel.lastUpdatedAt = Date.now();
    return channel;
  }

  /**
   * Evaluate whether information can flow from sourceChannel to targetChannel
   * Enforces: Classification(Source) <= Classification(Target)
   */
  canFlow(sourceChannelId: string, targetChannelId: string): ChannelFlowResult {
    const source = this.channels.get(sourceChannelId);
    const target = this.channels.get(targetChannelId);

    if (!source || !target) {
      return {
        allowed: false,
        sourceClassification: source?.classification || "public",
        targetClassification: target?.classification || "public",
        reason: "Source or target context channel does not exist",
      };
    }

    const sourceLevel = CLASSIFICATION_PRECEDENCE[source.classification];
    const targetLevel = CLASSIFICATION_PRECEDENCE[target.classification];

    if (sourceLevel <= targetLevel) {
      return {
        allowed: true,
        sourceClassification: source.classification,
        targetClassification: target.classification,
      };
    }

    return {
      allowed: false,
      sourceClassification: source.classification,
      targetClassification: target.classification,
      reason: `Information-Flow Violation: High-security channel '${sourceChannelId}' (${source.classification}) cannot flow into lower-security channel '${targetChannelId}' (${target.classification}) without sanitization.`,
    };
  }

  /**
   * Explicit policy-authorized sanitization pipeline
   * Allows declassifying data across channels only when scrubbed
   */
  flowWithSanitization(
    sourceChannelId: string,
    targetChannelId: string,
    sanitizer: (content: string) => string
  ): ChannelFlowResult {
    const source = this.channels.get(sourceChannelId);
    const target = this.channels.get(targetChannelId);

    if (!source || !target) {
      throw new SecurityEgressViolationError(
        "Channel lookup failed during flowWithSanitization",
        "restricted",
        "public_hosted_cloud"
      );
    }

    // Combine source messages and sanitize
    const rawContent = source.messages.map((m) => m.content).join("\n");
    const sanitized = sanitizer(rawContent);

    // Append sanitized summary to target channel
    target.messages.push({
      role: "system",
      content: `[Sanitized Ingestion from ${sourceChannelId}]:\n${sanitized}`,
    });
    target.lastUpdatedAt = Date.now();

    return {
      allowed: true,
      sourceClassification: source.classification,
      targetClassification: target.classification,
      sanitizedContent: sanitized,
    };
  }

  /**
   * Determine whether a channel is eligible to route to a specific egress destination
   */
  isEgressAllowed(channelId: string, destination: TrustBoundary): boolean {
    const channel = this.channels.get(channelId);
    const classification = channel ? channel.classification : "public";

    if (classification === "restricted") {
      return destination === "local_device" || destination === "enterprise_vpc";
    }
    if (classification === "confidential") {
      return destination !== "public_hosted_cloud";
    }
    return true;
  }
}
