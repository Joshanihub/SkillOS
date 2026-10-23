"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import ReactMarkdown from "react-markdown";
import { ArrowLeft, ArrowRight, CheckCircle, Circle, Confetti, FileArrowUp, Microphone, PaperPlaneTilt, Robot, Sparkle, SpinnerGap, StopCircle, UserCircle, VideoCamera, WarningCircle, X } from "@phosphor-icons/react";
import styles from "./Studio.module.css";

const STEPS = [
  { id: 1, title: "Define your expertise", desc: "Tell us what domain you want to encode." },
  { id: 2, title: "Demonstrate the process", desc: "Walk through how you'd approach the task, step by step." },
  { id: 3, title: "AI extracts the structure", desc: "We extract the decision tree, failure modes, and quality gates." },
  { id: 4, title: "Review the SDS draft", desc: "Edit each of the 13 skill components in a structured editor." },
  { id: 5, title: "Review & submit", desc: "Submit the draft to the review queue; publication follows SDS validation." },
];

const SDS_COMPONENT_LABELS = [
  "Skill Metadata",
  "Professional Identity",
  "Knowledge Taxonomy",
  "Capability Boundaries",
  "Decision Engine",
  "Constraint Matrix",
  "Failure Mode Library",
  "Quality Gates",
  "Output Templates",
  "Ethical Constraint Layer",
  "Safety Layer",
  "Collaboration Contract",
  "Validation Record",
];

type Phase = "landing" | "recording" | "extracting" | "reviewing" | "submitting" | "done";

interface Message { role: "system" | "user" | "assistant"; content: string; }
type CaptureMode = "audio" | "video";

interface SDSDraft {
  skill_name: string;
  display_name: string;
  tier: number;
  domain: string;
  description: string;
  completeness_pct: number;
  missing_components: string[];
  extraction_method: "llm";
  components: Record<string, string>;
}


const COMPONENT_KEYS = [
  "metadata", "professional_identity", "knowledge_taxonomy", "capability_boundaries",
  "decision_engine", "constraint_matrix", "failure_modes", "quality_gates",
  "output_templates", "ethical_constraints", "safety_layer", "collaboration_contract",
  "validation_record",
];

const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_SOURCE_BYTES = 1 * 1024 * 1024;
const MAX_STUDIO_MESSAGE_CHARACTERS = 12_000;
const TEXT_SOURCE_TYPES = new Set(["text/plain", "text/markdown"]);

const RECORDING_CHECKLIST = [
  { turnsRequired: 1, label: "Identify core expertise domain and tier" },
  { turnsRequired: 2, label: "Extract capabilities and boundaries" },
  { turnsRequired: 3, label: "Define quality gates and failure modes" },
  { turnsRequired: 4, label: "Establish collaboration triggers" },
] as const;

function stopMediaTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("ogg")) return "ogg";
  if (mimeType.includes("wav")) return "wav";
  return "webm";
}

export default function StudioClient() {
  const { status: authenticationStatus } = useSession();
  const [phase, setPhase] = useState<Phase>("landing");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SDSDraft | null>(null);
  const [editedComponents, setEditedComponents] = useState<Record<string, string>>({});
  const [activeComponent, setActiveComponent] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submissionWarnings, setSubmissionWarnings] = useState<string[]>([]);
  const [captureMode, setCaptureMode] = useState<CaptureMode | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [mediaStatus, setMediaStatus] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const shouldTranscribeRef = useRef(true);
  const userTurnCount = messages.filter((message) => message.role === "user").length;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    if (captureMode === "video" && videoPreviewRef.current && mediaStreamRef.current) {
      videoPreviewRef.current.srcObject = mediaStreamRef.current;
    }
  }, [captureMode, isCapturing]);

  useEffect(() => {
    return () => {
      shouldTranscribeRef.current = false;
      stopMediaTracks(mediaStreamRef.current);
    };
  }, []);

  const startRecording = () => {
    if (authenticationStatus === "unauthenticated") {
      void signIn("github", { callbackUrl: "/studio" });
      return;
    }

    if (authenticationStatus === "authenticated") {
      setPhase("recording");
    }
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || isLoading) return;

    const userMsg: Message = { role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/studio/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, message: text, messages: [...messages, userMsg] }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }

      const data = await res.json() as { sessionId: string; reply: string; readyToExtract: boolean };
      if (data.sessionId) setSessionId(data.sessionId);
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);

      if (data.readyToExtract) {
        setTimeout(() => startExtraction(data.sessionId ?? sessionId), 1200);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${err instanceof Error ? err.message : "Something went wrong. Please try again."}` },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const transcribeMedia = async (mediaFile: File): Promise<void> => {
    if (mediaFile.size > MAX_MEDIA_BYTES) {
      setMediaStatus("That recording is larger than 10 MB. Shorten it or upload a smaller clip.");
      return;
    }

    setIsTranscribing(true);
    setMediaStatus("Sending the selected media to OpenAI for transcription. SkillOS does not save the original file; review the transcript before submitting it.");
    try {
      const formData = new FormData();
      formData.set("file", mediaFile, mediaFile.name);
      const response = await fetch("/api/studio/transcribe", { method: "POST", body: formData });
      const payload = await response.json().catch(() => ({})) as { error?: string; text?: string };
      if (!response.ok || !payload.text) {
        throw new Error(payload.error ?? "Transcription could not be completed.");
      }

      const transcript = payload.text;
      if (input.trim().length + transcript.length > MAX_STUDIO_MESSAGE_CHARACTERS) {
        setMediaStatus("That transcript is too long for one response. Split the recording into shorter clips.");
        return;
      }
      setInput((current) => current.trim() ? `${current.trim()}\n\n${transcript}` : transcript);
      setMediaStatus("Transcript added to the composer. Review or edit it before you send it.");
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch (error) {
      setMediaStatus(error instanceof Error ? error.message : "Transcription could not be completed.");
    } finally {
      setIsTranscribing(false);
    }
  };

  const startCapture = async (nextCaptureMode: CaptureMode): Promise<void> => {
    if (isCapturing || isTranscribing) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMediaStatus("This browser does not support in-browser recording. Upload an audio or video file instead.");
      return;
    }

    try {
      shouldTranscribeRef.current = true;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: nextCaptureMode === "video" ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } } : false,
      });
      const recorder = new MediaRecorder(stream);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      mediaChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) mediaChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const recordingMimeType = recorder.mimeType || (nextCaptureMode === "video" ? "video/webm" : "audio/webm");
        const recordedFile = new File(
          mediaChunksRef.current,
          `skill-recording.${extensionForMimeType(recordingMimeType)}`,
          { type: recordingMimeType },
        );
        stopMediaTracks(mediaStreamRef.current);
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        mediaChunksRef.current = [];
        setCaptureMode(null);
        setIsCapturing(false);
        if (shouldTranscribeRef.current) void transcribeMedia(recordedFile);
      };
      recorder.start();
      setCaptureMode(nextCaptureMode);
      setIsCapturing(true);
      setMediaStatus(nextCaptureMode === "video" ? "Camera and microphone are recording locally." : "Microphone is recording locally.");
    } catch {
      stopMediaTracks(mediaStreamRef.current);
      mediaStreamRef.current = null;
      mediaRecorderRef.current = null;
      setCaptureMode(null);
      setMediaStatus("Skill Studio could not access that device. Check your browser permission and try again.");
    }
  };

  const stopCapture = (): void => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    recorder.stop();
    setMediaStatus("Preparing your recording for transcription…");
  };

  const discardCapture = (): void => {
    shouldTranscribeRef.current = false;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stopMediaTracks(mediaStreamRef.current);
    mediaStreamRef.current = null;
    mediaRecorderRef.current = null;
    mediaChunksRef.current = [];
    setCaptureMode(null);
    setIsCapturing(false);
    setMediaStatus("Recording discarded. No media was uploaded.");
  };

  const handleSourceFile = async (file: File | undefined): Promise<void> => {
    if (!file || isCapturing || isTranscribing) return;

    if (file.type.startsWith("audio/") || file.type.startsWith("video/")) {
      await transcribeMedia(file);
      return;
    }

    const extension = file.name.split(".").pop()?.toLowerCase();
    if (TEXT_SOURCE_TYPES.has(file.type) || extension === "txt" || extension === "md") {
      if (file.size > MAX_TEXT_SOURCE_BYTES) {
        setMediaStatus("Text notes must be 1 MB or smaller.");
        return;
      }
      const text = (await file.text()).trim();
      if (!text) {
        setMediaStatus("That text file is empty.");
        return;
      }
      if (input.trim().length + text.length > MAX_STUDIO_MESSAGE_CHARACTERS) {
        setMediaStatus("That note is too long for one response. Add the relevant excerpt instead.");
        return;
      }
      setInput((current) => current.trim() ? `${current.trim()}\n\n${text}` : text);
      setMediaStatus(`Added text from ${file.name}. Review it before you send it.`);
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }

    setMediaStatus("Use audio or video up to 10 MB, or a plain-text .txt or .md note up to 1 MB.");
  };

  const startExtraction = async (sid: string | null) => {
    if (!sid) return;
    setPhase("extracting");
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: "I have enough context to extract the skill structure. Starting SDS extraction now." },
    ]);

    try {
      const res = await fetch("/api/studio/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sid }),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(error.error ?? `Extract failed: ${res.status}`);
      }
      const data = await res.json() as { draft: SDSDraft };
      setDraft(data.draft);
      setEditedComponents(data.draft.components ?? {});
      setPhase("reviewing");
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Extraction failed: ${err instanceof Error ? err.message : "Unknown error"}. Please try again.` },
      ]);
      setPhase("recording");
    }
  };

  const submitDraft = async () => {
    if (!draft || !sessionId) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/studio/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          skillName: draft.skill_name,
          displayName: draft.display_name,
          components: editedComponents,
        }),
      });
      const responseBody = await res.json().catch(() => null) as {
        error?: string;
        message?: string;
        validationReport?: { warnings?: string[]; missingComponents?: string[]; hollowComponents?: string[] };
      } | null;
      if (!res.ok) {
        const report = responseBody?.validationReport;
        const affected = [...(report?.missingComponents ?? []), ...(report?.hollowComponents ?? [])];
        throw new Error([
          responseBody?.error ?? `Submit failed: ${res.status}`,
          ...(affected.length ? [`Review these components: ${affected.join(", ")}.`] : []),
        ].join(" "));
      }
      setSubmissionWarnings(responseBody?.validationReport?.warnings ?? []);
      setPhase("done");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Submission failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Landing ────────────────────────────────────────────────────────────────
  if (phase === "landing") {
    return (
      <div className="container section">
        <div className={styles.landingHeader}>
          <div className={styles.landingIcon}><Microphone size={48} weight="duotone" aria-hidden="true" /></div>
          <h1>Skill Studio</h1>
          <p>
            You don't need to know prompt engineering. Walk through how you work —
            we'll extract the structure and build the skill for you.
          </p>
          <button className="btn btn--primary btn--lg" id="studio-start-btn" onClick={startRecording} disabled={authenticationStatus === "loading"}>
            {authenticationStatus === "authenticated" ? "Start recording" : authenticationStatus === "loading" ? "Checking access…" : "Sign in to start"}
          </button>
        </div>

        <div id="how-it-works" className={styles.howItWorks}>
          <h2>How it works</h2>
          <div className={styles.stepsList}>
            {STEPS.map((step) => (
              <div key={step.id} className={`card ${styles.stepCard}`}>
                <div className={styles.stepNumber}>{step.id}</div>
                <div>
                  <div className={styles.stepTitle}>{step.title}</div>
                  <p className={styles.stepDesc}>{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Extracting ─────────────────────────────────────────────────────────────
  if (phase === "extracting") {
    return (
      <div className={`container section ${styles.extractingContainer}`}>
        <div className={styles.extractingIcon}><Sparkle size={44} weight="duotone" aria-hidden="true" /></div>
        <h2>Extracting skill structure…</h2>
        <p className={styles.extractingSubtitle}>
          Analysing your demonstration and generating all 13 SDS components.
        </p>
        <div className={styles.extractingList}>
          {SDS_COMPONENT_LABELS.map((label, i) => (
            <div key={i} className={styles.extractingItem}>
              <div className="skeleton" style={{ width: 16, height: 16, borderRadius: "var(--radius-full)", flexShrink: 0 }} />
              {String(i + 1).padStart(2, "0")}. {label}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ── Reviewing — real SDS draft editor ─────────────────────────────────────
  if (phase === "reviewing" && draft) {
    const currentKey = COMPONENT_KEYS[activeComponent];
    return (
      <div className={styles.reviewLayout}>
        {/* Sidebar — component navigator */}
        <aside className={styles.reviewSidebar}>
          <div className={styles.draftMeta}>
            <div className={styles.draftTitle}>{draft.display_name}</div>
            <div className={styles.draftBadges}>
              <span className={`badge badge--tier-${draft.tier}`}>Tier {draft.tier}</span>
              <span className="badge">{draft.domain}</span>
            </div>
            <div className={styles.draftStat}>
              Completeness: <strong style={{ color: draft.completeness_pct >= 80 ? "var(--accent)" : "#ef4444" }}>{draft.completeness_pct}%</strong>
            </div>
            <div className={styles.draftStat}>
              Extracted via: <strong>{draft.extraction_method}</strong>
            </div>
          </div>

          <div className={styles.componentNavTitle}>
            13 Components
          </div>
          <nav className={styles.componentList}>
            {SDS_COMPONENT_LABELS.map((label, i) => (
              <button
                key={i}
                onClick={() => setActiveComponent(i)}
                id={`sds-nav-${i}`}
                className={`${styles.componentBtn} ${activeComponent === i ? styles["componentBtn--active"] : ""}`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
                  <span style={{ fontFamily: "var(--font-mono)", flexShrink: 0 }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {label}
                </div>
                {/* Visual completion indicator based on content existance */}
                {editedComponents[COMPONENT_KEYS[i]] && editedComponents[COMPONENT_KEYS[i]].length > 10 ? (
                  <CheckCircle className={`${styles.statusIcon} ${styles["statusIcon--success"]}`} size={12} weight="fill" aria-label="Complete" />
                ) : (
                  <WarningCircle className={`${styles.statusIcon} ${styles["statusIcon--warning"]}`} size={12} weight="fill" aria-label="Needs content" />
                )}
              </button>
            ))}
          </nav>

          <div style={{ marginTop: "var(--space-6)", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
            <button
              className="btn btn--primary"
              id="studio-submit-btn"
              onClick={submitDraft}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Submitting…" : "Submit for review"}
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => { setPhase("landing"); setMessages([]); setSessionId(null); setDraft(null); }}>
              <ArrowLeft size={14} aria-hidden="true" /> Start over
            </button>
          </div>
        </aside>

        {/* Editor pane */}
        <section className={styles.reviewMain}>
          <div className={styles.reviewHeader}>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-lg)", fontWeight: 700, color: "var(--accent)" }}>
                {String(activeComponent + 1).padStart(2, "0")}
              </span>
              <h2 className={styles.reviewHeaderTitle}>{SDS_COMPONENT_LABELS[activeComponent]}</h2>
            </div>
          </div>

          <div className={styles.reviewContent}>
            <div style={{ maxWidth: 860, marginInline: "auto", height: "100%", display: "flex", flexDirection: "column" }}>
              <textarea
                id={`sds-editor-${activeComponent}`}
                value={editedComponents[currentKey] ?? ""}
                onChange={(e) => setEditedComponents(prev => ({ ...prev, [currentKey]: e.target.value }))}
                className={styles.componentTextarea}
                placeholder={`Enter content for component ${activeComponent + 1}: ${SDS_COMPONENT_LABELS[activeComponent]}`}
                aria-label={`Edit ${SDS_COMPONENT_LABELS[activeComponent]}`}
              />

              {submitError && (
                <div className="card" style={{ marginTop: "var(--space-4)", borderColor: "#ef444460", background: "rgba(239, 68, 68, 0.1)", color: "#ef4444", fontSize: "var(--text-sm)" }}>
                  <WarningCircle size={16} weight="fill" aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
                  {submitError}
                </div>
              )}

              {draft.missing_components.length > 0 && (
                <div className="card" style={{ marginTop: "var(--space-6)", borderColor: "#ef444440", background: "#ef444408" }}>
                  <div style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "#ef4444", marginBottom: "var(--space-2)" }}>
                    <WarningCircle size={16} weight="fill" aria-hidden="true" /> Components needing attention
                  </div>
                  <ul style={{ margin: 0, paddingLeft: "var(--space-5)", fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
                    {draft.missing_components.map(c => <li key={c}>{c}</li>)}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className={styles.reviewFooter}>
            <button
              className="btn btn--secondary btn--sm"
              disabled={activeComponent === 0}
              onClick={() => setActiveComponent(i => i - 1)}
              id="sds-prev-btn"
            >
              <ArrowLeft size={14} aria-hidden="true" /> Previous
            </button>
            {activeComponent < 12 ? (
              <button
                className="btn btn--primary btn--sm"
                onClick={() => setActiveComponent(i => i + 1)}
                id="sds-next-btn"
              >
                Next <ArrowRight size={14} aria-hidden="true" />
              </button>
            ) : (
              <button
                className="btn btn--primary"
                onClick={submitDraft}
                disabled={isSubmitting}
                id="sds-finish-btn"
              >
                {isSubmitting ? "Submitting…" : <>Submit for review <CheckCircle size={16} aria-hidden="true" /></>}
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  // ── Done ───────────────────────────────────────────────────────────────────
  if (phase === "done") {
    return (
      <div className={`container section ${styles.extractingContainer}`}>
        <div className={styles.landingIcon} style={{ animation: "none", transform: "none" }}><Confetti size={48} weight="duotone" aria-hidden="true" /></div>
        <h2>Skill submitted for review!</h2>
        <p className={styles.extractingSubtitle}>
          Your 13 component draft passed the non-placeholder presence check and is pending human SDS and security review. It is not published or approved yet.
        </p>
        {submissionWarnings.length > 0 && (
          <div className="card" role="status" style={{ maxWidth: 680, margin: "var(--space-5) auto 0", textAlign: "left" }}>
            <strong>Recommendations for human review</strong>
            <ul>{submissionWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          </div>
        )}
        <div style={{ display: "flex", gap: "var(--space-4)", justifyContent: "center", marginTop: "var(--space-8)", flexWrap: "wrap" }}>
          <Link href="/skills" className="btn btn--primary">Browse Skills</Link>
          <button className="btn btn--secondary" onClick={() => { setPhase("landing"); setMessages([]); setSessionId(null); setDraft(null); setSubmissionWarnings([]); }}>
            Record Another
          </button>
        </div>
      </div>
    );
  }

  // ── Chat recording interface ───────────────────────────────────────────────
  return (
    <div className={styles.recordingLayout}>
      <div className={styles.chatMain}>
        <div style={{ background: "var(--surface-1)", borderBottom: "1px solid var(--surface-2)", padding: "var(--space-4) var(--space-6)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <span style={{ fontWeight: 700, fontFamily: "var(--font-display)", display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}><Microphone size={18} weight="duotone" aria-hidden="true" /> Recording session</span>
            <span style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", marginLeft: "var(--space-3)" }}>
              Guided chat · five prompts · answers build your SDS
            </span>
          </div>
          <button className="btn btn--ghost btn--sm" onClick={() => { discardCapture(); setPhase("landing"); }} id="studio-exit-btn"><X size={14} aria-hidden="true" /> Exit</button>
        </div>

        <div className={styles.chatMessages}>
          {messages.length === 0 ? (
            <div style={{ padding: "var(--space-12) var(--space-6)", textAlign: "center", color: "var(--text-secondary)" }}>
              <Robot size={40} weight="duotone" style={{ margin: "0 auto var(--space-4)", color: "var(--accent)" }} aria-hidden="true" />
              <h3 style={{ fontSize: "var(--text-lg)", marginBottom: "var(--space-2)", color: "var(--text-primary)" }}>Welcome to Skill Studio</h3>
              <p style={{ maxWidth: 540, margin: "0 auto", fontSize: "var(--text-sm)", lineHeight: 1.6 }}>
                Describe your area of expertise and the specific task you want an AI agent to execute. Guided answers generate a draft across all 13 SDS components; the submission check validates presence and placeholder text, while human SDS and security review decide publication.
              </p>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div key={i} className={`${styles.message} ${msg.role === "user" ? styles["message--user"] : styles["message--assistant"]}`}>
                <div className={styles.avatar}>
                  {msg.role === "user" ? <UserCircle size={22} weight="duotone" aria-label="You" /> : <Robot size={22} weight="duotone" aria-label="Skill Studio" />}
                </div>
                <div className={styles.messageContent}>
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                </div>
              </div>
            ))
          )}

          {isLoading && (
            <div className={styles.typingIndicator}>
              <div className="skeleton" style={{ width: 120, height: 36, borderRadius: "var(--radius-lg)" }} />
              Analysing context...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className={styles.chatInputArea}>
          {captureMode === "video" && isCapturing && (
            <div className={styles.videoPreview}>
              <video ref={videoPreviewRef} autoPlay muted playsInline aria-label="Live camera preview" />
              <span>Recording video locally</span>
            </div>
          )}
          <div className={styles.inputWrapper}>
            <div className={styles.sourceActions} aria-label="Add a source">
              <button className={styles.sourceBtn} onClick={() => void startCapture("audio")} disabled={isLoading || isCapturing || isTranscribing} aria-label="Record audio" title="Record audio">
                <Microphone size={18} weight="bold" aria-hidden="true" />
              </button>
              <button className={styles.sourceBtn} onClick={() => void startCapture("video")} disabled={isLoading || isCapturing || isTranscribing} aria-label="Record video" title="Record video">
                <VideoCamera size={18} weight="bold" aria-hidden="true" />
              </button>
              <button className={styles.sourceBtn} onClick={() => fileInputRef.current?.click()} disabled={isLoading || isCapturing || isTranscribing} aria-label="Upload a source file" title="Upload audio, video, or text">
                <FileArrowUp size={18} weight="bold" aria-hidden="true" />
              </button>
              <input
                ref={fileInputRef}
                className={styles.fileInput}
                type="file"
                accept="audio/*,video/*,.txt,.md,text/plain,text/markdown"
                onChange={(event) => {
                  const selectedFile = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  void handleSourceFile(selectedFile);
                }}
                aria-label="Upload audio, video, or a plain-text note"
              />
            </div>
            <div className={styles.inputField}>
              <textarea
                ref={inputRef}
                id="studio-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }}
                placeholder="Answer the current question…"
                className={styles.chatInput}
                rows={1}
                aria-label="Chat input"
                aria-describedby="studio-input-hint"
                disabled={isLoading || isCapturing || isTranscribing}
              />
              <span id="studio-input-hint" className={styles.inputHint}>Enter to send · Shift+Enter for a new line</span>
            </div>
            <button className={styles.sendBtn} onClick={sendMessage} disabled={isLoading || isCapturing || isTranscribing || !input.trim()} id="studio-send-btn" aria-label="Send message">
              <PaperPlaneTilt size={18} weight="fill" aria-hidden="true" />
            </button>
          </div>
          {isCapturing && (
            <div className={styles.captureActions}>
              <span className={styles.recordingIndicator}><span aria-hidden="true" /> {captureMode === "video" ? "Video" : "Audio"} recording</span>
              <button className="btn btn--secondary btn--sm" onClick={discardCapture}>Discard</button>
              <button className="btn btn--primary btn--sm" onClick={stopCapture}><StopCircle size={16} weight="fill" aria-hidden="true" /> Stop &amp; transcribe</button>
            </div>
          )}
          {mediaStatus && (
            <p className={styles.mediaStatus} role="status">
              {isTranscribing && <SpinnerGap className={styles.statusSpinner} size={15} aria-hidden="true" />}
              {mediaStatus}
            </p>
          )}
          <p className={styles.sourceHint}>
            Audio and video are sent to OpenAI for transcription. SkillOS does not save the original media to its database or filesystem. If you send the transcript, it is then sent to the AI provider configured for Studio. Avoid sensitive recordings unless your policy allows this processing; review the transcript before sending it.
          </p>
        </div>
      </div>

      <aside className={styles.recordingSidebar}>
        <h3 className={styles.sidebarTitle}>Extraction Progress</h3>
        <div className={styles.checklist}>
          {RECORDING_CHECKLIST.map((check) => {
            const isComplete = userTurnCount >= check.turnsRequired;
            return (
              <div key={check.label} className={`${styles.checklistItem} ${isComplete ? styles["checklistItem--done"] : ""}`}>
                <div className={styles.checklistIcon}>
                  {isComplete ? <CheckCircle size={16} weight="fill" aria-label="Complete" /> : <Circle size={16} aria-label="Not complete" />}
                </div>
                <div className={styles.checklistText}>{check.label}</div>
              </div>
            );
          })}
        </div>

        <div className={styles.extractBtnWrapper}>
          <button
            className="btn btn--primary"
            style={{ width: "100%", justifyContent: "center" }}
            onClick={() => void startExtraction(sessionId)}
            disabled={userTurnCount < 2 || isLoading}
          >
            Generate SDS Draft
          </button>
          <p style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", textAlign: "center", marginTop: "var(--space-3)" }}>
            Requires at least two responses. Extraction requires a configured AI provider.
          </p>
        </div>
      </aside>
    </div>
  );
}
