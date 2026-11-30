import { useEffect, useMemo, useState } from "react";
import { useVault, copyWithAutoClear, BACKUP_STALE_MS, type VaultEntry } from "@/lib/vault";
import { saveBackupFile } from "@/lib/native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  Search,
  Lock,
  Copy,
  Eye,
  EyeOff,
  ShieldCheck,
  Settings,
  Download,
  ScrollText,
  ArrowUpDown,
  KeyRound,
  CircleHelp,
  AlertTriangle,
  X,
} from "lucide-react";
import { EntryForm } from "./EntryForm";
import { AuditDialog } from "./AuditDialog";
import { ChangeMasterPasswordDialog } from "./ChangeMasterPasswordDialog";
import { HowToUseDialog } from "./HowToUseDialog";
import { toast } from "sonner";

type SortKey = "site" | "updated" | "created";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatLastExport(lastExportAt: number | null, now: number): string {
  if (lastExportAt === null) return "No backup yet";
  const elapsed = Math.max(0, now - lastExportAt);
  if (elapsed < MINUTE_MS) return "Backed up just now";
  if (elapsed < HOUR_MS) return `Backed up ${Math.floor(elapsed / MINUTE_MS)}m ago`;
  if (elapsed < DAY_MS) return `Backed up ${Math.floor(elapsed / HOUR_MS)}h ago`;
  const days = Math.floor(elapsed / DAY_MS);
  if (days === 1) return "Backed up yesterday";
  if (days < 14) return `Backed up ${days} days ago`;
  return `Backed up ${new Date(lastExportAt).toLocaleDateString()}`;
}

function getBackupStatus(entries: VaultEntry[], lastExportAt: number | null, now: number) {
  if (entries.length === 0) {
    return { needsBackup: false, title: "", description: "" };
  }
  if (lastExportAt === null) {
    return {
      needsBackup: true,
      title: "Vault not backed up yet",
      description:
        "Your passwords are stored only on this device. Export an encrypted backup so you never lose access.",
    };
  }
  const hasUnsavedChanges = entries.some((entry) => entry.updatedAt > lastExportAt);
  if (hasUnsavedChanges) {
    return {
      needsBackup: true,
      title: "New changes since last backup",
      description:
        "You added or updated entries after your last export. Save an updated encrypted backup.",
    };
  }
  if (now - lastExportAt >= BACKUP_STALE_MS) {
    return {
      needsBackup: true,
      title: "Time for a fresh backup",
      description: "It has been over a week since your last encrypted backup export.",
    };
  }
  return { needsBackup: false, title: "", description: "" };
}

export function Vault() {
  const {
    data,
    lock,
    exportVault,
    lastExportAt,
    backupReminderSnoozedUntil,
    recordExport,
    snoozeBackupReminder,
  } = useVault();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => window.clearInterval(id);
  }, []);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("updated");
  const [editing, setEditing] = useState<VaultEntry | null>(null);
  const [open, setOpen] = useState(false);
  const [showAudit, setShowAudit] = useState(false);
  const [showChangePw, setShowChangePw] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [reveal, setReveal] = useState<Record<string, boolean>>({});

  const allTags = useMemo(() => {
    const s = new Set<string>();
    data.entries.forEach((e) => e.tags.forEach((t) => s.add(t)));
    return Array.from(s).sort();
  }, [data.entries]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    let list = data.entries.filter((e) => {
      if (tag && !e.tags.includes(tag)) return false;
      if (!ql) return true;
      return (
        e.site.toLowerCase().includes(ql) ||
        e.username.toLowerCase().includes(ql) ||
        (e.note ?? "").toLowerCase().includes(ql)
      );
    });
    list = [...list].sort((a, b) => {
      if (sort === "site") return a.site.localeCompare(b.site);
      if (sort === "created") return b.createdAt - a.createdAt;
      return b.updatedAt - a.updatedAt;
    });
    return list;
  }, [data.entries, q, tag, sort]);

  const onCopy = async (label: string, text: string) => {
    try {
      await copyWithAutoClear(text, 20);
      toast.success(`${label} copied — clears in 20s`);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  const lastExportLabel = useMemo(
    () => formatLastExport(lastExportAt, now),
    [lastExportAt, now],
  );
  const backupStatus = useMemo(
    () => getBackupStatus(data.entries, lastExportAt, now),
    [data.entries, lastExportAt, now],
  );
  const showBackupReminder =
    backupStatus.needsBackup &&
    (backupReminderSnoozedUntil === null || now >= backupReminderSnoozedUntil);

  const onExport = async () => {
    const json = exportVault();
    if (!json) return;
    const filename = `safebox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const res = await saveBackupFile(filename, json);
      if (res.saved) {
        recordExport();
        setNow(Date.now());
        toast.success(res.filename ? `Backup saved as ${res.filename}` : "Encrypted backup saved");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export backup");
    }
  };

  const onSnoozeReminder = () => {
    snoozeBackupReminder();
    setNow(Date.now());
  };

  return (
    <div
      className="relative min-h-screen bg-background"
      style={{
        paddingTop: "var(--safe-top)",
        paddingBottom: "var(--safe-bottom)",
        paddingLeft: "var(--safe-left)",
        paddingRight: "var(--safe-right)",
      }}
    >
      <div
        className="pointer-events-none fixed inset-0"
        style={{ background: "var(--gradient-vault)" }}
      />
      <div className="relative mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {/* Header */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3 sm:mb-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 ring-1 ring-primary/30">
              <ShieldCheck className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight">Safebox</h1>
              <p className="truncate text-xs text-muted-foreground">
                {data.entries.length}{" "}
                {data.entries.length === 1 ? "entry" : "entries"} ·{" "}
                <span className={backupStatus.needsBackup ? "text-amber-400" : undefined}>
                  {lastExportLabel}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setShowHelp(true)}
              title="How to use Safebox"
            >
              <CircleHelp className="h-4 w-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="relative">
                  <Settings className="h-4 w-4" />
                  {backupStatus.needsBackup && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-400"
                    />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Vault</DropdownMenuLabel>
                <DropdownMenuItem onClick={onExport}>
                  <Download className="mr-2 h-4 w-4 shrink-0" />
                  <div className="flex flex-col leading-tight">
                    <span>Export backup</span>
                    <span
                      className={
                        backupStatus.needsBackup
                          ? "text-[11px] text-amber-400"
                          : "text-[11px] text-muted-foreground"
                      }
                    >
                      {lastExportLabel}
                    </span>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowAudit(true)}>
                  <ScrollText className="mr-2 h-4 w-4" /> Audit log
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowChangePw(true)}>
                  <KeyRound className="mr-2 h-4 w-4" /> Change master password
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={lock}>
                  <Lock className="mr-2 h-4 w-4" /> Lock vault
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">New entry</span>
            </Button>
          </div>
        </header>

        {/* Backup reminder */}
        {showBackupReminder && (
          <div
            role="status"
            className="mb-5 flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="min-w-0">
                <p className="font-medium text-foreground">{backupStatus.title}</p>
                <p className="text-xs text-muted-foreground">{backupStatus.description}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
              <Button size="sm" variant="secondary" onClick={onExport}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Export now
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                onClick={onSnoozeReminder}
                title="Remind me tomorrow"
                aria-label="Dismiss backup reminder"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Search + sort */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by site, username, or note…"
              className="pl-9"
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="sm:w-auto">
                <ArrowUpDown className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">
                  {sort === "site" ? "A-Z" : sort === "created" ? "Newest" : "Recently updated"}
                </span>
                <span className="sm:hidden">
                  {sort === "site" ? "A-Z" : sort === "created" ? "Newest" : "Updated"}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setSort("updated")}>
                Recently updated
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSort("created")}>Newest</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSort("site")}>A-Z</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Tag chips */}
        {allTags.length > 0 && (
          <div className="mb-6 flex flex-wrap gap-2">
            <TagChip active={tag === null} onClick={() => setTag(null)}>
              All
            </TagChip>
            {allTags.map((t) => (
              <TagChip key={t} active={tag === t} onClick={() => setTag(t)}>
                {t}
              </TagChip>
            ))}
          </div>
        )}

        {/* List */}
        {filtered.length === 0 ? (
          <EmptyState
            hasEntries={data.entries.length > 0}
            onNew={() => {
              setEditing(null);
              setOpen(true);
            }}
          />
        ) : (
          <ul className="space-y-2">
            {filtered.map((e) => (
              <li
                key={e.id}
                className="group rounded-xl border border-border bg-card/60 p-3 backdrop-blur-sm transition hover:border-primary/40 hover:bg-card sm:p-4"
              >
                <div className="flex items-start gap-3 sm:gap-4">
                  <SiteIcon site={e.site} />
                  <div className="min-w-0 flex-1">
                    <button
                      onClick={() => {
                        setEditing(e);
                        setOpen(true);
                      }}
                      className="block w-full text-left"
                    >
                      <div className="truncate font-semibold">{e.site}</div>
                      <div className="truncate text-sm text-muted-foreground">
                        {e.username}
                      </div>
                    </button>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <code className="max-w-full break-all rounded bg-muted px-2 py-0.5 font-mono text-xs">
                        {reveal[e.id] ? e.password : "•".repeat(Math.min(12, e.password.length))}
                      </code>
                      {e.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 opacity-100 transition sm:opacity-70 sm:group-hover:opacity-100">
                    <IconBtn
                      title={reveal[e.id] ? "Hide password" : "Show password"}
                      onClick={() =>
                        setReveal((r) => ({ ...r, [e.id]: !r[e.id] }))
                      }
                    >
                      {reveal[e.id] ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </IconBtn>
                    <IconBtn
                      title="Copy username"
                      onClick={() => onCopy("Username", e.username)}
                    >
                      <span className="text-[10px] font-bold tracking-wider">U</span>
                    </IconBtn>
                    <IconBtn
                      title="Copy password"
                      onClick={() => onCopy("Password", e.password)}
                    >
                      <Copy className="h-4 w-4" />
                    </IconBtn>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <EntryForm open={open} onOpenChange={setOpen} entry={editing} />
      <AuditDialog open={showAudit} onOpenChange={setShowAudit} />
      <ChangeMasterPasswordDialog open={showChangePw} onOpenChange={setShowChangePw} />
      <HowToUseDialog open={showHelp} onOpenChange={setShowHelp} />
    </div>
  );
}

function TagChip({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs transition ${
        active
          ? "border-primary bg-primary/15 text-primary"
          : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function SiteIcon({ site }: { site: string }) {
  const letter = site.replace(/^https?:\/\//, "").charAt(0).toUpperCase() || "?";
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary/20 to-primary/5 font-semibold text-primary ring-1 ring-primary/20">
      {letter}
    </div>
  );
}

function IconBtn({
  children,
  onClick,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

function EmptyState({ hasEntries, onNew }: { hasEntries: boolean; onNew: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/30 px-6 py-16 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 ring-1 ring-primary/30">
        <ShieldCheck className="h-6 w-6 text-primary" />
      </div>
      <h3 className="text-lg font-semibold">
        {hasEntries ? "No matching entries" : "Your vault is empty"}
      </h3>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
        {hasEntries
          ? "Try a different search term or clear the active tag."
          : "Store your first credential. Everything is encrypted with your master key before it touches disk."}
      </p>
      {!hasEntries && (
        <Button onClick={onNew} className="mt-6">
          <Plus className="mr-2 h-4 w-4" /> Add first entry
        </Button>
      )}
    </div>
  );
}