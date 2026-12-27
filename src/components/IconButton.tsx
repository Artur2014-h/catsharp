import type { ButtonHTMLAttributes, ReactNode } from "react";

import { useTooltip } from "./Tooltip";

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "title" | "children"> & {
  /** Localized accessible name and hover tooltip for the action. */
  label: string;
  icon: ReactNode;
};

/**
 * Compact icon-only action button. The visible text is replaced by a glyph,
 * while the localized action name stays available through aria-label and the
 * shared custom tooltip (with a native title fallback outside TooltipProvider).
 */
export function IconButton({ label, icon, className, ...rest }: IconButtonProps) {
  const tooltip = useTooltip<HTMLButtonElement>(label);
  return (
    <button
      {...rest}
      {...tooltip.triggerProps}
      ref={tooltip.ref}
      type="button"
      className={`icon-button${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={tooltip.title}
    >
      {icon}
    </button>
  );
}
