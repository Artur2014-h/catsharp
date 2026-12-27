export const en = {
  "app.name": "cat#",
  "app.tagline": "Lightweight editor with minimalist IDE capabilities",

  "menu.aria": "Application menu",
  "menu.file": "File",
  "menu.file.new": "New",
  "menu.file.open": "Open…",
  "menu.file.save": "Save",
  "menu.view": "View",
  "menu.view.sidebar": "Sidebar",
  "menu.view.terminal": "Terminal",
  "menu.view.theme": "Theme",
  "menu.view.language": "Language",
  "menu.help": "Help",
  "menu.help.about": "About cat#",
  "menu.comingSoon": "Available in a later stage",

  "theme.system": "System",
  "theme.light": "Light",
  "theme.dark": "Dark",
  "language.system": "System",
  "language.ru": "Русский",
  "language.en": "English",

  "toolbar.aria": "Main toolbar",
  "toolbar.sidebar.show": "Show sidebar",
  "toolbar.sidebar.hide": "Hide sidebar",
  "toolbar.terminal.show": "Show terminal",
  "toolbar.terminal.hide": "Hide terminal",

  "sidebar.title": "Explorer",
  "sidebar.placeholder": "The file tree will be available in a future version.",

  "editor.title": "Editor",
  "editor.foundationNote": "Basic editor area. Tabs, files and language support arrive later.",

  "terminal.title": "Terminal",
  "terminal.placeholder": "The integrated terminal will be available in a future version.",

  "status.ready": "Ready",
  "status.version": "Version {version}",

  "about.title": "About cat#",
  "about.description": "A lightweight text editor with minimalist IDE capabilities.",
  "about.version": "Version {version}",
  "about.close": "Close",

  "common.close": "Close",
  "common.dismiss": "Dismiss",
  "toast.region": "Notifications",
  "toast.dismiss": "Dismiss notification",
  "toast.loadFailed": "Settings could not be loaded. Defaults are in use.",
  "toast.saveFailed": "Settings could not be saved. The change will not persist after restart.",
} as const;

export type MessageKey = keyof typeof en;
