import { useEffect, useState } from "react";

import type { LanguagePreference, Settings, TerminalShell, ThemePreference } from "../../bindings";
import { Modal } from "../../components/Modal";
import { useI18n } from "../../i18n";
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
  const [draft, setDraft] = useState<Settings>(() => structuredClone(settings));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

        <fieldset className="settings-group">
          <legend>{t("settings.section.interface")}</legend>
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
          <label className="settings-field settings-field--checkbox">
            <input
              type="checkbox"
              checked={draft.tabs.vertical}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  tabs: { ...current.tabs, vertical: event.target.checked },
                }))
              }
            />
            <span>{t("settings.tabsVertical")}</span>
          </label>
        </fieldset>

        <fieldset className="settings-group">
          <legend>{t("settings.section.autosave")}</legend>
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

        {error ? (
          <p className="file-dialog__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
