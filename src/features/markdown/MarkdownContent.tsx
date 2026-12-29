import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { Token } from "markdown-it";
import { useI18n, type MessageKey } from "../../i18n";
import { highlightCode, type HighlightPart } from "./markdownHighlight";
import {
  parseMarkdown,
  type MarkdownTokenNode,
} from "./markdown";
import {
  resolveMarkdownImage,
  resolveMarkdownLink,
  type ImageBlockReason,
  type LinkBlockReason,
  type LinkResolution,
  type MarkdownDocumentContext,
} from "./markdownResources";

export type MarkdownContentProps = {
  source: string;
  document: MarkdownDocumentContext;
  rawHtml: "escape" | "strip";
  wrapCodeBlocks: boolean;
  openLocalLinksInApp: boolean;
  onOpenExternal: (url: string) => void;
  onOpenAnchor: (slug: string) => void;
  onOpenLocal: (relPath: string) => void;
  onBlockedLink?: (href: string, reason: LinkBlockReason) => void;
};

export const LINK_REASON_KEYS: Record<LinkBlockReason, MessageKey> = {
  unsafeScheme: "markdownPreview.link.blockedUnsafe",
  invalid: "markdownPreview.link.blockedInvalid",
  outsideScope: "markdownPreview.link.blockedOutside",
  notWorkspace: "markdownPreview.link.blockedNotWorkspace",
  localDisabled: "markdownPreview.link.blockedDisabled",
  empty: "markdownPreview.link.blockedInvalid",
};

const IMAGE_REASON_KEYS: Record<ImageBlockReason, MessageKey> = {
  external: "markdownPreview.image.blockedExternal",
  unsafe: "markdownPreview.image.blockedUnsafe",
  outsideScope: "markdownPreview.image.blockedOutside",
  invalid: "markdownPreview.image.blockedInvalid",
  disabled: "markdownPreview.image.blockedUnsafe",
};

function tokenAttr(token: Token, name: string): string | undefined {
  const value = token.attrGet(name);
  if (value === null || value === undefined) return undefined;
  return String(value);
}

function renderHighlightParts(parts: HighlightPart[], prefix = "h"): ReactNode[] {
  return parts.map((part, index) => {
    if (typeof part === "string") return part;
    return (
      <span key={`${prefix}-${index}`} className={`token ${part.type}`}>
        {renderHighlightParts(part.children, `${prefix}-${index}`)}
      </span>
    );
  });
}

function MarkdownImage({
  token,
  document,
  reasonLabels,
  missingLabel,
}: {
  token: Token;
  document: MarkdownDocumentContext;
  reasonLabels: (reason: ImageBlockReason) => string;
  missingLabel: string;
}) {
  const src = tokenAttr(token, "src") ?? "";
  const title = tokenAttr(token, "title");
  const alt = token.content || "";
  const resolution = useMemo(
    () => resolveMarkdownImage(src, document),
    [document, src],
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [resolution]);

  if (resolution.status === "blocked") {
    const reason = reasonLabels(resolution.reason);
    return (
      <span
        className="markdown-image-placeholder markdown-image-placeholder--blocked"
        role="img"
        title={reason}
        data-blocked-reason={resolution.reason}
      >
        {alt ? `${alt}: ` : ""}
        {reason}
      </span>
    );
  }
  if (failed) {
    return (
      <span
        className="markdown-image-placeholder markdown-image-placeholder--missing"
        role="img"
        title={title}
      >
        {alt ? `${alt}: ` : ""}
        {missingLabel}
      </span>
    );
  }
  return (
    <img
      className="markdown-image"
      src={resolution.src}
      alt={alt}
      title={title}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function MarkdownLink({
  href,
  title,
  children,
  document,
  openLocalLinksInApp,
  onOpenExternal,
  onOpenAnchor,
  onOpenLocal,
  onBlockedLink,
}: {
  href: string;
  title: string | undefined;
  children: ReactNode;
  document: MarkdownDocumentContext;
  openLocalLinksInApp: boolean;
  onOpenExternal: (url: string) => void;
  onOpenAnchor: (slug: string) => void;
  onOpenLocal: (relPath: string) => void;
  onBlockedLink?: (href: string, reason: LinkBlockReason) => void;
}) {
  const { t } = useI18n();
  const resolution: LinkResolution = resolveMarkdownLink(href, document, {
    openLocalLinksInApp,
  });
  if (resolution.kind === "blocked") {
    const reason = t(LINK_REASON_KEYS[resolution.reason]);
    return (
      <span
        className="markdown-link markdown-link--blocked"
        title={reason}
        data-blocked-reason={resolution.reason}
        onClick={() => onBlockedLink?.(href, resolution.reason)}
      >
        {children}
      </span>
    );
  }
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (resolution.kind === "external") onOpenExternal(resolution.url);
    else if (resolution.kind === "anchor") onOpenAnchor(resolution.slug);
    else onOpenLocal(resolution.relPath);
  };
  return (
    <a
      className="markdown-link"
      href={
        resolution.kind === "external"
          ? resolution.url
          : resolution.kind === "anchor"
            ? `#${resolution.slug}`
            : resolution.href
      }
      title={title}
      onClick={handleClick}
      onAuxClick={(event) => event.preventDefault()}
      rel={resolution.kind === "external" ? "noreferrer noopener" : undefined}
    >
      {children}
    </a>
  );
}

export function MarkdownContent({
  source,
  document,
  rawHtml,
  wrapCodeBlocks,
  openLocalLinksInApp,
  onOpenExternal,
  onOpenAnchor,
  onOpenLocal,
  onBlockedLink,
}: MarkdownContentProps) {
  const { t } = useI18n();
  const parsed = useMemo(() => parseMarkdown(source), [source]);

  const imageReason = (reason: ImageBlockReason) => t(IMAGE_REASON_KEYS[reason]);

  const renderInlineNodes = (nodes: MarkdownTokenNode[]): ReactNode[] =>
    nodes.map((node, index) => renderInlineNode(node, index));

  function renderInlineNode(node: MarkdownTokenNode, key: number | string): ReactNode {
    const token = node.token;
    switch (token.type) {
      case "text":
        return token.content;
      case "code_inline":
        return (
          <code key={key} className="markdown-inline-code">
            {token.content}
          </code>
        );
      case "softbreak":
        return "\n";
      case "hardbreak":
        return <br key={key} />;
      case "html_inline":
        return rawHtml === "strip" ? null : token.content;
      case "strong_open":
        return <strong key={key}>{renderInlineNodes(node.children)}</strong>;
      case "em_open":
        return <em key={key}>{renderInlineNodes(node.children)}</em>;
      case "s_open":
        return <del key={key}>{renderInlineNodes(node.children)}</del>;
      case "image":
        return (
          <MarkdownImage
            key={key}
            token={token}
            document={document}
            reasonLabels={imageReason}
            missingLabel={t("markdownPreview.image.missing")}
          />
        );
      case "link_open":
        return (
          <MarkdownLink
            key={key}
            href={tokenAttr(token, "href") ?? ""}
            title={tokenAttr(token, "title")}
            document={document}
            openLocalLinksInApp={openLocalLinksInApp}
            onOpenExternal={onOpenExternal}
            onOpenAnchor={onOpenAnchor}
            onOpenLocal={onOpenLocal}
            {...(onBlockedLink ? { onBlockedLink } : {})}
          >
            {renderInlineNodes(node.children)}
          </MarkdownLink>
        );
      default:
        if (node.children.length > 0) {
          return <Fragment key={key}>{renderInlineNodes(node.children)}</Fragment>;
        }
        return token.content || null;
    }
  }

  const renderCodeBlock = (token: Token, key: number) => {
    const rawLanguage = token.type === "fence" ? (token.info.trim().split(/\s+/)[0] ?? "") : "";
    const language = rawLanguage || null;
    const code = token.content.replace(/\n$/, "");
    const highlighted = language ? highlightCode(code, language) : null;
    return (
      <div key={key} className="markdown-code-block-wrap">
        {language ? (
          <div className="markdown-code-block__lang" aria-hidden="true">
            {language}
          </div>
        ) : null}
        <pre
          className={`markdown-code-block${wrapCodeBlocks ? " markdown-code-block--wrap" : ""}`}
          data-language={language ?? undefined}
        >
          <code>{highlighted ? renderHighlightParts(highlighted) : code}</code>
        </pre>
      </div>
    );
  };

  const renderTable = (node: MarkdownTokenNode, key: number): ReactNode => {
    const renderRows = (section: MarkdownTokenNode) => {
      const rows: ReactNode[] = [];
      for (const row of section.children) {
        if (row.token.type !== "tr_open") continue;
        const cells: ReactNode[] = [];
        for (const cell of row.children) {
          const isHeader = cell.token.type === "th_open";
          if (!isHeader && cell.token.type !== "td_open") continue;
          const style = tokenAttr(cell.token, "style") ?? "";
          const align = /text-align:\s*(left|right|center)/.exec(style)?.[1] as
            | "left"
            | "right"
            | "center"
            | undefined;
          const inline = cell.children.find((child) => child.token.type === "inline");
          const content = inline ? renderInlineNodes(inline.children) : null;
          const Tag = isHeader ? "th" : "td";
          cells.push(
            <Tag
              key={`cell-${cell.token.map?.[0] ?? 0}-${cell.token.map?.[1] ?? 0}-${cells.length}`}
              style={align ? { textAlign: align } : undefined}
            >
              {content}
            </Tag>,
          );
        }
        rows.push(<tr key={`row-${row.token.map?.[0] ?? 0}-${rows.length}`}>{cells}</tr>);
      }
      return rows;
    };
    const sections = node.children.map((section, index) => {
      if (section.token.type === "thead_open") {
        return <thead key={`thead-${index}`}>{renderRows(section)}</thead>;
      }
      if (section.token.type === "tbody_open") {
        return <tbody key={`tbody-${index}`}>{renderRows(section)}</tbody>;
      }
      return null;
    });
    return (
      <div key={key} className="markdown-table-wrap" tabIndex={0}>
        <table className="markdown-table">{sections}</table>
      </div>
    );
  };

  const renderBlockNodes = (nodes: MarkdownTokenNode[]): ReactNode[] =>
    nodes.map((node, index) => renderBlockNode(node, index));

  function renderBlockNode(node: MarkdownTokenNode, key: number): ReactNode {
    const token = node.token;
    switch (token.type) {
      case "heading_open": {
        const level = Number.parseInt(token.tag.slice(1), 10);
        const Tag = `h${Math.min(6, Math.max(1, level))}` as
          | "h1"
          | "h2"
          | "h3"
          | "h4"
          | "h5"
          | "h6";
        const slug =
          token.meta && typeof token.meta === "object" && "headingSlug" in token.meta
            ? String((token.meta as { headingSlug?: unknown }).headingSlug)
            : undefined;
        return (
          <Tag
            key={key}
            className={`markdown-heading markdown-heading--${Tag}`}
            {...(slug
              ? { id: `md-heading-${slug}`, "data-heading-slug": slug }
              : {})}
          >
            {renderBlockNodes(node.children)}
          </Tag>
        );
      }
      case "paragraph_open":
        if (token.hidden) {
          return <Fragment key={key}>{renderBlockNodes(node.children)}</Fragment>;
        }
        return <p key={key}>{renderBlockNodes(node.children)}</p>;
      case "blockquote_open":
        return <blockquote key={key}>{renderBlockNodes(node.children)}</blockquote>;
      case "bullet_list_open":
        return <ul key={key}>{renderBlockNodes(node.children)}</ul>;
      case "ordered_list_open": {
        const start = Number.parseInt(tokenAttr(token, "start") ?? "1", 10);
        return (
          <ol key={key} start={Number.isFinite(start) ? start : 1}>
            {renderBlockNodes(node.children)}
          </ol>
        );
      }
      case "list_item_open": {
        const taskChecked =
          token.meta &&
          typeof token.meta === "object" &&
          "taskChecked" in token.meta
            ? Boolean((token.meta as { taskChecked?: unknown }).taskChecked)
            : null;
        return (
          <li
            key={key}
            className={taskChecked !== null ? "markdown-task-item" : undefined}
          >
            {taskChecked !== null ? (
              <input
                type="checkbox"
                className="markdown-task-checkbox"
                checked={taskChecked}
                disabled
                readOnly
                aria-label={
                  taskChecked
                    ? t("markdownPreview.taskDone")
                    : t("markdownPreview.taskTodo")
                }
              />
            ) : null}
            {renderBlockNodes(node.children)}
          </li>
        );
      }
      case "table_open":
        return renderTable(node, key);
      case "fence":
      case "code_block":
        return renderCodeBlock(token, key);
      case "hr":
        return <hr key={key} className="markdown-hr" />;
      case "html_block":
        if (rawHtml === "strip") return null;
        return (
          <div key={key} className="markdown-raw-html">
            {token.content.replace(/\n$/, "")}
          </div>
        );
      case "inline":
        return <Fragment key={key}>{renderInlineNodes(node.children)}</Fragment>;
      default:
        if (node.children.length > 0) {
          return <Fragment key={key}>{renderBlockNodes(node.children)}</Fragment>;
        }
        return null;
    }
  }

  if (!parsed.hasContent || source.trim().length === 0) {
    return <p className="markdown-preview__empty-doc">{t("markdownPreview.emptyDocument")}</p>;
  }

  return <div className="markdown-body">{renderBlockNodes(parsed.tree)}</div>;
}
