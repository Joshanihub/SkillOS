"use client";

import { useState } from "react";
import {
  DEFAULT_LOCAL_MODEL_ID,
  generateLocalCompletion,
  initWebLLMEngine,
  unloadWebLLMEngine,
} from "@/lib/web-llm-engine";
import styles from "./LocalModelPanel.module.css";

const MAX_PROMPT_CHARACTERS = 12_000;

export function LocalModelPanel(): React.JSX.Element {
  const [prompt, setPrompt] = useState("");
  const [completion, setCompletion] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("Model is not loaded.");
  const [progress, setProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  function updateProgress(nextProgress: number, message: string): void {
    setProgress(Math.round(nextProgress * 100));
    setStatusMessage(message || "Loading local model…");
  }

  async function loadModel(): Promise<void> {
    setErrorMessage(null);
    setIsLoading(true);
    setProgress(0);
    setStatusMessage("Preparing browser WebGPU model…");

    try {
      const model = await initWebLLMEngine({ modelId: DEFAULT_LOCAL_MODEL_ID }, updateProgress);
      setIsLoaded(true);
      setProgress(100);
      setStatusMessage(`Ready in this browser: ${model.modelId}${model.estimatedVramMb ? `; estimated VRAM ${model.estimatedVramMb} MB` : ""}.`);
    } catch (error) {
      setIsLoaded(false);
      setStatusMessage("Model is not loaded.");
      setErrorMessage(error instanceof Error ? error.message : "The browser model could not be loaded.");
    } finally {
      setIsLoading(false);
    }
  }

  async function runPrompt(): Promise<void> {
    if (!prompt.trim()) {
      setErrorMessage("Enter a prompt before running the local model.");
      return;
    }

    setErrorMessage(null);
    setCompletion(null);
    setIsGenerating(true);
    setStatusMessage("Generating in the browser model…");

    try {
      const result = await generateLocalCompletion(prompt, { modelId: DEFAULT_LOCAL_MODEL_ID }, updateProgress);
      setIsLoaded(true);
      setCompletion(result.content);
      setStatusMessage(`Completed locally in ${result.latencyMs} ms${result.tokensUsed === null ? "" : `; ${result.tokensUsed} model-reported tokens`}.`);
    } catch (error) {
      if (error instanceof Error && error.name === "WebLLMUnavailableError") setIsLoaded(false);
      setErrorMessage(error instanceof Error ? error.message : "Local generation failed.");
      setStatusMessage("Local generation did not complete.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function unloadModel(): Promise<void> {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      await unloadWebLLMEngine();
      setIsLoaded(false);
      setProgress(0);
      setStatusMessage("Model unloaded from this page session.");
    } catch {
      setErrorMessage("The browser did not confirm that the model was unloaded. Close this page to release its resources.");
    } finally {
      setIsLoading(false);
    }
  }

  const controlsDisabled = isLoading || isGenerating;

  return (
    <section className={styles.panel} aria-labelledby="local-model-title">
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Browser execution</p>
          <h2 id="local-model-title">Run a model on this device</h2>
          <p className={styles.description}>
            Load a real WebGPU model and submit a prompt directly to it in this browser. This panel does not send prompts to a SkillOS API.
          </p>
        </div>
        <span className={`${styles.badge} ${isLoaded ? styles.badgeReady : ""}`}>
          {isLoaded ? "Loaded" : "Not loaded"}
        </span>
      </div>

      <p className={styles.notice}>
        First use downloads model files from the model host configured by WebLLM and the browser may cache them. Browser isolation is not independently attested by SkillOS; do not use this as a regulated or enterprise isolation guarantee.
      </p>

      <div className={styles.actions}>
        <button type="button" className="btn btn--secondary" onClick={() => void loadModel()} disabled={controlsDisabled}>
          {isLoading ? "Loading model…" : isLoaded ? "Reload model" : "Load local model"}
        </button>
        {isLoaded && (
          <button type="button" className="btn btn--ghost" onClick={() => void unloadModel()} disabled={controlsDisabled}>
            Unload model
          </button>
        )}
      </div>

      {(isLoading || progress > 0) && (
        <div className={styles.progressBlock}>
          <div className={styles.progressLabel}>
            <span>{statusMessage}</span>
            <span>{progress}%</span>
          </div>
          <progress className={styles.progress} value={progress} max={100} aria-label="Local model download and initialization progress" />
        </div>
      )}

      <label className={styles.promptLabel} htmlFor="local-model-prompt">Prompt</label>
      <textarea
        id="local-model-prompt"
        className={styles.prompt}
        value={prompt}
        onChange={(event) => setPrompt(event.target.value.slice(0, MAX_PROMPT_CHARACTERS))}
        maxLength={MAX_PROMPT_CHARACTERS}
        rows={5}
        placeholder="Ask the local model to draft, summarize, or explain something…"
        disabled={controlsDisabled}
      />
      <div className={styles.actions}>
        <span className={styles.counter}>{prompt.length.toLocaleString()} / {MAX_PROMPT_CHARACTERS.toLocaleString()} characters</span>
        <button type="button" className="btn btn--primary" onClick={() => void runPrompt()} disabled={controlsDisabled || !prompt.trim()}>
          {isGenerating ? "Generating…" : "Run locally"}
        </button>
      </div>

      <p className={styles.status} role="status" aria-live="polite">{statusMessage}</p>
      {errorMessage && <p className={styles.error} role="alert">{errorMessage}</p>}
      {completion !== null && (
        <div className={styles.output}>
          <h3>Model response</h3>
          <pre>{completion}</pre>
        </div>
      )}
    </section>
  );
}
