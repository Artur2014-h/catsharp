import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { IconButton } from "../../components/IconButton";
import { CloseIcon, RefreshIcon } from "../../components/icons";
import { useI18n } from "../../i18n";
import { toAppError } from "../../services/errors";
import { openExternalLink } from "../../services/external";
import { activeTabOfPane } from "../editor/layout";
import { resolveLanguageId } from "../editor/languages";
import { useDocuments } from "../../stores/documents";
import { useSettings } from "../../stores/settings";
import { LINK_REASON_KEYS, MarkdownContent } from "./MarkdownContent";
import { MarkdownErrorBoundary } from "./MarkdownErrorBoundary";

export type MarkdownPreviewProps = {
  /** True when the Markdown Preview tool view is the visible tool. */
  active: boolean;
};

const REFRESH_DEBOUNCE_MS = 120;

/**
 * Markdown Preview Tool View. Reads the active editor buffer (including
 * unsaved edits), renders Markdown as React elements and never uses raw HTML
 * injection. Local images go through the document-scoped `cat-asset` protocol;
 * links are validated and routed through the existing document/shell services.
 */
export function MarkdownPreview({ active }: MarkdownPreviewProps) {
  const documents = useDocuments();
  const { settings } = useSettings();
  const { t, formatError } = useI18n();
  const markdownSettings = settings.markdown;

  const activeTab = activeTabOfPane(documents.layout, documents.layout.activePaneId);
  const activeDocument = documents.document;
  const language = activeDocument
    ? resolveLanguageId(activeDocument.title, activeTab?.languageOverride ?? null)
    : null;
  const isMarkdown = activeDocument !== null && language === "markdown";
  const docId = activeDocument?.docId ?? null;
  const currentText = isMarkdown ? documents.text : "";
  const documentContext = useMemo(
    () =>
      activeDocument
        ? {
            docId: activeDocument.docId,
            kind: activeDocument.kind,
            displayPath: activeDocument.displayPath,
          }
        : null,
    [activeDocument],
  );

  const [rendered, setRendered] = useState<{ docId: string | null; text: string }>(() => ({
    docId: isMarkdown && docId ? docId : null,
    text: isMarkdown ? currentText : "",
  }));
  const [notice, setNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const wasActiveRef = useRef(false);
  const activeDocIdRef = useRef<string | null>(null);

  // Reset the visible notice/scroll when switching documents.
  useEffect(() => {
    setNotice(null);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [docId]);

  // Debounced/delayed rendering for the active Markdown buffer. Switching
  // documents (or opening the preview) renders immediately; ordinary typing
  // is debounced unless autoRefresh is disabled.
  useEffect(() => {
    if (!active || !isMarkdown || !docId) {
      wasActiveRef.current = false;
      return;
    }
    const becameActive = !wasActiveRef.current;
    const documentChanged = activeDocIdRef.current !== docId;
    wasActiveRef.current = true;
    activeDocIdRef.current = docId;
    if (becameActive || documentChanged) {
      setRendered({ docId, text: currentText });
      return;
    }
    if (!markdownSettings.autoRefresh) return;
    if (rendered.docId === docId && rendered.text === currentText) return;
    const timer = window.setTimeout(() => {
      setRendered({ docId, text: currentText });
    }, REFRESH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    active,
    currentText,
    docId,
    isMarkdown,
    markdownSettings.autoRefresh,
    rendered.docId,
    rendered.text,
  ]);

  const manualRefresh = useCallback(() => {
    if (!docId || !isMarkdown) return;
    setRendered({ docId, text: currentText });
    setNotice(null);
  }, [currentText, docId, isMarkdown]);

  const handleOpenExternal = useCallback(
    async (url: string) => {
      setNotice(null);
      try {
        await openExternalLink(url);
      } catch (error) {
        setNotice(formatError(toAppError(error)));
      }
    },
    [formatError],
  );

  const handleOpenAnchor = useCallback(
    (slug: string) => {
      setNotice(null);
      const container = contentRef.current;
      const target = container?.querySelector<HTMLElement>(
        `[data-heading-slug="${slug}"]`,
      );
      if (!target) {
        setNotice(t("markdownPreview.link.headingNotFound", { slug }));
        return;
      }
      if (typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ block: "start" });
      } else if (scrollRef.current) {
        scrollRef.current.scrollTop = Math.max(
          0,
          target.offsetTop - scrollRef.current.offsetTop,
        );
      }
    },
    [t],
  );

  const handleOpenLocal = useCallback(
    async (relPath: string) => {
      setNotice(null);
      await documents.openWorkspaceFile(relPath);
    },
    [documents],
  );

  // Approximate scroll synchronization between the editor's active scroller
  // and this preview (ratio based). Programmatic updates are guarded so the
  // two scroll handlers cannot ping-pong each other.
  useEffect(() => {
    if (!markdownSettings.syncScroll || !active || !isMarkdown) return;
    const preview = scrollRef.current;
    const editor = window.document.querySelector<HTMLElement>(
      '.editor-pane[data-active-pane="true"] .cm-scroller',
    );
    if (!preview || !editor) return;
    const locks = { preview: false, editor: false };
    const timers: number[] = [];
    const releaseSoon = (key: "preview" | "editor") => {
      const timer = window.setTimeout(() => {
        locks[key] = false;
      }, 50);
      timers.push(timer);
    };
    const sync = (source: "preview" | "editor") => {
      if (locks[source]) return;
      const from = source === "preview" ? preview : editor;
      const targetKey = source === "preview" ? "editor" : "preview";
      const to = targetKey === "editor" ? editor : preview;
      const maxFrom = from.scrollHeight - from.clientHeight;
      const maxTo = to.scrollHeight - to.clientHeight;
      const ratio = maxFrom > 0 ? from.scrollTop / maxFrom : 0;
      const next = Math.max(0, Math.min(maxTo > 0 ? maxTo : 0, ratio * maxTo));
      if (Math.abs(to.scrollTop - next) < 1) return;
      locks[targetKey] = true;
      to.scrollTop = next;
      releaseSoon(targetKey);
    };
    const onPreviewScroll = () => sync("preview");
    const onEditorScroll = () => sync("editor");
    preview.addEventListener("scroll", onPreviewScroll);
    editor.addEventListener("scroll", onEditorScroll);
    return () => {
      preview.removeEventListener("scroll", onPreviewScroll);
      editor.removeEventListener("scroll", onEditorScroll);
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [
    active,
    docId,
    isMarkdown,
    markdownSettings.syncScroll,
    rendered.text,
  ]);

  const sourceText =
    activeDocument && docId && rendered.docId === docId ? rendered.text : currentText;
  const stale =
    !markdownSettings.autoRefresh &&
    isMarkdown &&
    rendered.docId === docId &&
    rendered.text !== currentText;

  let body: ReactNode;
  if (!active) {
    body = null;
  } else if (!activeDocument) {
    body = (
      <div className="markdown-preview__state">
        <p>{t("markdownPreview.noDocument")}</p>
      </div>
    );
  } else if (!isMarkdown) {
    body = (
      <div className="markdown-preview__state">
        <p>{t("markdownPreview.unsupported", { name: activeDocument.title })}</p>
      </div>
    );
  } else if (!documentContext) {
    body = null;
  } else {
    body = (
      <div
        ref={contentRef}
        className={`markdown-preview__content${
          markdownSettings.fullWidth ? " markdown-preview__content--full" : ""
        }`}
      >
        <MarkdownErrorBoundary
          resetKey={`${docId ?? ""}\u0000${sourceText}`}
          fallback={
            <p className="markdown-preview__error" role="alert">
              {t("markdownPreview.renderError")}
            </p>
          }
        >
          <MarkdownContent
            source={sourceText}
            document={documentContext}
            rawHtml={markdownSettings.rawHtml}
            wrapCodeBlocks={markdownSettings.wrapCodeBlocks}
            openLocalLinksInApp={markdownSettings.openLocalLinksInApp}
            onOpenExternal={(url) => void handleOpenExternal(url)}
            onOpenAnchor={handleOpenAnchor}
            onOpenLocal={(relPath) => void handleOpenLocal(relPath)}
            onBlockedLink={(_href, reason) => setNotice(t(LINK_REASON_KEYS[reason]))}
          />
        </MarkdownErrorBoundary>
      </div>
    );
  }

  return (
    <section
      className="markdown-preview"
      aria-label={t("markdownPreview.aria")}
      data-full-width={markdownSettings.fullWidth ? "true" : "false"}
      data-sync-scroll={markdownSettings.syncScroll ? "true" : "false"}
      hidden={!active}
    >
      <div className="panel-header markdown-preview__header">
        <h2 className="panel-title">{t("markdownPreview.title")}</h2>
        {activeDocument ? (
          <span className="markdown-preview__doc" title={activeDocument.displayPath}>
            {activeDocument.title}
          </span>
        ) : null}
        <span className="markdown-preview__spacer" />
        {isMarkdown ? (
          <IconButton
            label={t("markdownPreview.refresh")}
            icon={<RefreshIcon />}
            onClick={manualRefresh}
          />
        ) : null}
        <IconButton
          label={t("markdownPreview.close")}
          icon={<CloseIcon />}
          onClick={() => documents.toggleTool("markdown")}
        />
      </div>
      {isMarkdown && stale ? (
        <p className="markdown-preview__stale" role="status">
          {t("markdownPreview.paused")}
        </p>
      ) : null}
      {notice ? (
        <p className="markdown-preview__notice" role="status">
          {notice}
        </p>
      ) : null}
      <div ref={scrollRef} className="markdown-preview__body">
        {body}
      </div>
    </section>
  );
}
