import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePhysicalAction,
  PhysicalEmergencyKillSwitch,
  PhysicalConstitutionSpec,
  PhysicalActionCommand,
} from "./physical-constitution";

const sampleSpec: PhysicalConstitutionSpec = {
  constitutionId: "const-humanoid-alpha",
  robotModel: "Apex-Robotics-H1",
  robotSerialNumber: "AR-H1-0042",
  firmwareVersion: "2.4.0",
  allowedTiers: ["OBSERVE_ONLY", "ADVISORY", "ACTUATE_WITH_GATE", "ACTUATE_AUTONOMOUS"],
  safetyEnvelope: {
    maxForceNewtons: 100,
    maxVelocityMps: 2.0,
    maxTorqueNm: 40,
    maxDisplacementM: 1.5,
    emergencyHaltLatencyMs: 50,
  },
  humanInTheLoopThresholds: {
    forceGateThresholdNewtons: 60,
    velocityGateThresholdMps: 1.2,
    proximityWarningMeters: 0.5,
  },
  killSwitchConfig: {
    heartbeatTimeoutMs: 100,
  },
};

const baseCommand: PhysicalActionCommand = {
  commandId: "cmd-001",
  timestamp: new Date().toISOString(),
  tier: "ACTUATE_AUTONOMOUS",
  actuatorTarget: "right_arm_end_effector",
  requestedForceNewtons: 30,
  requestedVelocityMps: 0.8,
  requestedTorqueNm: 15,
  displacementMeters: 0.4,
  sensorSnapshot: {
    timestamp: new Date().toISOString(),
    jointPositions: { shoulder_pitch: 0.2, elbow_flex: 0.8 },
    proximityMeters: 1.5,
  },
};

test("dcs physical: approves safe autonomous movement within limits", () => {
  const result = evaluatePhysicalAction(sampleSpec, baseCommand, "ARMED");
  assert.equal(result.approved, true);
  assert.equal(result.requiresGateClearance, false);
  assert.equal(result.violations.length, 0);
  assert.ok(result.sensorAuditHash.length === 64);
});

test("dcs physical: blocks actuation when OBSERVE_ONLY tier is commanded", () => {
  const command: PhysicalActionCommand = {
    ...baseCommand,
    tier: "OBSERVE_ONLY",
    requestedForceNewtons: 10,
  };
  const result = evaluatePhysicalAction(sampleSpec, command, "ARMED");
  assert.equal(result.approved, false);
  assert.ok(result.violations.some((v) => v.includes("OBSERVE_ONLY_VIOLATION")));
});

test("dcs physical: rejects movements exceeding force or velocity envelopes", () => {
  const excessiveCommand: PhysicalActionCommand = {
    ...baseCommand,
    requestedForceNewtons: 150, // Limit is 100N
    requestedVelocityMps: 3.5, // Limit is 2.0 m/s
  };
  const result = evaluatePhysicalAction(sampleSpec, excessiveCommand, "ARMED");
  assert.equal(result.approved, false);
  assert.ok(result.violations.some((v) => v.includes("FORCE_LIMIT_EXCEEDED")));
  assert.ok(result.violations.some((v) => v.includes("VELOCITY_LIMIT_EXCEEDED")));
});

test("dcs physical: enforces HITL gate when human proximity is violated", () => {
  const nearHumanCommand: PhysicalActionCommand = {
    ...baseCommand,
    sensorSnapshot: {
      ...baseCommand.sensorSnapshot,
      proximityMeters: 0.3, // Below 0.5m threshold
    },
  };

  // Autonomous actuation near human must fail closed
  const result = evaluatePhysicalAction(sampleSpec, nearHumanCommand, "ARMED");
  assert.equal(result.approved, false);
  assert.equal(result.requiresGateClearance, true);
  assert.ok(result.violations.some((v) => v.includes("HITL_GATE_REQUIRED")));

  // With ACTUATE_WITH_GATE and operator clearance signature, it succeeds
  const gatedCommand: PhysicalActionCommand = {
    ...nearHumanCommand,
    tier: "ACTUATE_WITH_GATE",
    humanClearanceSignature: "sig_operator_clearance_verified_ed25519_token",
  };
  const gatedResult = evaluatePhysicalAction(sampleSpec, gatedCommand, "ARMED");
  assert.equal(gatedResult.approved, true);
  assert.equal(gatedResult.requiresGateClearance, true);
});

test("dcs physical: emergency kill switch stops all physical commands with <50ms latency", () => {
  const killSwitch = new PhysicalEmergencyKillSwitch(50);
  assert.equal(killSwitch.isHalted(), false);

  let eventCaptured: any = null;
  killSwitch.on("emergency_halt", (evt) => {
    eventCaptured = evt;
  });

  const { latencyMs, state } = killSwitch.triggerEmergencyHalt("OBSTACLE_COLLISION_IMMINENT");
  assert.equal(state, "HALTED");
  assert.equal(killSwitch.isHalted(), true);
  assert.ok(latencyMs <= 50, `Halt latency ${latencyMs}ms must be <= 50ms`);
  assert.ok(eventCaptured);
  assert.equal(eventCaptured.reason, "OBSTACLE_COLLISION_IMMINENT");

  // While halted, all evaluations must fail closed
  const result = evaluatePhysicalAction(sampleSpec, baseCommand, killSwitch.getState());
  assert.equal(result.approved, false);
  assert.ok(result.violations.some((v) => v.includes("KILL_SWITCH_ACTIVE")));

  // Cryptographic reset requires minimum 32-char token
  assert.throws(() => killSwitch.resetToArmed("short_bad_token"));

  const resetSuccess = killSwitch.resetToArmed("crypto_operator_reset_token_64_bytes_entropy_verified");
  assert.equal(resetSuccess, true);
  assert.equal(killSwitch.isHalted(), false);
  assert.equal(killSwitch.getState(), "ARMED");
});
