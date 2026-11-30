interface SafeboxNativePlugin {
  exportBackup(options: {
    filename: string;
    content: string;
  }): Promise<{ saved: boolean; filename?: string }>;
  copyToClipboard(options: { text: string; clearAfterMs?: number }): Promise<void>;
}

interface SafeboxAndroidBridge {
  exportBackupDirect(filename: string, content: string, callbackId: string): void;
  copyToClipboardDirect(text: string, clearAfterMs: number): void;
}

interface CapacitorBridgeWindow extends Window {
  androidBridge?: unknown;
  SafeboxAndroid?: SafeboxAndroidBridge;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    nativePromise?: <T = unknown>(
      pluginName: string,
      methodName: string,
      options?: Record<string, unknown>,
    ) => Promise<T>;
    Plugins?: {
      SafeboxNative?: SafeboxNativePlugin;
    };
  };
  __safeboxResolveExport?: (
    callbackId: string,
    saved: boolean,
    filename: string | null,
    error: string | null,
  ) => void;
}

export interface SaveBackupResult {
  saved: boolean;
  filename?: string;
}

const exportCallbacks = new Map<
  string,
  { resolve: (res: SaveBackupResult) => void; reject: (err: Error) => void }
>();
let nextCallbackId = 1;

function ensureCallbackDispatcher(win: CapacitorBridgeWindow) {
  if (!win.__safeboxResolveExport) {
    win.__safeboxResolveExport = (callbackId, saved, filename, error) => {
      const pending = exportCallbacks.get(callbackId);
      if (!pending) return;
      exportCallbacks.delete(callbackId);
      if (error) {
        pending.reject(new Error(error));
      } else {
        pending.resolve({ saved, filename: filename ?? undefined });
      }
    };
  }
}

export function isAndroidNative(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as CapacitorBridgeWindow;
  return Boolean(
    win.SafeboxAndroid || win.androidBridge || win.Capacitor?.isNativePlatform?.(),
  );
}

function exportViaDirectBridge(
  bridge: SafeboxAndroidBridge,
  filename: string,
  content: string,
): Promise<SaveBackupResult> {
  const win = window as CapacitorBridgeWindow;
  ensureCallbackDispatcher(win);
  const callbackId = `cb_${nextCallbackId++}`;
  return new Promise<SaveBackupResult>((resolve, reject) => {
    exportCallbacks.set(callbackId, { resolve, reject });
    try {
      bridge.exportBackupDirect(filename, content, callbackId);
    } catch (err) {
      exportCallbacks.delete(callbackId);
      reject(err instanceof Error ? err : new Error("Failed to invoke Android export"));
    }
  });
}

export async function saveBackupFile(
  filename: string,
  content: string,
): Promise<SaveBackupResult> {
  const win = window as CapacitorBridgeWindow;

  if (win.SafeboxAndroid?.exportBackupDirect) {
    return exportViaDirectBridge(win.SafeboxAndroid, filename, content);
  }

  if (win.Capacitor?.nativePromise) {
    const res = await win.Capacitor.nativePromise<{ saved?: boolean; filename?: string }>(
      "SafeboxNative",
      "exportBackup",
      { filename, content },
    );
    return { saved: Boolean(res?.saved), filename: res?.filename };
  }

  if (win.Capacitor?.Plugins?.SafeboxNative?.exportBackup) {
    const res = await win.Capacitor.Plugins.SafeboxNative.exportBackup({ filename, content });
    return { saved: Boolean(res?.saved), filename: res?.filename };
  }

  // Never fall back to <a download> inside Android WebView; it cannot save blob URLs.
  if (isAndroidNative()) {
    throw new Error("Android backup export bridge is not available");
  }

  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true, filename };
}

let clipTimer: ReturnType<typeof setTimeout> | null = null;

function execCommandCopy(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    ta.remove();
  }
  return ok;
}

export async function copySensitiveText(text: string, seconds = 20): Promise<void> {
  const win = window as CapacitorBridgeWindow;
  const clearAfterMs = seconds * 1000;

  if (win.SafeboxAndroid?.copyToClipboardDirect) {
    win.SafeboxAndroid.copyToClipboardDirect(text, clearAfterMs);
    return;
  }

  if (win.Capacitor?.nativePromise) {
    await win.Capacitor.nativePromise("SafeboxNative", "copyToClipboard", {
      text,
      clearAfterMs,
    });
    return;
  }

  if (win.Capacitor?.Plugins?.SafeboxNative?.copyToClipboard) {
    await win.Capacitor.Plugins.SafeboxNative.copyToClipboard({ text, clearAfterMs });
    return;
  }

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (!execCommandCopy(text)) {
        throw new Error("Clipboard write failed");
      }
    }
  } else if (!execCommandCopy(text)) {
    throw new Error("Clipboard unavailable");
  }

  if (clipTimer) clearTimeout(clipTimer);
  clipTimer = setTimeout(() => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText("").catch(() => undefined);
    }
  }, clearAfterMs);
}
