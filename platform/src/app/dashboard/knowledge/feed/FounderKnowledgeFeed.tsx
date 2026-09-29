"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, LinkSimple, Warning } from "@phosphor-icons/react";

type FeedItem = {
  id: string;
  sourceUrl: string | null;
  mediaContentType: string | null;
  mediaBytes: number | null;
  sourceType: string;
  rawContent: string;
  extractedContent: string | null;
  topics: string;
  linkedSkills: string;
  visibility: string;
  ingestionStatus: string;
  ingestionError: string | null;
  sharedAt: string;
};

export function FounderKnowledgeFeed({ initialItems }: { initialItems: FeedItem[] }): React.JSX.Element {
  const [items, setItems] = useState(initialItems);
  const [sourceType, setSourceType] = useState<"url" | "video" | "text" | "photo" | "voice_note">("url");
  const [sourceUrl, setSourceUrl] = useState("");
  const [text, setText] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [topics, setTopics] = useState("");
  const [linkedSkills, setLinkedSkills] = useState("");
  const [visibility, setVisibility] = useState("personal");
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const share = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    const normalizedTopics = topics.split(",").map((topic) => topic.trim()).filter(Boolean);
    const normalizedLinkedSkills = linkedSkills.split(",").map((skill) => skill.trim()).filter(Boolean);
    let queuedItem: FeedItem;
    if (sourceType === "photo" || sourceType === "voice_note") {
      if (!mediaFile) {
        setMessage("Choose a file before uploading media.");
        setSubmitting(false);
        return;
      }
      const prepareResponse = await fetch("/api/founder-knowledge/media-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType,
          filename: mediaFile.name,
          contentType: mediaFile.type,
          byteLength: mediaFile.size,
          topics: normalizedTopics,
          linkedSkills: normalizedLinkedSkills,
          visibility,
        }),
      });
      const preparePayload = await prepareResponse.json().catch(() => ({}));
      if (!prepareResponse.ok || typeof preparePayload.uploadUrl !== "string") {
        setMessage(preparePayload.error ?? "The private media upload could not be prepared.");
        setSubmitting(false);
        return;
      }
      const uploadResponse = await fetch(preparePayload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": mediaFile.type },
        body: mediaFile,
      });
      if (!uploadResponse.ok) {
        setMessage("The file could not be uploaded to private storage. Check the R2 CORS configuration and try again.");
        setSubmitting(false);
        return;
      }
      const completionResponse = await fetch(`/api/founder-knowledge/${preparePayload.item.id}/complete`, { method: "POST" });
      const completionPayload = await completionResponse.json().catch(() => ({}));
      if (!completionResponse.ok) {
        setMessage(completionPayload.error ?? "The private upload could not be verified.");
        setSubmitting(false);
        return;
      }
      queuedItem = completionPayload.item as FeedItem;
    } else {
      const response = await fetch("/api/founder-knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType,
          sourceUrl: sourceType === "text" ? undefined : sourceUrl,
          rawContent: sourceType === "text" ? text : undefined,
          topics: normalizedTopics,
          linkedSkills: normalizedLinkedSkills,
          visibility,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(payload.error ?? "The share could not be queued.");
        setSubmitting(false);
        return;
      }
      queuedItem = payload.item as FeedItem;
    }
    setItems((currentItems) => [queuedItem, ...currentItems]);
    setSourceUrl("");
    setText("");
    setMediaFile(null);
    setTopics("");
    setLinkedSkills("");
    setMessage("Knowledge share queued. It remains owner-bound until a separate review approves any broader use.");
    setSubmitting(false);
  };

  return (
    <div className="page-body">
      <div className="container section" style={{ maxWidth: 960 }}>
        <Link href="/dashboard/knowledge" className="footer-link" style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
          <ArrowLeft size={16} aria-hidden="true" /> Knowledge administration
        </Link>
        <header style={{ marginBlock: "var(--space-7)" }}>
          <span className="overline">Founder-curated intelligence</span>
          <h1 style={{ marginTop: "var(--space-3)" }}>Personal Knowledge Feed</h1>
          <p style={{ maxWidth: 720, color: "var(--text-secondary)" }}>
            Share public URLs, videos, notes, photos, or voice notes you want SkillOS Labs Inc to retain. Every item is owned by your account and defaults to personal visibility.
          </p>
        </header>

        <aside className="card" role="note" style={{ marginBottom: "var(--space-6)", borderColor: "var(--warning-border, var(--border-subtle))" }}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <Warning size={20} aria-hidden="true" style={{ color: "var(--warning)" }} />
            <p style={{ margin: 0 }}>
              Photos and voice notes upload directly to private storage and are processed asynchronously. They remain owner-bound even if you mark them for future review; no media is made public from this screen.
            </p>
          </div>
        </aside>

        <form className="card" onSubmit={share} style={{ display: "grid", gap: "var(--space-4)", marginBottom: "var(--space-7)" }}>
          <h2 style={{ margin: 0 }}>Share knowledge</h2>
          <label>
            Source type
            <select value={sourceType} onChange={(event) => { setSourceType(event.target.value as "url" | "video" | "text" | "photo" | "voice_note"); setMediaFile(null); }} style={{ display: "block", width: "100%", marginTop: 6 }}>
              <option value="url">Public URL</option>
              <option value="video">Public video URL</option>
              <option value="text">Text note</option>
              <option value="photo">Photo</option>
              <option value="voice_note">Voice note</option>
            </select>
          </label>
          {sourceType === "text" ? (
            <label>
              Note
              <textarea required value={text} onChange={(event) => setText(event.target.value)} maxLength={50_000} rows={6} style={{ display: "block", width: "100%", marginTop: 6 }} />
            </label>
          ) : sourceType === "photo" || sourceType === "voice_note" ? (
            <label>
              {sourceType === "photo" ? "Photo (JPEG, PNG, WebP, or GIF; max 10 MB)" : "Voice note (MP3, MP4, M4A, OGG, WAV, or WebM; max 25 MB)"}
              <input
                required
                type="file"
                accept={sourceType === "photo" ? "image/jpeg,image/png,image/webp,image/gif" : "audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm,video/mp4,video/webm"}
                onChange={(event) => setMediaFile(event.target.files?.[0] ?? null)}
                style={{ display: "block", width: "100%", marginTop: 6 }}
              />
            </label>
          ) : (
            <label>
              Public source URL
              <input required type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} style={{ display: "block", width: "100%", marginTop: 6 }} />
            </label>
          )}
          <label>
            Topics (comma-separated)
            <input value={topics} onChange={(event) => setTopics(event.target.value)} maxLength={1_600} style={{ display: "block", width: "100%", marginTop: 6 }} />
          </label>
          <label>
            Linked skill IDs (comma-separated)
            <input value={linkedSkills} onChange={(event) => setLinkedSkills(event.target.value)} maxLength={2_560} style={{ display: "block", width: "100%", marginTop: 6 }} />
          </label>
          <label>
            Visibility
            <select value={visibility} onChange={(event) => setVisibility(event.target.value)} style={{ display: "block", width: "100%", marginTop: 6 }}>
              <option value="personal">Personal only</option>
              <option value="skill-enrichment">Skill enrichment (review required)</option>
              <option value="public">Public candidate (review required)</option>
            </select>
          </label>
          <button className="btn btn--primary" type="submit" disabled={submitting}>{submitting ? "Queuing…" : "Queue knowledge share"}</button>
          {message && <p role="status" style={{ margin: 0, color: "var(--text-secondary)" }}>{message}</p>}
        </form>

        <section aria-labelledby="feed-items-heading">
          <h2 id="feed-items-heading">Your shares</h2>
          {items.length === 0 ? (
            <p className="card">No knowledge shares yet. The first one will stay personal by default.</p>
          ) : (
            <div style={{ display: "grid", gap: "var(--space-4)" }}>
              {items.map((item) => (
                <article key={item.id} className="card">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                    <strong>{item.sourceType === "text" ? "Text note" : item.sourceType === "photo" ? "Private photo" : item.sourceType === "voice_note" ? "Private voice note" : item.sourceUrl ?? "Shared source"}</strong>
                    <span>{item.visibility} · {item.ingestionStatus}</span>
                  </div>
                  <p style={{ whiteSpace: "pre-wrap" }}>{(item.extractedContent ?? item.rawContent) || "Waiting for extraction."}</p>
                  <small style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--text-secondary)" }}><Clock size={14} aria-hidden="true" /> {new Date(item.sharedAt).toLocaleString()}</small>
                  {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer" style={{ display: "inline-flex", gap: 6, alignItems: "center", marginTop: 8 }}><LinkSimple size={14} aria-hidden="true" /> Open source</a>}
                  {item.ingestionError && <p role="alert" style={{ color: "var(--error)" }}>{item.ingestionError}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
