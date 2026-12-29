import type { DocumentKind } from "../../bindings";
import { slugifyHeading } from "./markdown";

export type MarkdownDocumentContext = {
  docId: string;
  kind: DocumentKind;
  displayPath: string;
};

export type ImageBlockReason =
  | "external"
  | "unsafe"
  | "outsideScope"
  | "invalid"
  | "disabled";

export type ImageResolution =
  | { status: "ok"; src: string; local: boolean }
  | { status: "blocked"; reason: ImageBlockReason };

export type LinkBlockReason =
  | "unsafeScheme"
  | "invalid"
  | "outsideScope"
  | "notWorkspace"
  | "localDisabled"
  | "empty";

export type LinkResolution =
  | { kind: "external"; url: string }
  | { kind: "anchor"; slug: string; href: string }
  | { kind: "workspace"; relPath: string; href: string }
  | { kind: "blocked"; reason: LinkBlockReason; href: string };

export type ResolveLinkOptions = {
  openLocalLinksInApp: boolean;
};

const SAFE_DATA_IMAGE =
  /^data:image\/(?:png|jpe?g|gif|webp|bmp);base64,[a-z0-9+/]+={0,2}$/i;
const INVALID_SEGMENT = /[<>:"|?*\u0000-\u001f]/;

function hasScheme(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value);
}

function schemeOf(value: string): string | null {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value);
  return match?.[1]?.toLowerCase() ?? null;
}

function isSafeSegment(segment: string): boolean {
  if (
    segment.length === 0 ||
    segment === "." ||
    segment === ".." ||
    segment.length > 255 ||
    INVALID_SEGMENT.test(segment) ||
    segment.endsWith(".") ||
    segment.endsWith(" ")
  ) {
    return false;
  }
  return true;
}

function decodeLocalPath(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Builds the document-scoped `cat-asset` URL served by the Rust backend. */
export function buildCatAssetUrl(
  docId: string,
  relPath: string,
  scope: "document" | "workspace" = "document",
): string {
  const encodedPath = relPath
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const route = scope === "workspace" ? "workspace" : "doc";
  return `http://cat-asset.localhost/${route}/${encodeURIComponent(docId)}/${encodedPath}`;
}

function workspaceBaseSegments(displayPath: string): string[] | null {
  const normalized = displayPath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || hasScheme(normalized)) return null;
  const segments = normalized.split("/").filter((segment) => segment.length > 0);
  if (segments.length === 0) return null;
  segments.pop();
  return segments;
}

type NormalizedLocalPath =
  | { ok: true; relPath: string }
  | { ok: false; reason: "outsideScope" | "invalid" };

function normalizeLocalPath(
  rawPath: string,
  context: MarkdownDocumentContext,
): NormalizedLocalPath {
  const decoded = decodeLocalPath(rawPath);
  if (decoded === null || decoded.length === 0) {
    return { ok: false, reason: "invalid" };
  }
  if (decoded.startsWith("/") || decoded.startsWith("\\") || hasScheme(decoded)) {
    return { ok: false, reason: "outsideScope" };
  }
  const normalized = decoded.replace(/\\/g, "/");
  const parts = normalized.split("/");
  if (context.kind === "workspace") {
    const base = workspaceBaseSegments(context.displayPath);
    if (!base) return { ok: false, reason: "invalid" };
    const stack = [...base];
    for (const part of parts) {
      if (part === "" || part === ".") continue;
      if (part === "..") {
        if (stack.length === 0) return { ok: false, reason: "outsideScope" };
        stack.pop();
        continue;
      }
      if (!isSafeSegment(part)) return { ok: false, reason: "invalid" };
      stack.push(part);
    }
    if (stack.length === 0) return { ok: false, reason: "outsideScope" };
    return { ok: true, relPath: stack.join("/") };
  }
  // External documents and untitled buffers resolve resources only relative
  // to their own directory / the workspace root; `..` is never allowed.
  const stack: string[] = [];
  for (const part of parts) {
    if (part === "" || part === ".") continue;
    if (part === "..") return { ok: false, reason: "outsideScope" };
    if (!isSafeSegment(part)) return { ok: false, reason: "invalid" };
    stack.push(part);
  }
  if (stack.length === 0) return { ok: false, reason: "invalid" };
  return { ok: true, relPath: stack.join("/") };
}

/** Resolves a Markdown image source against the active document safely. */
export function resolveMarkdownImage(
  rawSrc: string,
  context: MarkdownDocumentContext,
): ImageResolution {
  const src = rawSrc.trim();
  if (!src) return { status: "blocked", reason: "invalid" };
  if (/^data:/i.test(src)) {
    return SAFE_DATA_IMAGE.test(src)
      ? { status: "ok", src, local: false }
      : { status: "blocked", reason: "unsafe" };
  }
  if (src.startsWith("//")) return { status: "blocked", reason: "external" };
  const scheme = schemeOf(src);
  if (scheme) {
    if (scheme === "http" || scheme === "https") {
      return { status: "blocked", reason: "external" };
    }
    return { status: "blocked", reason: "unsafe" };
  }
  if (src.startsWith("/") || src.startsWith("\\")) {
    return { status: "blocked", reason: "outsideScope" };
  }
  const pathPart = src.split(/[?#]/, 1)[0] ?? "";
  if (!pathPart) return { status: "blocked", reason: "invalid" };
  const normalized = normalizeLocalPath(pathPart, context);
  if (!normalized.ok) return { status: "blocked", reason: normalized.reason };
  return {
    status: "ok",
    src: buildCatAssetUrl(
      context.docId,
      normalized.relPath,
      context.kind === "workspace" ? "workspace" : "document",
    ),
    local: true,
  };
}

function isValidExternalUrl(url: string): boolean {
  if (url.length === 0 || url.length > 2048 || url.trim() !== url) return false;
  if (/[\u0000-\u0020\u007f]/.test(url)) return false;
  const lower = url.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    const afterScheme = url.slice(url.indexOf("://") + 3);
    const hostEnd = afterScheme.search(/[/?#]/);
    const host = hostEnd < 0 ? afterScheme : afterScheme.slice(0, hostEnd);
    return host.length > 0 && !host.startsWith(".") && !host.includes("\\");
  }
  if (lower.startsWith("mailto:")) {
    const mailbox = url.slice("mailto:".length).split("?", 1)[0] ?? "";
    const at = mailbox.indexOf("@");
    return at > 0 && at < mailbox.length - 1 && mailbox.indexOf("@", at + 1) < 0;
  }
  return false;
}

/** Classifies and validates a Markdown link without side effects. */
export function resolveMarkdownLink(
  rawHref: string,
  context: MarkdownDocumentContext,
  options: ResolveLinkOptions,
): LinkResolution {
  const href = rawHref.trim();
  if (!href) return { kind: "blocked", reason: "empty", href: "" };
  if (href.startsWith("#")) {
    const decoded = decodeLocalPath(href.slice(1));
    if (!decoded || !decoded.trim()) {
      return { kind: "blocked", reason: "invalid", href };
    }
    const slug = slugifyHeading(decoded);
    return { kind: "anchor", slug, href: `#${slug}` };
  }
  if (href.startsWith("//")) {
    return { kind: "blocked", reason: "unsafeScheme", href };
  }
  const scheme = schemeOf(href);
  if (scheme) {
    if (scheme === "http" || scheme === "https" || scheme === "mailto") {
      return isValidExternalUrl(href)
        ? { kind: "external", url: href }
        : { kind: "blocked", reason: "invalid", href };
    }
    return { kind: "blocked", reason: "unsafeScheme", href };
  }
  const pathAndFragment = href.split("#", 2);
  const pathAndQuery = pathAndFragment[0] ?? "";
  if (pathAndQuery.startsWith("?")) {
    return { kind: "blocked", reason: "invalid", href };
  }
  const pathPart = pathAndQuery.split("?", 1)[0] ?? "";
  if (pathPart.length === 0) {
    return { kind: "blocked", reason: "invalid", href };
  }
  if (pathPart.startsWith("/") || pathPart.startsWith("\\")) {
    return { kind: "blocked", reason: "outsideScope", href };
  }
  if (context.kind !== "workspace") {
    return { kind: "blocked", reason: "notWorkspace", href };
  }
  const normalized = normalizeLocalPath(pathPart, context);
  if (!normalized.ok) {
    return { kind: "blocked", reason: normalized.reason, href };
  }
  if (!options.openLocalLinksInApp) {
    return { kind: "blocked", reason: "localDisabled", href };
  }
  return { kind: "workspace", relPath: normalized.relPath, href: normalized.relPath };
}
