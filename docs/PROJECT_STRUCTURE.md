# cat# — Структура проекта (плановая)

Исходный код создан и развивается по этапам Roadmap; на 2026-12-28 завершены Stage 1–5 и hotfix v0.3.1–v0.3.3/v0.4.1/v0.5.1/v0.5.2 (см. `PROGRESS.md`). Ниже — плановая структура; фактические имена файлов Stage 1–5 / hotfix: `crates/cat-core/src/{config,error,close,db,settings,session,window_state,path,winfs,files,process,formatters}.rs` (+ test-only `test_support.rs`), `src-tauri/src/{lib,state,window}.rs`, `src-tauri/src/commands/{mod,probe,settings,window,files,editor,session}.rs`, `src-tauri/icons/{icon.svg,icon.png,icon.ico}`, `src/services/{app,errors,settings,session,window,files,editor}.ts`, `src/stores/{settings.tsx,documents.tsx}`, `src/components/{AppShell,MenuBar,StatusBar,Toast,Modal,SidePanel,IconButton,Tooltip,icons,AnchoredPopup}.tsx`, `src/features/editor/{CodeMirrorEditor.tsx,documentDisplay.ts,layout.ts,languages.ts,completion.ts,editorExtensions.ts,EditorViewPool.ts,EditorWorkspace.tsx,search.ts,FindReplaceModal.tsx,splitSizing.ts}` (в hotfix v0.5.1 `searchPhrases.ts` удалён) + тесты редактора, `src/features/files/FileTree.tsx`, `src/features/session/{draftJournal,sessionLayout,useCloseHandshake,closeHandshake}.ts` + тесты, `src/features/settings/SettingsModal.tsx` (горизонтальные разделы с v0.5.2), `src/features/themes/*`, `src/i18n/{index.tsx,en.ts,ru.ts}`, `src/styles/{tokens,base,layout,components}.css` + `src/styles/styleTokens.test.ts`; dev-команда `verify:stage1` пока покрывает общий набор проверок. Отдельной панели `Toolbar` больше нет (удалена в v0.3.3).

```text
cat#/
├─ Cargo.toml                         # workspace: crates/cat-core, src-tauri; release-профиль
├─ rust-toolchain.toml                # фиксация stable-канала (после spike)
├─ package.json / package-lock.json
├─ index.html / vite.config.ts / tsconfig.json
├─ crates/
│  └─ cat-core/
│     ├─ Cargo.toml
│     └─ src/
│        ├─ lib.rs
│        ├─ error.rs                  # AppError, ErrorCode, ErrorKind
│        ├─ limits.rs                 # 4/32 МиБ, лимиты поиска/diff/вывода/журнала
│        ├─ path.rs                   # RelPath, LeafName, PathPolicy (лексическая валидация)
│        ├─ platform/windows_fs.rs    # WinFs: корневые/родительские handles, identity, open relative, rename, delete
│        ├─ process.rs                # ProcessRunner: args, Job Object, timeout/cancel, bounded capture
│        ├─ documents/                # реестр документов, grants, чтение/декодирование, stamp, save
│        ├─ files/                    # дерево, create/rename/copy/move/delete (recycle bin), stat
│        ├─ search.rs                 # параллельный обход, regex, батчи, отмена
│        ├─ git/                      # locate repo, porcelain-парсинг, ops, branches, history, blob diff sources
│        ├─ terminal/                 # PTY-сессия, shell-профили, batcher
│        ├─ formatters/               # discovery и адаптеры rustfmt/black/prettier
│        ├─ settings.rs               # schema, defaults, migrations, store, import/export
│        ├─ session.rs                # session store, drafts (snapshot+journal), restore/reconcile
│        ├─ sqlite/                   # Db wrapper, PRAGMA user_version migrations, online backup
│        ├─ backup.rs                 # .catbackup zip, staging, restore marker
│        ├─ diagnostics.rs
│        └─ updates.rs
├─ src-tauri/
│  ├─ Cargo.toml / build.rs / tauri.conf.json
│  ├─ capabilities/main.json
│  ├─ icons/
│  └─ src/
│     ├─ main.rs / lib.rs
│     ├─ app_state.rs                 # Db, Settings, PathPolicy, DocumentRegistry, PTY, SearchRegistry
│     ├─ commands/                    # app, files, documents, session, search, git, terminal, settings
│     ├─ dialogs.rs                   # native picker'ы только из Rust
│     ├─ protocol.rs                  # cat-asset handler (http://cat-asset.localhost)
│     ├─ events.rs                    # app:close-requested, close_ready, window lifecycle
│     ├─ logging.rs
│     └─ bindings.rs                  # specta/tauri-specta экспорт в src/bindings.ts
├─ src/
│  ├─ main.tsx / App.tsx
│  ├─ bindings.ts                     # генерируется; не редактируется вручную
│  ├─ services/                       # типизированные обёртки команд/каналов/событий
│  ├─ stores/                         # UI/session/editor metadata; без текстов документов
│  ├─ features/
│  │  ├─ editor/                      # EditorController(pane), extensions, languages, completions, keymaps
│  │  ├─ tabs/                        # панели вкладок, перенос вкладок между pane
│  │  ├─ files/                       # FileTree, операции
│  │  ├─ search/                      # поиск по проекту и по документу
│  │  ├─ git/                         # Git panel
│  │  ├─ terminal/                    # xterm, каналы
│  │  ├─ diff/                        # MergeView, scroll sync
│  │  ├─ markdown/                    # preview/sanitize/assets
│  │  ├─ settings/                    # SettingsModal (редактор настроек)
│  │  ├─ themes/                      # tokens.css, theme controller
│  │  ├─ session/                     # DraftJournal, sessionLayout, useCloseHandshake
│  │  ├─ diagnostics/ / updates/
│  ├─ components/                     # MenuBar, Toast, Modal, TreeRow, Icon
│  ├─ i18n/                           # ru.ts, en.ts, errors.ts, format.ts
│  ├─ hooks/
│  └─ styles/                         # tokens.css, base.css, layout.css + CSS Modules
├─ tests/                             # frontend unit/component тесты
├─ scripts/                           # check-versions, build-msi, build-portable, verify-build
└─ docs/
```

## Границы

- `cat-core` не использует типы Tauri. Потоковые сервисы предоставляют каналы (std/tokio mpsc или callback), `src-tauri` пересылает их в Tauri `Channel`.
- Документы/гранты/БД принадлежат backend. Frontend хранит только ID, метаданные, CM `EditorState` и UI-состояние.
- Все UI-фичи изолированы в `features/`; общие элементы — в `components/` и `hooks/`; сервисы — единственная точка IPC.
- Зависимости frontend: React, TypeScript, Vite, Zustand (или эквивалентный минимальный store), CodeMirror packages, `@codemirror/merge`, `@xterm/xterm`, `@xterm/addon-fit`, `react-markdown`, `remark-gfm`, `rehype-sanitize`, `@tauri-apps/api`. Без UI-фреймворка и без JS-плагинов Tauri.
- Зависимости Rust: `tauri` 2, `tauri-plugin-dialog` (только Rust API), `tauri-plugin-single-instance`, `serde`, `serde_json`, `thiserror`, `tracing`, `tracing-subscriber`, `rusqlite` (bundled), `regex`, `walkdir`, `portable-pty`, `trash`, `zip`, `sha2`, `semver`, HTTPS-клиент с rustls (`ureq`/`reqwest` — выбрать в spike), `uuid`, `windows`, `specta`/`tauri-specta`. Точные версии фиксируются в lock-файлах.
- Без собственных credentials-хранилищ, без плагинов `fs`/`shell`/`http`/`opener` на frontend, без `assetProtocol`.
- `src-tauri/build.rs` регистрирует `AppManifest::commands([...])`, чтобы app-команды не были доступны «по умолчанию все», а входили в capability явным allowlist.

## Формируемые артефакты

- `src/bindings.ts` — генерируется командой `npm run bindings` (экспорт specta) и проверяется `npm run check:bindings`.
- `drafts/`, `logs/`, `app.db`, `settings.json` создаются в `%LOCALAPPDATA%\<app identifier>` (см. DATABASE.md/CONFIGURATION.md), не в репозитории.
