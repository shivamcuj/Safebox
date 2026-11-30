import { useEffect, useState } from "react";
import { useVault } from "@/lib/vault";
import { isAndroidNative } from "@/lib/native";
import { HowToUseDialog } from "./HowToUseDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Lock, ShieldCheck, KeyRound, Upload, CircleHelp, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { passwordStrength } from "@/lib/crypto";

type ScreenMode = "main" | "import" | "new";

export function UnlockScreen() {
  const { initialized, createVault, startNewVault, unlock, importVault } = useVault();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ScreenMode>("main");
  const [importJson, setImportJson] = useState("");
  const [showHelp, setShowHelp] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isNative, setIsNative] = useState(false);

  useEffect(() => {
    setIsNative(isAndroidNative());
  }, []);

  const strength = passwordStrength(pw);

  const switchMode = (next: ScreenMode) => {
    setPw("");
    setPw2("");
    setImportJson("");
    setMode(next);
  };

  const createWithValidation = async (replaceExisting: boolean) => {
    if (pw.length < 8) {
      toast.error("Master password must be at least 8 characters");
      return;
    }
    if (pw !== pw2) {
      toast.error("Passwords do not match");
      return;
    }
    if (replaceExisting) {
      await startNewVault(pw);
      toast.success("New vault created");
    } else {
      await createVault(pw);
      toast.success("Vault created");
    }
  };

  const handle = async () => {
    if (initialized && !pw) return;
    setBusy(true);
    try {
      if (initialized) {
        const ok = await unlock(pw);
        if (!ok) toast.error("Incorrect master password");
      } else {
        await createWithValidation(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStartNew = async () => {
    setBusy(true);
    try {
      await createWithValidation(true);
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (!pw || !importJson) {
      toast.error("Please select a backup file and enter your master password");
      return;
    }
    setBusy(true);
    try {
      const result = await importVault(importJson, pw);
      if (result === "ok") toast.success("Vault imported");
      else if (result === "wrong_password") toast.error("Wrong master password");
      else toast.error("Invalid backup file");
    } finally {
      setBusy(false);
    }
  };

  const onFile = (f: File) => {
    const r = new FileReader();
    r.onload = () => setImportJson(String(r.result ?? ""));
    r.onerror = () => toast.error("Could not read file");
    r.readAsText(f);
  };

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-hidden bg-background"
      style={{
        paddingTop: "var(--safe-top)",
        paddingBottom: "var(--safe-bottom)",
        paddingLeft: "var(--safe-left)",
        paddingRight: "var(--safe-right)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: "var(--gradient-vault)" }}
      />
      <button
        onClick={() => setShowHelp(true)}
        style={{ top: "calc(1rem + var(--safe-top))", right: "calc(1rem + var(--safe-right))" }}
        className="absolute flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground z-10"
        title="How to use Safebox"
      >
        <CircleHelp className="h-5 w-5" />
      </button>
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
        <div className="mb-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 ring-1 ring-primary/30">
            <ShieldCheck className="h-5 w-5 text-primary" />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight">Safebox</div>
            <div className="text-xs text-muted-foreground">Local-only password vault</div>
          </div>
        </div>

        {mode === "main" && (
          <div className="rounded-2xl border border-border bg-card/60 p-6 backdrop-blur-sm">
            <div className="mb-1 flex items-center gap-2 text-sm text-muted-foreground">
              {initialized ? <Lock className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
              {initialized ? "Unlock vault" : "Create master password"}
            </div>
            <h1 className="mb-6 text-2xl font-semibold tracking-tight">
              {initialized ? "Welcome back." : "Set up your vault."}
            </h1>

            <div className="space-y-4">
              <div>
                <Label htmlFor="pw">Master password</Label>
                <Input
                  id="pw"
                  type="password"
                  autoFocus
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handle()}
                  className="mt-1.5"
                />
                {!initialized && pw && (
                  <PasswordStrengthMeter score={strength.score} label={strength.label} />
                )}
              </div>
              {!initialized && (
                <div>
                  <Label htmlFor="pw2">Confirm password</Label>
                  <Input
                    id="pw2"
                    type="password"
                    value={pw2}
                    onChange={(e) => setPw2(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handle()}
                    className="mt-1.5"
                  />
                </div>
              )}
              <Button onClick={handle} disabled={busy} className="w-full" size="lg">
                {initialized ? "Unlock" : "Create vault"}
              </Button>

              {!initialized && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Your master password is never stored. It derives an AES-256 key (PBKDF2,
                  250k iterations) used to encrypt your vault locally. If you forget it,
                  your data cannot be recovered.
                </p>
              )}

              <div className="space-y-2 pt-1">
                <button
                  onClick={() => switchMode("import")}
                  className="flex w-full items-center justify-center gap-2 text-xs text-muted-foreground transition hover:text-foreground"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import existing vault file
                </button>
                {initialized && (
                  <button
                    onClick={() => setConfirmResetOpen(true)}
                    className="flex w-full items-center justify-center gap-2 text-xs text-muted-foreground transition hover:text-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Start a new vault
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {mode === "import" && (
          <div className="rounded-2xl border border-border bg-card/60 p-6 backdrop-blur-sm">
            <h1 className="mb-1 text-2xl font-semibold tracking-tight">Import vault</h1>
            <p className="mb-6 text-sm text-muted-foreground">
              Restore from an encrypted backup file. Your master password is required.
            </p>
            <div className="space-y-4">
              <div>
                <Label>Backup file</Label>
                <Input
                  type="file"
                  accept={isNative ? undefined : ".json,application/json"}
                  className="mt-1.5"
                  onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
                />
              </div>
              <div>
                <Label>Master password</Label>
                <Input
                  type="password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => switchMode("main")}
                  className="flex-1"
                >
                  Back
                </Button>
                <Button onClick={handleImport} disabled={busy} className="flex-1">
                  Import
                </Button>
              </div>
            </div>
          </div>
        )}

        {mode === "new" && (
          <div className="rounded-2xl border border-border bg-card/60 p-6 backdrop-blur-sm">
            <div className="mb-1 flex items-center gap-2 text-sm text-muted-foreground">
              <KeyRound className="h-4 w-4" />
              Create master password
            </div>
            <h1 className="mb-1 text-2xl font-semibold tracking-tight">Start a new vault</h1>
            <p className="mb-6 text-sm text-muted-foreground">
              This will replace your current local vault. Exported backups are not affected.
            </p>
            <div className="space-y-4">
              <div>
                <Label htmlFor="new-pw">New master password</Label>
                <Input
                  id="new-pw"
                  type="password"
                  autoFocus
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleStartNew()}
                  className="mt-1.5"
                />
                {pw && <PasswordStrengthMeter score={strength.score} label={strength.label} />}
              </div>
              <div>
                <Label htmlFor="new-pw2">Confirm password</Label>
                <Input
                  id="new-pw2"
                  type="password"
                  value={pw2}
                  onChange={(e) => setPw2(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleStartNew()}
                  className="mt-1.5"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => switchMode("main")}
                  disabled={busy}
                  className="flex-1"
                >
                  Back
                </Button>
                <Button onClick={handleStartNew} disabled={busy} className="flex-1">
                  Create vault
                </Button>
              </div>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-[11px] uppercase tracking-widest text-muted-foreground">
          AES-256-GCM · PBKDF2 · Local-only
        </p>
      </div>

      <AlertDialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <AlertDialogContent className="w-[calc(100%-2rem)] rounded-2xl sm:w-full sm:rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Start a new vault?</AlertDialogTitle>
            <AlertDialogDescription>
              Creating a new vault will permanently erase the existing encrypted vault stored on
              this device. If you do not have an exported backup or your old master password, your
              existing entries cannot be recovered.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => switchMode("new")}
            >
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <HowToUseDialog open={showHelp} onOpenChange={setShowHelp} />
    </div>
  );
}

function PasswordStrengthMeter({ score, label }: { score: 0 | 1 | 2 | 3 | 4; label: string }) {
  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="flex h-1.5 flex-1 gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`flex-1 rounded-full ${i < score ? "bg-primary" : "bg-muted"}`}
          />
        ))}
      </div>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}
