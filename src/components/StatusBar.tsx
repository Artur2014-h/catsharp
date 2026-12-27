import { useI18n } from "../i18n";

export type StatusBarProps = {
  version: string | null;
};

/** Bottom status bar. Shows only confirmed state available in Stage 2. */
export function StatusBar({ version }: StatusBarProps) {
  const { t } = useI18n();
  return (
    <footer className="status-bar" aria-label={t("status.ready")}>
      <span className="status-bar__item">{t("status.ready")}</span>
      <span className="status-bar__spacer" />
      {version ? (
        <span className="status-bar__item status-bar__version">
          {t("status.version", { version })}
        </span>
      ) : null}
    </footer>
  );
}
