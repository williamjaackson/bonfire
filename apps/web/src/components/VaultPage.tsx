import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VaultEntry, VaultMutation } from "@t3tools/contracts/secretVault";
import { T, useGT, Var } from "gt-react";
import {
  CheckIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  GlobeIcon,
  KeyRoundIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useEffectEvent, useId, useState } from "react";

import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { useProjects } from "../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import { AppRouteModal, AppRouteModalClose } from "./AppRouteModal";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogPanel,
  DialogFooter,
  DialogDescription,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from "./ui/select";

const privateCommand = { reportFailure: false, reportDefect: false };

export function VaultPage() {
  const gt = useGT();
  const { environments } = useEnvironments();
  const primaryId = usePrimaryEnvironmentId();
  const [selected, setSelected] = useState<EnvironmentId | null>(null);
  const machines = environments.filter((machine) => machine.entry.enabled);
  const environmentId = selected ?? primaryId ?? machines[0]?.environmentId ?? null;
  const machine = machines.find((row) => row.environmentId === environmentId);
  const permitted = useAtomValue(serverEnvironment.vaultList.permissionAtom(environmentId));
  return (
    <AppRouteModal label={gt`Vault`}>
      <header className="flex items-center gap-3 border-b px-5 py-3">
        <KeyRoundIcon className="size-4 text-muted-foreground" />
        <h1 className="font-medium">
          <T>Vault</T>
        </h1>
        <div className="ms-auto max-w-[55%]">
          <Select value={environmentId} onValueChange={setSelected}>
            <SelectTrigger size="sm" aria-label={gt`Environment`}>
              <SelectValue>{machine?.label ?? gt`Environment`}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {machines.map((row) => (
                <SelectItem key={row.environmentId} value={row.environmentId}>
                  {row.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <AppRouteModalClose />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both">
        <main className="mx-auto max-w-3xl space-y-5 px-5 py-8 sm:px-8 sm:py-12">
          {environmentId !== null &&
          machine?.connection.phase === "connected" &&
          machine.serverConfig?.secretVault &&
          permitted ? (
            <VaultContents
              key={environmentId}
              environmentId={environmentId}
              supportsServerWide={machine.serverConfig.serverWideSecrets === true}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              <T>Connect to an updated server with vault access.</T>
            </p>
          )}
        </main>
      </div>
    </AppRouteModal>
  );
}

type Editor = { type: "create" } | { type: "update" | "delete"; entry: VaultEntry };

function VaultContents({
  environmentId,
  supportsServerWide,
}: {
  environmentId: EnvironmentId;
  supportsServerWide: boolean;
}) {
  const gt = useGT();
  const projects = useProjects().filter(
    (project) => project.environmentId === environmentId && !project.isScratch,
  );
  const [entries, setEntries] = useState<readonly VaultEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [loading, setLoading] = useState(true);
  const list = useAtomCommand(serverEnvironment.vaultList, privateCommand);
  const refresh = (signal?: AbortSignal) =>
    list({ environmentId, input: {} }, signal ? { signal } : undefined).then((result) => {
      if (signal?.aborted) return;
      setFailed(result._tag !== "Success");
      setEntries(result._tag === "Success" ? result.value : null);
      setLoading(false);
    });
  const load = useEffectEvent(refresh);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetch only metadata while this environment's vault is mounted
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);
  const needle = query.trim().toLowerCase();
  const visible = entries
    ?.filter(({ name, hint }) => [name, hint].some((value) => value.toLowerCase().includes(needle)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">
          <T>Saved secrets</T>
        </h2>
        <div className="flex items-center gap-2">
          <Button
            size="icon"
            variant="ghost-muted"
            aria-label={gt`Refresh`}
            disabled={loading}
            onClick={() => {
              setLoading(true);
              void refresh();
            }}
          >
            <RefreshCwIcon />
          </Button>
          <Button disabled={loading || failed} onClick={() => setEditor({ type: "create" })}>
            <PlusIcon />
            <T>Add secret</T>
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        <T>
          Passwords and API keys are encrypted on this server. Choose where full-access agents can
          use each secret automatically.
        </T>
      </p>
      {failed ? (
        <p role="alert">
          <T>Could not load saved secrets.</T>
        </p>
      ) : loading ? (
        <p>
          <T>Loading…</T>
        </p>
      ) : entries?.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-16 text-center text-sm">
          <LockIcon className="mb-2 size-6 text-muted-foreground" />
          <p className="font-medium">
            <T>No saved secrets</T>
          </p>
          <p className="px-5 text-muted-foreground">
            <T>Add one here or save it when an agent asks.</T>
          </p>
        </div>
      ) : (
        <>
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            aria-label={gt`Search secrets`}
            placeholder={gt`Search secrets`}
          />
          {visible?.length === 0 ? (
            <p>
              <T>No results</T>
            </p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {visible?.map((entry) => (
                <VaultRow
                  key={entry.id}
                  environmentId={environmentId}
                  entry={entry}
                  access={
                    entry.serverWide
                      ? gt`Anywhere on this server`
                      : entry.projectId === null
                        ? gt`Manual only`
                        : (projects.find((project) => project.id === entry.projectId)?.title ??
                          entry.projectId)
                  }
                  onEdit={setEditor}
                />
              ))}
            </ul>
          )}
        </>
      )}
      {editor && (
        <VaultEditor
          editor={editor}
          environmentId={environmentId}
          projects={projects}
          supportsServerWide={supportsServerWide}
          onClose={() => setEditor(null)}
          onSaved={(next) => {
            setEntries(next);
            setQuery("");
            setEditor(null);
          }}
        />
      )}
    </>
  );
}

function VaultRow({
  entry,
  environmentId,
  access,
  onEdit,
}: {
  entry: VaultEntry;
  environmentId: EnvironmentId;
  access: string;
  onEdit: (editor: Editor) => void;
}) {
  const gt = useGT();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { copyToClipboard, isCopied } = useCopyToClipboard({ onError: () => setFailed(true) });
  const reveal = useAtomCommand(serverEnvironment.vaultReveal, privateCommand);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clear revealed values when the window loses focus or the reveal timer expires
  useEffect(() => {
    if (value === null) return;
    const hide = () => setValue(null);
    const timer = window.setTimeout(hide, 30000);
    window.addEventListener("blur", hide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("blur", hide);
    };
  }, [value]);
  const read = async (copy: boolean) => {
    setBusy(true);
    setFailed(false);
    const result = await reveal({ environmentId, input: { id: entry.id } });
    setBusy(false);
    if (result._tag !== "Success") setFailed(true);
    else if (copy) copyToClipboard(result.value, undefined);
    else setValue(result.value);
  };
  return (
    <li className="flex flex-wrap items-center gap-2 p-4">
      <div className="min-w-0 flex-1 basis-48 space-y-1">
        <h3 className="wrap-anywhere text-sm font-medium">{entry.name}</h3>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {entry.serverWide ? (
            <GlobeIcon className="size-3 shrink-0" />
          ) : entry.projectId === null ? (
            <LockIcon className="size-3 shrink-0" />
          ) : (
            <KeyRoundIcon className="size-3 shrink-0" />
          )}
          <span className="truncate">{access}</span>
        </div>
        {entry.hint && <p className="wrap-anywhere text-xs text-muted-foreground">{entry.hint}</p>}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost-muted"
          size="icon"
          disabled={busy}
          aria-label={value === null ? gt`Show secret` : gt`Hide secret`}
          onClick={() => (value === null ? void read(false) : setValue(null))}
        >
          {value === null ? <EyeIcon /> : <EyeOffIcon />}
        </Button>
        <Button
          variant="ghost-muted"
          size="icon"
          disabled={busy}
          aria-label={gt`Copy secret`}
          onClick={() => void read(true)}
        >
          {isCopied ? <CheckIcon /> : <CopyIcon />}
        </Button>
        <Button
          variant="ghost-muted"
          size="icon"
          aria-label={gt`Edit secret`}
          onClick={() => {
            setValue(null);
            onEdit({ type: "update", entry });
          }}
        >
          <PencilIcon />
        </Button>
        <Button
          variant="ghost-destructive"
          size="icon"
          aria-label={gt`Delete secret`}
          onClick={() => {
            setValue(null);
            onEdit({ type: "delete", entry });
          }}
        >
          <Trash2Icon />
        </Button>
      </div>
      {value !== null && (
        <code className="basis-full select-text rounded-md bg-muted p-2 text-sm whitespace-pre-wrap wrap-anywhere">
          {value}
        </code>
      )}
      {failed && (
        <p className="basis-full text-xs text-destructive" role="alert">
          <T>Could not access this secret. Refresh and try again.</T>
        </p>
      )}
    </li>
  );
}

function VaultEditor({
  editor,
  environmentId,
  projects,
  supportsServerWide,
  onClose,
  onSaved,
}: {
  editor: Editor;
  environmentId: EnvironmentId;
  projects: ReturnType<typeof useProjects>;
  supportsServerWide: boolean;
  onClose: () => void;
  onSaved: (entries: readonly VaultEntry[]) => void;
}) {
  const gt = useGT();
  const formId = useId();
  const entry = editor.type === "create" ? undefined : editor.entry;
  const [name, setName] = useState(entry?.name ?? "");
  const [hint, setHint] = useState(entry?.hint ?? "");
  const [{ projectId, serverWide }, setAccess] = useState<
    Pick<VaultEntry, "projectId" | "serverWide">
  >(entry ?? (supportsServerWide ? { projectId: null, serverWide: true } : { projectId: null }));
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const mutate = useAtomCommand(serverEnvironment.vaultMutate, privateCommand);
  const deleting = editor.type === "delete";
  const valid = deleting || (name.trim() !== "" && (entry !== undefined || value !== ""));
  const save = async () => {
    if (pending || !valid) return;
    const details = {
      name: name.trim(),
      hint: hint.trim(),
      projectId,
      ...(serverWide && { serverWide }),
    };
    const input: VaultMutation =
      editor.type === "delete"
        ? { type: "delete", id: editor.entry.id }
        : editor.type === "create"
          ? { type: "create", ...details, value }
          : { type: "update", id: editor.entry.id, ...details, ...(value ? { value } : {}) };
    setPending(true);
    const result = await mutate({ environmentId, input });
    setPending(false);
    if (result._tag === "Success") onSaved(result.value);
    else setFailed(true);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            {deleting ? gt`Delete secret` : entry ? gt`Edit secret` : gt`Add secret`}
          </DialogTitle>
          {deleting && (
            <DialogDescription>
              <T>
                Delete <Var>{name}</Var> from this vault? Copies already delivered to commands may
                remain for 24 hours.
              </T>
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogPanel>
          <form
            id={formId}
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            {!deleting && (
              <>
                <label className="grid gap-1.5 text-sm">
                  <T>Name</T>
                  <Input
                    value={name}
                    maxLength={120}
                    onChange={(event) => setName(event.currentTarget.value)}
                  />
                </label>
                <label className="grid gap-1.5 text-sm">
                  <T>Secret value</T>
                  <Input
                    type="password"
                    font="mono"
                    autoComplete="new-password"
                    data-1p-ignore
                    data-lpignore="true"
                    data-bwignore
                    value={value}
                    maxLength={65536}
                    placeholder={
                      entry ? gt`Leave blank to keep the current value` : gt`Paste the secret`
                    }
                    onChange={(event) => setValue(event.currentTarget.value)}
                  />
                </label>
                <label className="grid gap-1.5 text-sm">
                  <T>Usage hint</T>
                  <Input
                    value={hint}
                    maxLength={500}
                    placeholder={gt`For example, staging deployments only`}
                    onChange={(event) => setHint(event.currentTarget.value)}
                  />
                </label>
                <div className="space-y-1.5 text-sm">
                  <p>
                    <T>Automatic agent access</T>
                  </p>
                  <Select
                    value={
                      serverWide ? "server" : projectId === null ? "manual" : `project:${projectId}`
                    }
                    onValueChange={(next) => {
                      if (next === "server") setAccess({ projectId: null, serverWide: true });
                      else if (next === "manual") setAccess({ projectId: null });
                      else {
                        const project = projects.find((row) => `project:${row.id}` === next);
                        if (project) setAccess({ projectId: project.id });
                      }
                    }}
                  >
                    <SelectTrigger aria-label={gt`Automatic agent access`}>
                      <SelectValue>
                        {serverWide
                          ? gt`Anywhere on this server`
                          : projectId === null
                            ? gt`Manual only`
                            : (projects.find((project) => project.id === projectId)?.title ??
                              projectId)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {supportsServerWide && (
                        <SelectItem value="server">{gt`Anywhere on this server`}</SelectItem>
                      )}
                      <SelectItem value="manual">
                        <T>Manual only</T>
                      </SelectItem>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={`project:${project.id}`}>
                          {project.title}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {serverWide
                      ? gt`Full-access agents can see the name and hint and read this secret in commands without asking, even in threads without a project.`
                      : projectId === null
                        ? gt`Choose this secret yourself when an agent asks.`
                        : gt`Full-access agents in this project see the name and hint and can read the value in commands without asking.`}
                  </p>
                </div>
              </>
            )}
            {failed && (
              <p role="alert" className="text-sm text-destructive">
                <T>Could not save changes. Refresh and try again.</T>
              </p>
            )}
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" type="button" onClick={onClose} disabled={pending}>
            <T>Cancel</T>
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={deleting ? "destructive" : "default"}
            disabled={pending || !valid}
          >
            {deleting ? gt`Delete` : gt`Save`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
