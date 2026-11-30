interface SafeboxNativePlugin {
  exportBackup(options: { filename: string; content: string }): Promise<{ saved: boolean }>;
  copyToClipboard(options: { text: string; clearAfterMs?: number }): Promise<void>;
}

let cachedPlugin: SafeboxNativePlugin | null = null;

export function isAndroidNative(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as Window & {
    androidBridge?: unknown;
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  return Boolean(win.androidBridge || win.Capacitor?.isNativePlatform?.());
}

async function getNativePlugin(): Promise<SafeboxNativePlugin | null> {
  if (!isAndroidNative()) return null;
  if (cachedPlugin) return cachedPlugin;
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("SafeboxNative")) {
    return null;
  }
  cachedPlugin = registerPlugin<SafeboxNativePlugin>("SafeboxNative");
  return cachedPlugin;
}

export async function saveBackupFile(filename: string, content: string): Promise<boolean> {
  const native = await getNativePlugin();
  if (native) {
    const res = await native.exportBackup({ filename, content });
    return Boolean(res?.saved);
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
  return true;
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
  const native = await getNativePlugin();
  if (native) {
    await native.copyToClipboard({ text, clearAfterMs: seconds * 1000 });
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
  }, seconds * 1000);
}
