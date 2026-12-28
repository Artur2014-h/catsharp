import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Modal } from "../../components/Modal";
import { useI18n } from "../../i18n";
import type { EditorViewPool } from "./EditorViewPool";
import { buildSearchQuery } from "./search";

export type FindReplaceModalProps = {
  open: boolean;
  tabId: string | null;
  pool: EditorViewPool;
  /** Bumped by the menu command so repeated activation refocuses the dialog. */
  focusSignal: number;
  onClose: () => void;
  restoreFocus?: (() => void) | undefined;
};

export function FindReplaceModal({
  open,
  tabId,
  pool,
  focusSignal,
  onClose,
  restoreFocus,
}: FindReplaceModalProps) {
  const { t } = useI18n();
  const findId = useId();
  const replaceId = useId();
  const findInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [replace, setReplace] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [regexp, setRegexp] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [statusVersion, setStatusVersion] = useState(0);

  const query = useMemo(
    () => buildSearchQuery(search, replace, { caseSensitive, regexp, wholeWord }),
    [search, replace, caseSensitive, regexp, wholeWord],
  );
  const validQuery = search.length > 0 && query.valid;
  const hasView = tabId !== null && pool.has(tabId);
  const matchCount = useMemo(() => {
    void statusVersion;
    if (!open || !validQuery || !tabId || !hasView) return 0;
    return pool.countMatches(tabId, query);
  }, [open, validQuery, tabId, hasView, pool, query, statusVersion]);

  useEffect(() => {
    if (!open) return;
    const input = findInputRef.current;
    input?.focus();
    input?.select();
  }, [open, focusSignal]);

  const findNext = (backwards = false) => {
    if (!tabId || !validQuery) return;
    pool.findMatch(tabId, query, backwards);
    setStatusVersion((value) => value + 1);
  };
  const replaceCurrent = () => {
    if (!tabId || !validQuery) return;
    pool.replaceCurrent(tabId, query);
    setStatusVersion((value) => value + 1);
  };
  const replaceAll = () => {
    if (!tabId || !validQuery) return;
    pool.replaceAllMatches(tabId, query);
    setStatusVersion((value) => value + 1);
  };
  const onFindKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    findNext(event.shiftKey);
  };
  const onReplaceKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    replaceCurrent();
  };

  let status: string | null = null;
  if (search.length > 0 && !query.valid) {
    status = t("findReplace.invalidRegex");
  } else if (validQuery) {
    status = matchCount === 0 ? t("findReplace.noMatches") : t("findReplace.matches", { count: matchCount });
  }

  return (
    <Modal
      open={open}
      title={t("findReplace.title")}
      closeLabel={t("common.close")}
      onClose={onClose}
      restoreFocus={restoreFocus}
      actions={
        <>
          <button
            type="button"
            className="button button--compact"
            disabled={!validQuery || !hasView}
            onClick={() => findNext(true)}
          >
            {t("findReplace.previous")}
          </button>
          <button
            type="button"
            className="button button--compact"
            disabled={!validQuery || !hasView}
            onClick={() => findNext(false)}
          >
            {t("findReplace.next")}
          </button>
          <button
            type="button"
            className="button button--compact"
            disabled={!validQuery || !hasView}
            onClick={replaceCurrent}
          >
            {t("findReplace.replaceOne")}
          </button>
          <button
            type="button"
            className="button button--compact button--primary"
            disabled={!validQuery || !hasView}
            onClick={replaceAll}
          >
            {t("findReplace.replaceAll")}
          </button>
        </>
      }
    >
      <div className="find-replace">
        <label className="find-replace__label" htmlFor={findId}>
          {t("findReplace.find")}
        </label>
        <input
          ref={findInputRef}
          id={findId}
          className="find-replace__input"
          data-autofocus
          type="text"
          value={search}
          spellCheck={false}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={onFindKeyDown}
        />
        <label className="find-replace__label" htmlFor={replaceId}>
          {t("findReplace.replace")}
        </label>
        <input
          id={replaceId}
          className="find-replace__input"
          type="text"
          value={replace}
          spellCheck={false}
          onChange={(event) => setReplace(event.target.value)}
          onKeyDown={onReplaceKeyDown}
        />
        <div className="find-replace__options">
          <label className="find-replace__option">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(event) => setCaseSensitive(event.target.checked)}
            />
            {t("findReplace.caseSensitive")}
          </label>
          <label className="find-replace__option">
            <input
              type="checkbox"
              checked={regexp}
              onChange={(event) => setRegexp(event.target.checked)}
            />
            {t("findReplace.regexp")}
          </label>
          <label className="find-replace__option">
            <input
              type="checkbox"
              checked={wholeWord}
              onChange={(event) => setWholeWord(event.target.checked)}
            />
            {t("findReplace.wholeWord")}
          </label>
        </div>
        <p
          className={`find-replace__status${search.length > 0 && !query.valid ? " find-replace__status--error" : ""}`}
          role={search.length > 0 && !query.valid ? "alert" : "status"}
        >
          {status ?? ""}
        </p>
      </div>
    </Modal>
  );
}
