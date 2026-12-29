import { useEffect, useMemo, useRef, useState } from "react";

import { useI18n } from "../../i18n";
import { useDocuments } from "../../stores/documents";
import { activeTabOfPane } from "../editor/layout";
import { resolveLanguageId } from "../editor/languages";
import { extractMarkdownHeadings } from "./markdown";
import { MarkdownErrorBoundary } from "./MarkdownErrorBoundary";

export type MarkdownOutlineProps = {
  active: boolean;
  onNavigate: (line: number) => void;
};

const OUTLINE_DEBOUNCE_MS = 120;

/**
 * Outline Tool View for the active Markdown document. Lists H1-H6 headings in
 * document order with hierarchy indentation; clicking a heading reveals its
 * source line in the editor. Reuses the existing Outline tool (no separate
 * outline system) and updates after edits with a short debounce.
 */
export function MarkdownOutline({ active, onNavigate }: MarkdownOutlineProps) {
  const documents = useDocuments();
  const { t } = useI18n();
  const activeTab = activeTabOfPane(documents.layout, documents.layout.activePaneId);
  const document = documents.document;
  const language = document
    ? resolveLanguageId(document.title, activeTab?.languageOverride ?? null)
    : null;
  const isMarkdown = document !== null && language === "markdown";
  const docId = document?.docId ?? null;
  const currentText = isMarkdown ? documents.text : "";

  const [debounced, setDebounced] = useState<{ docId: string | null; text: string }>({
    docId: null,
    text: "",
  });
  const wasActiveRef = useRef(false);

  useEffect(() => {
    if (!active || !isMarkdown || !docId) {
      wasActiveRef.current = false;
      return;
    }
    const becameActive = !wasActiveRef.current;
    const documentChanged = debounced.docId !== docId;
    wasActiveRef.current = true;
    if (becameActive || documentChanged) {
      setDebounced({ docId, text: currentText });
      return;
    }
    if (debounced.text === currentText) return;
    const timer = window.setTimeout(() => {
      setDebounced({ docId, text: currentText });
    }, OUTLINE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [active, currentText, debounced.docId, debounced.text, docId, isMarkdown]);

  const outlineText = debounced.docId === docId ? debounced.text : currentText;
  const headings = useMemo(
    () => (active && isMarkdown ? extractMarkdownHeadings(outlineText) : []),
    [active, isMarkdown, outlineText],
  );

  let content;
  if (!document) {
    content = (
      <p className="markdown-outline__state">{t("markdownOutline.noDocument")}</p>
    );
  } else if (!isMarkdown) {
    content = (
      <p className="markdown-outline__state">
        {t("markdownOutline.unsupported", { name: document.title })}
      </p>
    );
  } else if (headings.length === 0) {
    content = (
      <p className="markdown-outline__state">{t("markdownOutline.empty")}</p>
    );
  } else {
    content = (
      <nav className="markdown-outline" aria-label={t("markdownOutline.aria")}>
        <ul className="markdown-outline__list">
          {headings.map((heading, index) => (
            <li
              key={`${heading.slug}-${index}`}
              className="markdown-outline__row"
              data-level={heading.level}
              style={{
                paddingInlineStart: `calc(${Math.max(0, heading.level - 1)} * var(--space-3))`,
              }}
            >
              <button
                type="button"
                className={`markdown-outline__item markdown-outline__item--h${heading.level}`}
                title={heading.text}
                onClick={() => onNavigate(heading.line)}
              >
                {heading.text || t("markdownOutline.untitled")}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  return (
    <div className="markdown-outline-panel" hidden={!active}>
      <MarkdownErrorBoundary
        resetKey={`${docId ?? ""}\u0000${outlineText}`}
        fallback={
          <p className="markdown-outline__state" role="alert">
            {t("markdownPreview.renderError")}
          </p>
        }
      >
        {content}
      </MarkdownErrorBoundary>
    </div>
  );
}
