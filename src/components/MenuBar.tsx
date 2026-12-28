import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import type { LanguagePreference, ThemePreference } from "../bindings";
import { useI18n, type MessageKey } from "../i18n";
import { useAnchoredPosition } from "./AnchoredPopup";
import { CatLogoIcon } from "./icons";

export type MenuBarProps = {
  sidebarVisible: boolean;
  terminalVisible: boolean;
  tabsVertical: boolean;
  theme: ThemePreference;
  language: LanguagePreference;
  onToggleSidebar: () => void;
  onToggleTerminal: () => void;
  onToggleTabsVertical: () => void;
  onThemeChange: (theme: ThemePreference) => void;
  onLanguageChange: (language: LanguagePreference) => void;
  onShowAbout: () => void;
  onNewFile: () => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  onSaveAsFile: () => void;
  onReloadFile: () => void;
  onCloseFile: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onFind: () => void;
  onReplace: () => void;
  onFormatDocument: () => void;
  onSplitRight: () => void;
  onSplitDown: () => void;
  onClosePane: () => void;
  onOpenSettings: () => void;
  onImportSettings: () => void;
  onExportSettings: () => void;
  canSave: boolean;
  canSaveAs: boolean;
  canReload: boolean;
  canClose: boolean;
  canEdit: boolean;
  canFind: boolean;
  canFormat: boolean;
  canSplit: boolean;
  canClosePane: boolean;
  version: string | null;
};

type MenuId = "file" | "edit" | "view" | "help";
const MENU_ORDER: MenuId[] = ["file", "edit", "view", "help"];
const THEMES: ThemePreference[] = ["system", "light", "dark"];
const LANGUAGES: LanguagePreference[] = ["system", "ru", "en"];

const MENU_LABEL_KEYS: Record<MenuId, MessageKey> = {
  file: "menu.file",
  edit: "menu.edit",
  view: "menu.view",
  help: "menu.help",
};

function MenuItemButton(props: {
  checked?: boolean;
  checkRole?: "menuitemradio" | "menuitemcheckbox";
  disabled?: boolean;
  title?: string;
  onSelect?: () => void;
  children: ReactNode;
}) {
  const { checked, checkRole, disabled, title, onSelect, children } = props;
  const isCheckable = checked !== undefined;
  const role = checkRole ?? (isCheckable ? "menuitemradio" : "menuitem");
  return (
    <button
      type="button"
      role={role}
      aria-checked={isCheckable ? checked : undefined}
      disabled={disabled}
      title={title}
      className="menu__item"
      onClick={onSelect}
    >
      <span className="menu__check" aria-hidden="true">
        {checked ? "✓" : ""}
      </span>
      <span className="menu__label">{children}</span>
    </button>
  );
}

/** Custom top menu bar (app-owned, themed and localized; no native menu). */
export function MenuBar(props: MenuBarProps) {
  const {
    sidebarVisible,
    terminalVisible,
    tabsVertical,
    theme,
    language,
    onToggleSidebar,
    onToggleTerminal,
    onToggleTabsVertical,
    onThemeChange,
    onLanguageChange,
    onShowAbout,
    onNewFile,
    onOpenFile,
    onSaveFile,
    onSaveAsFile,
    onReloadFile,
    onCloseFile,
    onUndo,
    onRedo,
    onFind,
    onReplace,
    onFormatDocument,
    onSplitRight,
    onSplitDown,
    onClosePane,
    onOpenSettings,
    onImportSettings,
    onExportSettings,
    canSave,
    canSaveAs,
    canReload,
    canClose,
    canEdit,
    canFind,
    canFormat,
    canSplit,
    canClosePane,
    version,
  } = props;
  const { t } = useI18n();
  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const buttonRefs = useRef<Partial<Record<MenuId, HTMLButtonElement | null>>>({});

  // The dropdown is positioned relative to the currently open trigger button.
  anchorRef.current = openMenu ? buttonRefs.current[openMenu] ?? null : null;
  const dropdownPosition = useAnchoredPosition({
    open: openMenu !== null,
    anchorRef,
    popoverRef: dropdownRef,
    anchorKey: openMenu,
  });

  const focusTopButton = useCallback((id: MenuId) => {
    buttonRefs.current[id]?.focus();
  }, []);

  const closeMenu = useCallback((returnFocusTo?: MenuId) => {
    setOpenMenu(null);
    if (returnFocusTo) focusTopButton(returnFocusTo);
  }, [focusTopButton]);

  useEffect(() => {
    if (!openMenu) return;
    const firstItem = dropdownRef.current?.querySelector<HTMLElement>(
      '[role^="menuitem"]:not([disabled])',
    );
    firstItem?.focus();

    const onPointerDown = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(openMenu);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [closeMenu, openMenu]);

  const runAndClose = useCallback(
    (action: () => void) => {
      const current = openMenu;
      closeMenu(current ?? undefined);
      action();
    },
    [closeMenu, openMenu],
  );

  const handleTopKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: MenuId) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpenMenu(id);
    } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const index = MENU_ORDER.indexOf(id);
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const next = MENU_ORDER[(index + delta + MENU_ORDER.length) % MENU_ORDER.length];
      if (next) {
        setOpenMenu(null);
        focusTopButton(next);
      }
    }
  };

  const handleDropdownKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Tab") {
      setOpenMenu(null);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      dropdownRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex = 0;
    if (event.key === "End") nextIndex = items.length - 1;
    else if (event.key === "ArrowDown") nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
    items[nextIndex]?.focus();
  };

  const topMenus = useMemo(
    () =>
      MENU_ORDER.map((id) => (
        <div className="menu" key={id}>
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={openMenu === id}
            className={`menubar__button${openMenu === id ? " menubar__button--open" : ""}`}
            ref={(element) => {
              buttonRefs.current[id] = element;
            }}
            onClick={() => setOpenMenu((current) => (current === id ? null : id))}
            onKeyDown={(event) => handleTopKeyDown(event, id)}
          >
            {t(MENU_LABEL_KEYS[id])}
          </button>
        </div>
      )),
    // `openMenu` and `t` are the only changing inputs for this small static list.
    [openMenu, t],
  );

  return (
    <div className="menubar" role="menubar" aria-label={t("menu.aria")} ref={barRef}>
      <span className="menubar__brand" aria-hidden="true">
        <CatLogoIcon className="menubar__brand-logo" />
        <span>{t("app.name")}</span>
      </span>
      {topMenus}

      {openMenu ? (
        <div
          className="menu__dropdown"
          role="menu"
          aria-label={t(MENU_LABEL_KEYS[openMenu])}
          ref={dropdownRef}
          style={dropdownPosition.style}
          data-placement={dropdownPosition.placement}
          onKeyDown={handleDropdownKeyDown}
        >
          {openMenu === "file" ? (
            <>
              <MenuItemButton onSelect={() => runAndClose(onNewFile)}>
                {t("menu.file.new")}
              </MenuItemButton>
              <MenuItemButton onSelect={() => runAndClose(onOpenFile)}>
                {t("menu.file.open")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <MenuItemButton
                disabled={!canSave}
                title={canSave ? t("menu.file.save") : t("menu.comingSoon")}
                onSelect={() => runAndClose(onSaveFile)}
              >
                {t("menu.file.save")}
              </MenuItemButton>
              <MenuItemButton
                disabled={!canSaveAs}
                onSelect={() => runAndClose(onSaveAsFile)}
              >
                {t("menu.file.saveAs")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <MenuItemButton onSelect={() => runAndClose(onImportSettings)}>
                {t("menu.file.importSettings")}
              </MenuItemButton>
              <MenuItemButton onSelect={() => runAndClose(onExportSettings)}>
                {t("menu.file.exportSettings")}
              </MenuItemButton>
              <MenuItemButton onSelect={() => runAndClose(onOpenSettings)}>
                {t("menu.file.settings")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <MenuItemButton
                disabled={!canReload}
                onSelect={() => runAndClose(onReloadFile)}
              >
                {t("menu.file.reload")}
              </MenuItemButton>
              <MenuItemButton
                disabled={!canClose}
                onSelect={() => runAndClose(onCloseFile)}
              >
                {t("menu.file.close")}
              </MenuItemButton>
            </>
          ) : null}

          {openMenu === "edit" ? (
            <>
              <MenuItemButton disabled={!canEdit} onSelect={() => runAndClose(onUndo)}>
                {t("menu.edit.undo")}
              </MenuItemButton>
              <MenuItemButton disabled={!canEdit} onSelect={() => runAndClose(onRedo)}>
                {t("menu.edit.redo")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <MenuItemButton disabled={!canFind} onSelect={() => runAndClose(onFind)}>
                {t("menu.edit.find")}
              </MenuItemButton>
              <MenuItemButton disabled={!canEdit} onSelect={() => runAndClose(onReplace)}>
                {t("menu.edit.replace")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <MenuItemButton disabled={!canFormat} onSelect={() => runAndClose(onFormatDocument)}>
                {t("menu.edit.format")}
              </MenuItemButton>
            </>
          ) : null}

          {openMenu === "view" ? (
            <>
              <MenuItemButton
                checked={sidebarVisible}
                checkRole="menuitemcheckbox"
                onSelect={() => runAndClose(onToggleSidebar)}
              >
                {t("menu.view.sidebar")}
              </MenuItemButton>
              <MenuItemButton
                checked={terminalVisible}
                checkRole="menuitemcheckbox"
                onSelect={() => runAndClose(onToggleTerminal)}
              >
                {t("menu.view.terminal")}
              </MenuItemButton>
              <MenuItemButton
                checked={tabsVertical}
                checkRole="menuitemcheckbox"
                onSelect={() => runAndClose(onToggleTabsVertical)}
              >
                {t("menu.view.verticalTabs")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <div className="menu__group-label">{t("menu.view.panes")}</div>
              <MenuItemButton disabled={!canSplit} onSelect={() => runAndClose(onSplitRight)}>
                {t("menu.view.splitRight")}
              </MenuItemButton>
              <MenuItemButton disabled={!canSplit} onSelect={() => runAndClose(onSplitDown)}>
                {t("menu.view.splitDown")}
              </MenuItemButton>
              <MenuItemButton disabled={!canClosePane} onSelect={() => runAndClose(onClosePane)}>
                {t("menu.view.closePane")}
              </MenuItemButton>
              <div className="menu__separator" role="separator" />
              <div className="menu__group-label">{t("menu.view.theme")}</div>
              {THEMES.map((option) => (
                <MenuItemButton
                  key={option}
                  checked={theme === option}
                  onSelect={() => runAndClose(() => onThemeChange(option))}
                >
                  {t(`theme.${option}`)}
                </MenuItemButton>
              ))}
              <div className="menu__separator" role="separator" />
              <div className="menu__group-label">{t("menu.view.language")}</div>
              {LANGUAGES.map((option) => (
                <MenuItemButton
                  key={option}
                  checked={language === option}
                  onSelect={() => runAndClose(() => onLanguageChange(option))}
                >
                  {t(`language.${option}`)}
                </MenuItemButton>
              ))}
            </>
          ) : null}

          {openMenu === "help" ? (
            <>
              <MenuItemButton onSelect={() => runAndClose(onShowAbout)}>
                {t("menu.help.about")}
              </MenuItemButton>
              {version ? (
                <>
                  <div className="menu__separator" role="separator" />
                  <div className="menu__info" role="presentation">
                    {t("status.version", { version })}
                  </div>
                </>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
