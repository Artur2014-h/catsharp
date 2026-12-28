import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { LanguagePreference, Settings, TerminalShell, ThemePreference } from "../../bindings";
import { Modal } from "../../components/Modal";
import { useI18n, type MessageKey } from "../../i18n";
import { toAppError } from "../../services/errors";
import type { SettingsUpdateResult } from "../../stores/settings";

export type SettingsModalProps = {
  open: boolean;
  settings: Settings;
  onClose: () => void;
  onSave: (settings: Settings) => Promise<SettingsUpdateResult>;
  onImport: () => Promise<Settings | null>;
  onExport: () => Promise<void>;
};

type SectionId = "language" | "appearance" | "editor" | "session" | "terminal" | "git";

const SECTIONS: ReadonlyArray<{ id: SectionId; labelKey: MessageKey }> = [
  { id: "language", labelKey: "settings.section.language" },
  { id: "appearance", labelKey: "settings.section.appearance" },
  { id: "editor", labelKey: "settings.section.editor" },
  { id: "session", labelKey: "settings.section.session" },
  { id: "terminal", labelKey: "settings.section.terminal" },
  { id: "git", labelKey: "settings.section.git" },
];

function clampInteger(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSave,
  onImport,
  onExport,
}: SettingsModalProps) {
  const { t, formatError } = useI18n();
  const baseId = useId();
  const [draft, setDraft] = useState<Settings>(() => structuredClone(settings));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState<SectionId>("appearance");
  const tabRefs = useRef<Partial<Record<SectionId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (!open) return;
    setDraft(structuredClone(settings));
    setError(null);
    setBusy(false);
    // Only reset the form when the modal opens or the applied model changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patchEditor = (patch: Partial<Settings["editor"]>) =>
    setDraft((current) => ({ ...current, editor: { ...current.editor, ...patch } }));
  const patchAutosave = (patch: Partial<Settings["editor"]["autosave"]>) =>
    setDraft((current) => ({
      ...current,
      editor: {
        ...current.editor,
        autosave: { ...current.editor.autosave, ...patch },
      },
    }));
  const patchCompletion = (patch: Partial<Settings["editor"]["completion"]>) =>
    setDraft((current) => ({
      ...current,
      editor: {
        ...current.editor,
        completion: { ...current.editor.completion, ...patch },
      },
    }));

  const selectSection = (next: SectionId, focus = false) => {
    setSection(next);
    if (focus) tabRefs.current[next]?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % SECTIONS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + SECTIONS.length) % SECTIONS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = SECTIONS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = SECTIONS[nextIndex]?.id;
    if (next) selectSection(next, true);
  };

  const handleSave = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await onSave(draft);
      if (result.ok) {
        onClose();
      } else {
        setError(formatError(result.error));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const imported = await onImport();
      if (imported) setDraft(structuredClone(imported));
    } catch (importError) {
      setError(formatError(toAppError(importError)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={t("settings.title")}
      closeLabel={t("common.close")}
      onClose={onClose}
      panelClassName="settings-modal"
      actions={
        <>
          <button type="button" className="button" disabled={busy} onClick={onClose}>
            {t("settings.cancel")}
          </button>
          <button
            type="button"
            className="button button--primary"
            data-autofocus
            disabled={busy}
            onClick={() => void handleSave()}
          >
            {t("settings.save")}
          </button>
        </>
      }
    >
      <div className="settings-dialog">
        <div className="settings-dialog__toolbar">
          <div className="settings-dialog__transfer">
            <button
              type="button"
              className="button button--compact"
              disabled={busy}
              onClick={() => void handleImport()}
            >
              {t("settings.import")}
            </button>
            <button
              type="button"
              className="button button--compact"
              disabled={busy}
              onClick={() => void onExport()}
            >
              {t("settings.export")}
            </button>
          </div>
        </div>

        <div
          className="settings-tabs"
          role="tablist"
          aria-label={t("settings.sections.aria")}
        >
          {SECTIONS.map((entry, index) => {
            const active = entry.id === section;
            return (
              <button
                key={entry.id}
                ref={(element) => {
                  tabRefs.current[entry.id] = element;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${entry.id}`}
                aria-selected={active}
                aria-controls={`${baseId}-panel-${entry.id}`}
                tabIndex={active ? 0 : -1}
                className={`settings-tab${active ? " settings-tab--active" : ""}`}
                onClick={() => selectSection(entry.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {t(entry.labelKey)}
              </button>
            );
          })}
        </div>

        <div
          className="settings-panel"
          role="tabpanel"
          id={`${baseId}-panel-${section}`}
          aria-labelledby={`${baseId}-tab-${section}`}
          tabIndex={-1}
        >
          {section === "language" ? (
            <fieldset className="settings-group">
              <legend>{t("settings.section.language")}</legend>
              <label className="settings-field">
                <span>{t("settings.language")}</span>
                <select
                  value={draft.interface.language}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      interface: {
                        ...current.interface,
                        language: event.target.value as LanguagePreference,
                      },
                    }))
                  }
                >
                  <option value="system">{t("language.system")}</option>
                  <option value="ru">{t("language.ru")}</option>
                  <option value="en">{t("language.en")}</option>
                </select>
              </label>
            </fieldset>
          ) : null}

          {section === "appearance" ? (
            <fieldset className="settings-group">
              <legend>{t("settings.section.appearance")}</legend>
              <label className="settings-field">
                <span>{t("settings.theme")}</span>
                <select
                  value={draft.interface.theme}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      interface: {
                        ...current.interface,
                        theme: event.target.value as ThemePreference,
                      },
                    }))
                  }
                >
                  <option value="system">{t("theme.system")}</option>
                  <option value="light">{t("theme.light")}</option>
                  <option value="dark">{t("theme.dark")}</option>
                </select>
              </label>
            </fieldset>
          ) : null}

          {section === "editor" ? (
            <fieldset className="settings-group">
              <legend>{t("settings.section.editor")}</legend>
              <label className="settings-field">
                <span>{t("settings.fontSize")}</span>
                <input
                  type="number"
                  min={8}
                  max={48}
                  value={draft.editor.fontSize}
                  onChange={(event) =>
                    patchEditor({
                      fontSize: clampInteger(event.target.value, draft.editor.fontSize, 8, 48),
                    })
                  }
                />
              </label>
              <label className="settings-field">
                <span>{t("settings.tabSize")}</span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={draft.editor.tabSize}
                  onChange={(event) =>
                    patchEditor({
                      tabSize: clampInteger(event.target.value, draft.editor.tabSize, 1, 16),
                    })
                  }
                />
              </label>
              <div className="settings-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.insertSpaces}
                    onChange={(event) => patchEditor({ insertSpaces: event.target.checked })}
                  />
                  <span>{t("settings.insertSpaces")}</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.wordWrap}
                    onChange={(event) => patchEditor({ wordWrap: event.target.checked })}
                  />
                  <span>{t("settings.wordWrap")}</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.lineNumbers}
                    onChange={(event) => patchEditor({ lineNumbers: event.target.checked })}
                  />
                  <span>{t("settings.lineNumbers")}</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.activeLine}
                    onChange={(event) => patchEditor({ activeLine: event.target.checked })}
                  />
                  <span>{t("settings.activeLine")}</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.autoIndent}
                    onChange={(event) => patchEditor({ autoIndent: event.target.checked })}
                  />
                  <span>{t("settings.autoIndent")}</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.bracketMatching}
                    onChange={(event) => patchEditor({ bracketMatching: event.target.checked })}
                  />
                  <span>{t("settings.bracketMatching")}</span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={draft.editor.completion.enabled}
                    onChange={(event) => patchCompletion({ enabled: event.target.checked })}
                  />
                  <span>{t("settings.completionEnabled")}</span>
                </label>
              </div>
              <label className="settings-field">
                <span>{t("settings.completionDelay")}</span>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={draft.editor.completion.delayMs}
                  onChange={(event) =>
                    patchCompletion({
                      delayMs: clampInteger(
                        event.target.value,
                        draft.editor.completion.delayMs,
                        0,
                        2000,
                      ),
                    })
                  }
                />
              </label>
            </fieldset>
          ) : null}

          {section === "session" ? (
            <fieldset className="settings-group">
              <legend>{t("settings.section.session")}</legend>
              <label className="settings-field settings-field--checkbox">
                <input
                  type="checkbox"
                  checked={draft.editor.autosave.enabled}
                  onChange={(event) => patchAutosave({ enabled: event.target.checked })}
                />
                <span>{t("settings.autosaveEnabled")}</span>
              </label>
              <label className="settings-field">
                <span>{t("settings.autosaveInterval")}</span>
                <input
                  type="number"
                  min={5}
                  max={3600}
                  value={draft.editor.autosave.intervalSeconds}
                  onChange={(event) =>
                    patchAutosave({
                      intervalSeconds: clampInteger(
                        event.target.value,
                        draft.editor.autosave.intervalSeconds,
                        5,
                        3600,
                      ),
                    })
                  }
                />
              </label>
            </fieldset>
          ) : null}

          {section === "terminal" ? (
            <fieldset className="settings-group">
              <legend>{t("settings.section.terminal")}</legend>
              <label className="settings-field">
                <span>{t("settings.terminalShell")}</span>
                <select
                  value={draft.terminal.shell}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      terminal: {
                        ...current.terminal,
                        shell: event.target.value as TerminalShell,
                      },
                    }))
                  }
                >
                  <option value="powershell">PowerShell</option>
                  <option value="cmd">CMD</option>
                </select>
              </label>
              <label className="settings-field">
                <span>{t("settings.terminalWorkingDirectory")}</span>
                <input
                  type="text"
                  value={draft.terminal.workingDirectory ?? ""}
                  placeholder={t("settings.placeholder.optional")}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      terminal: {
                        ...current.terminal,
                        workingDirectory: event.target.value === "" ? null : event.target.value,
                      },
                    }))
                  }
                />
              </label>
            </fieldset>
          ) : null}

          {section === "git" ? (
            <fieldset className="settings-group">
              <legend>{t("settings.section.git")}</legend>
              <label className="settings-field">
                <span>{t("settings.gitExecutablePath")}</span>
                <input
                  type="text"
                  value={draft.git.executablePath ?? ""}
                  placeholder={t("settings.placeholder.optional")}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      git: {
                        ...current.git,
                        executablePath: event.target.value === "" ? null : event.target.value,
                      },
                    }))
                  }
                />
              </label>
            </fieldset>
          ) : null}
        </div>

        {error ? (
          <p className="file-dialog__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
