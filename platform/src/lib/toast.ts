/**
 * SkillOS Labs Inc Platform — Global Toast Notification System (BUILD-DD)
 *
 * Lightweight, accessible, zero-dependency notification bus.
 * Can be called from any component, utility function, or async handler.
 */

export type ToastType = "success" | "error" | "info" | "warning" | "loading";

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
  createdAt: number;
}

type ToastListener = (toasts: ToastItem[]) => void;

class ToastManager {
  private toasts: ToastItem[] = [];
  private listeners: Set<ToastListener> = new Set();
  private timers: Map<string, NodeJS.Timeout> = new Map();

  private notify() {
    const copy = [...this.toasts];
    this.listeners.forEach((listener) => listener(copy));
  }

  subscribe(listener: ToastListener): () => void {
    this.listeners.add(listener);
    listener([...this.toasts]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  add(type: ToastType, message: string, duration?: number): string {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const toastItem: ToastItem = {
      id,
      type,
      message,
      duration,
      createdAt: Date.now(),
    };

    // Keep max 5 active toasts
    if (this.toasts.length >= 5) {
      const oldest = this.toasts.shift();
      if (oldest) {
        this.clearTimer(oldest.id);
      }
    }

    this.toasts.push(toastItem);
    this.notify();

    // Auto dismiss if duration provided
    if (duration && duration > 0) {
      const timer = setTimeout(() => {
        this.dismiss(id);
      }, duration);
      this.timers.set(id, timer);
    }

    return id;
  }

  dismiss(id: string) {
    this.clearTimer(id);
    const prevCount = this.toasts.length;
    this.toasts = this.toasts.filter((t) => t.id !== id);
    if (this.toasts.length !== prevCount) {
      this.notify();
    }
  }

  private clearTimer(id: string) {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
  }

  clear() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.toasts = [];
    this.notify();
  }

  getToasts(): ToastItem[] {
    return [...this.toasts];
  }
}

const manager = new ToastManager();

export const toast = {
  success: (message: string, duration = 3500): string => {
    return manager.add("success", message, duration);
  },

  error: (message: string, duration = 5000): string => {
    return manager.add("error", message, duration);
  },

  info: (message: string, duration = 3500): string => {
    return manager.add("info", message, duration);
  },

  warning: (message: string, duration = 4000): string => {
    return manager.add("warning", message, duration);
  },

  loading: (message: string): string => {
    // Loading toasts do not auto-dismiss by default; caller dismisses or updates
    return manager.add("loading", message, 0);
  },

  dismiss: (id: string): void => {
    manager.dismiss(id);
  },

  clearAll: (): void => {
    manager.clear();
  },

  subscribe: (listener: ToastListener): (() => void) => {
    return manager.subscribe(listener);
  },

  promise: async <T>(
    promise: Promise<T>,
    messages: { loading: string; success: string; error: string }
  ): Promise<T> => {
    const id = toast.loading(messages.loading);
    try {
      const result = await promise;
      toast.dismiss(id);
      toast.success(messages.success);
      return result;
    } catch (err) {
      toast.dismiss(id);
      toast.error(messages.error);
      throw err;
    }
  },
};
