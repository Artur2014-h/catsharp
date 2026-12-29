import type { ReactNode, SVGProps } from "react";

/**
 * Single internal icon set for cat#. Every glyph uses the same 16×16 grid,
 * 1.25px rounded stroke and `currentColor`, so compact action buttons stay
 * visually consistent in both themes without adding an icon dependency.
 */
export type IconProps = Omit<SVGProps<SVGSVGElement>, "viewBox" | "children">;

function IconBase({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function CatLogoIcon(props: IconProps) {
  return (
    <IconBase {...props} fill="currentColor" stroke="none">
      <path d="M2.5 2.2 5.9 4.1C6.6 3.9 7.3 3.8 8 3.8s1.4.1 2.1.3l3.4-1.9c.6-.2 1.1.3.9.9l-.8 3.8c.8 1 1.4 2.2 1.4 3.6 0 2.9-2.9 4.9-7 4.9s-7-2-7-4.9c0-1.4.6-2.6 1.4-3.6l-.8-3.8c-.2-.6.3-1.1.9-.9Z" />
    </IconBase>
  );
}

export function NewFileIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 1.5h5l3 3v9.5a.5.5 0 0 1-.5.5h-7.5a.5.5 0 0 1-.5-.5v-12a.5.5 0 0 1 .5-.5Z" />
      <path d="M9 1.5v3h3" />
      <path d="M8 7v4M6 9h4" />
    </IconBase>
  );
}

export function NewFolderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h6.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1Z" />
      <path d="M8 7v4M6 9h4" />
    </IconBase>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M13.2 8a5.2 5.2 0 1 1-1.55-3.7" />
      <path d="M13.3 2.6v3.2H10" />
    </IconBase>
  );
}

export function RenameIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.7 2.3a1.1 1.1 0 0 1 1.56 0l1.44 1.44a1.1 1.1 0 0 1 0 1.56l-7.3 7.3-3 .6.6-3Z" />
      <path d="M9.6 3.4l3 3" />
    </IconBase>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10.5 4.5V2.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2" />
      <rect x="5.5" y="4.5" width="8" height="9" rx="1" />
    </IconBase>
  );
}

export function MoveIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h6.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1Z" />
      <path d="M5 9.8h7M9.8 7.4 12.2 9.8 9.8 12.2" />
    </IconBase>
  );
}

export function DeleteIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 4.5h11" />
      <path d="M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5" />
      <path d="M4 4.5l.7 8.6a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9l.7-8.6" />
      <path d="M6.7 7v4.5M9.3 7v4.5" />
    </IconBase>
  );
}

export function CloseFolderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h6.5a1 1 0 0 1 1 1v3" />
      <path d="M1.5 4.5v8a1 1 0 0 0 1 1h6.5" />
      <path d="M11 10.5 14.5 14M14.5 10.5 11 14" />
    </IconBase>
  );
}

export function OpenFolderIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h6.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1Z" />
      <path d="M6.5 10.5 10.5 6.5M7.5 6.5h3v3" />
    </IconBase>
  );
}

export function OpenFileIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.5 2.5h-6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h6" />
      <path d="M8.5 8h6M12 5.5 14.5 8 12 10.5" />
    </IconBase>
  );
}

export function OpenIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M1.5 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5h4.5a1 1 0 0 1 1 1v1" />
      <path d="M1.5 4.5v8a1 1 0 0 0 1 1h9.6l2.2-6.5H4.1Z" />
    </IconBase>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </IconBase>
  );
}

export function ExplorerIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2 3.5a1 1 0 0 1 1-1h3l1.2 1.4h5.8a1 1 0 0 1 1 1v7.6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z" />
      <path d="M2 6.5h12" />
    </IconBase>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="6.8" cy="6.8" r="4.2" />
      <path d="M10 10l4 4" />
    </IconBase>
  );
}

export function TerminalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" />
      <path d="M4.2 6.2 6.8 8.2 4.2 10.2M8.2 10.4h3.4" />
    </IconBase>
  );
}

export function GitIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="4.5" cy="3.5" r="1.6" />
      <circle cx="4.5" cy="12.5" r="1.6" />
      <circle cx="11.5" cy="6" r="1.6" />
      <path d="M4.5 5.1v5.8M4.5 11c2.7 0 5-1.2 5-4.2" />
    </IconBase>
  );
}

export function DiffIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" />
      <path d="M8 2.8v10.4M3.9 6h1.9M4.85 5.05v1.9M10.3 6h2M10.3 10h2M3.9 10h1.9" />
    </IconBase>
  );
}

export function MarkdownIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="1.6" y="3.2" width="12.8" height="9.6" />
      <path d="M3.4 10.4V5.6l2 2.4 2-2.4v4.8M10 5.6v4.8M8.6 9l1.4 1.4L11.4 9" />
    </IconBase>
  );
}

export function OutlineIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 4h1M2.5 8h1M2.5 12h1M6 4h7.5M6 8h7.5M6 12h7.5" />
    </IconBase>
  );
}

