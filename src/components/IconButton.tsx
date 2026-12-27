import type { ButtonHTMLAttributes, ReactNode } from "react";

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "title" | "children"> & {
  /** Localized accessible name and hover tooltip for the action. */
  label: string;
  icon: ReactNode;
};

/**
 * Compact icon-only action button. The visible text is replaced by a glyph,
 * while the localized action name stays available through aria-label/title.
 */
export function IconButton({ label, icon, className, ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      className={`icon-button${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={label}
    >
      {icon}
    </button>
  );
}
