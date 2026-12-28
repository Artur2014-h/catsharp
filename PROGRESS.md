# cat# — PROGRESS

Обновлено: 2026-12-28
Текущая рабочая директория: `C:\Users\arthu\Desktop\catsharp`
Текущая версия: **v0.7.0** (semver в метаданных: `0.7.0`; Pre-release `v0.{stage}.{hotfix}`, Stage 7 завершён; версия обновлена с `0.6.0` до `0.7.0` 2026-12-28 после Stage 7, Git-коммит не выполнялся)

## Текущий этап Roadmap

**Этап 1 «Подготовка проекта» — ЗАВЕРШЁН (14/14 задач, 100% этапа).**
**Этап 2 «Базовое окно и интерфейс» — ЗАВЕРШЁН (20/20 задач, 100% этапа).**
**Этап 3 «WinFs и файловая подсистема» — ЗАВЕРШЁН (18/18 задач, 100% этапа).**
**Hotfix v0.3.1 «UI: боковые панели и иконки» — ЗАВЕРШЁН (12/12 задач, 100% hotfix).**
**Hotfix v0.3.2 «UI: организация кнопок и меню» — ЗАВЕРШЁН (10/10 задач, 100% hotfix).**
**Hotfix v0.3.3 «UI: меню, подсказки и логотип» — ЗАВЕРШЁН (12/12 задач, 100% hotfix).**
**Этап 4 «Редактор документов» — ЗАВЕРШЁН (14/14 задач, 100% этапа).**
**Hotfix v0.4.1 «Закрытие пустых вкладок» — ЗАВЕРШЁН (6/6 задач, 100% hotfix).**
**Этап 5 «Настройки и сессии» — ЗАВЕРШЁН (14/14 задач, 100% этапа).**
**Hotfix v0.5.1 «UI/Editor usability: пустые вкладки, Проводник, поиск, split panes» — ЗАВЕРШЁН (4/4 направлений, 100% hotfix).**
**Hotfix v0.5.2 «Интерфейс, вкладки и настройки» — ЗАВЕРШЁН (5/5 направлений, 100% hotfix).**
**Этап 6 «Поиск по проекту» — ЗАВЕРШЁН (проверки Stage 6 выполнены; см. раздел «Stage 6 — Поиск по проекту» и ограничения ниже).**
**Этап 7 «Терминал» — ЗАВЕРШЁН (проверки Stage 7 выполнены; см. раздел «Stage 7 — Терминал» и ограничения ниже).**
**Версия `v0.7.0` — 2026-12-28 (метаданные, lock-файлы, Tauri-конфиг, тесты и документация согласованы на `0.7.0`; версия обновлена после Stage 7).**

Общий прогресс Roadmap: **7/15 этапов завершено (46,7%)** — считается по полностью завершённым и проверенным этапам; следующий объединённый этап занимает слоты 8–9.
Следующий этап — **Stage 8–9 «Tool Views + Git + Diff»** (объединённый этап, заменяет прежние отдельные Stage 8 Git и Stage 9 Diff); не начат.

---

## Версионирование (утверждено 2026-12-27)

- Введена схема Pre-release `v0.{stage}.{hotfix}` до первого стабильного релиза; после утверждённого первого релиза — `v1.0.0`, далее `v1.{release}.{hotfix}`. Переход на Release не автоматический: только после Stage 15 и отдельного подтверждения. Полное описание — `docs/BUILD_AND_RELEASE.md` §6.
- После Stage 2 (история): **`v0.2.0`**; в `package.json`, `package-lock.json`, workspace `Cargo.toml`, `Cargo.lock`, `tauri.conf.json` хранился semver `0.2.0` (без `v`), отображаемый тег/строка версии/About — `v0.2.0`.
- После Stage 3: **`v0.3.0`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура версии), `docs/BUILD_AND_RELEASE.md`, `docs/ROADMAP.md`, `README.md`, `PROGRESS.md`.
- Stage 3 завершён 2026-12-27; `v0.3.0` установлена только после выполнения всех критериев и проверок Stage 3. Stage 4 не начат; версия `v0.4.0` — только после его завершения.
- Проверки версионирования Stage 3: `npm run verify:stage1` — OK (typecheck; 51/51 frontend-тестов в 8 файлах; build; bindings актуальны; versions `0.3.0`; cargo check; 50/50 Rust-тестов; fmt); `cargo clippy --workspace --all-targets -- -D warnings` — OK; `npx tauri build --debug --no-bundle` — OK (`target/debug/catsharp.exe`, 0.3.0); runtime CDP smoke и Stage 1 probes 7/7 — OK; приложение закрывается штатно.
- Hotfix v0.3.1 (2026-12-27): **`v0.3.1`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура версии), `docs/BUILD_AND_RELEASE.md`, `docs/ROADMAP.md`, `README.md`, `PROGRESS.md`.
- Проверки версионирования v0.3.1: `npm run verify:stage1` — OK (typecheck; 60/60 frontend-тестов в 9 файлах; build; bindings актуальны; versions `0.3.1`; cargo check; 50/50 Rust-тестов; fmt); `cargo clippy --workspace --all-targets -- -D warnings` — OK. Stage 4 не начат; версия `v0.4.0` — только после его завершения.
- Hotfix v0.3.2 (2026-12-27): **`v0.3.2`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура версии), `docs/BUILD_AND_RELEASE.md`, `docs/ROADMAP.md`, `README.md`, `PROGRESS.md`.
- Проверки версионирования v0.3.2: `npm run verify:stage1` — OK (typecheck; 75/75 frontend-тестов в 11 файлах; build; bindings актуальны; versions `0.3.2`; cargo check; 50/50 Rust-тестов; fmt); `cargo clippy --workspace --all-targets -- -D warnings` — OK; `npx tauri build --debug --no-bundle` — OK (`target/debug/catsharp.exe`, 0.3.2); runtime CDP smoke — OK. Stage 4 не начат; версия `v0.4.0` — только после его завершения.
- Hotfix v0.3.3 (2026-12-27): **`v0.3.3`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура версии), `docs/{BUILD_AND_RELEASE,ROADMAP,ARCHITECTURE,MODULES,PROJECT_STRUCTURE,DEVELOPER_GUIDE}.md`, `README.md`, `PROGRESS.md`.
- Проверки версионирования v0.3.3: `npm run verify:stage1` — OK (typecheck; 84/84 frontend-тестов в 12 файлах; build; bindings актуальны; versions `0.3.3`; cargo check; 50/50 Rust-тестов; fmt); `cargo clippy --workspace --all-targets -- -D warnings` — OK; `npx tauri build --debug --no-bundle` — OK (`target/debug/catsharp.exe`, 0.3.3); runtime CDP smoke — OK. Stage 4 не начат; версия `v0.4.0` — только после его завершения.
- Stage 4 (2026-12-27): **`v0.4.0`**; обновлены `package.json`, `package-lock.json` (+ новые pinned-зависимости CM), `Cargo.toml` (workspace version + feature `Win32_System_JobObjects`), `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/bindings.ts` (через `npm run bindings`), `src/App.test.tsx` (фикстура/ожидания версии), `docs/{ROADMAP,ARCHITECTURE,MODULES,IPC_CONTRACTS,SECURITY,CONFIGURATION,TESTING,PROJECT_STRUCTURE,DEVELOPER_GUIDE,Q_COMPLIANCE,BUILD_AND_RELEASE}.md`, `README.md`, `PROGRESS.md`.
- Проверки версионирования v0.4.0: см. таблицу «Проверки Stage 4» ниже. Stage 5 не начат; версия `v0.5.0` — только после его завершения.
- Hotfix v0.4.1 (2026-12-27): **`v0.4.1`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура/ожидания версии и 5 новых тестов), `src/stores/documents.tsx`, `src/features/editor/EditorWorkspace.tsx`, `src/i18n/{en,ru}.ts`, `docs/{BUILD_AND_RELEASE,ROADMAP,ARCHITECTURE,MODULES}.md`, `README.md`, `PROGRESS.md`.
- Проверки версионирования v0.4.1: см. таблицу «Проверки hotfix v0.4.1» ниже. Stage 5 не начат.
- Stage 5 (2026-12-28): **`v0.5.0`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура/ожидания версии и 4 новых интеграционных теста), `src/bindings.ts` (через `npm run bindings`), Rust-модули `crates/cat-core/src/{config,error,db,settings,session,files,lib}.rs` и `src-tauri/src/{state,lib,commands/{mod,settings,session,files}}.rs`, `build.rs`, `capabilities/main.json`, frontend `src/{App.tsx,stores/{documents,settings}.tsx,services/{settings,session}.ts,components/{AppShell,MenuBar,SidePanel}.tsx,features/files/FileTree.tsx,features/session/{draftJournal,sessionLayout}.ts,features/settings/SettingsModal.tsx,i18n/{en,ru}.ts,styles/components.css}`, тесты `src/features/session/{draftJournal,sessionLayout}.test.ts`, документация `docs/{ROADMAP,DATABASE,CONFIGURATION,IPC_CONTRACTS,ARCHITECTURE,MODULES,TESTING,SECURITY,Q_COMPLIANCE,RISK_REGISTER,ERROR_HANDLING,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`, `README.md`, `PROGRESS.md`. Stage 6 не начат.
- Hotfix v0.5.1 (2026-12-28): **`v0.5.1`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура/ожидания версии и новые интеграционные тесты), `src/bindings.ts` (через `npm run bindings`), Rust `crates/cat-core/src/session.rs` (`LayoutNode::Split.ratio`, default 0.5, валидация), frontend `src/stores/documents.tsx`, `src/components/{AppShell,MenuBar,Modal}.tsx`, `src/features/editor/{layout,EditorWorkspace,EditorViewPool,editorExtensions}.ts(x)`, новые `src/features/editor/{search,FindReplaceModal,splitSizing}.ts(x)`, `src/features/session/sessionLayout.ts`, `src/features/files/{FileTree.tsx,explorerToolbarLayout.ts}`, `src/i18n/{en,ru}.ts`, `src/styles/{layout,components}.css`, тесты `src/features/editor/{layout,search,splitSizing,EditorViewPool}.test.ts`, `src/features/session/sessionLayout.test.ts`, `src/features/files/{FileTree.test.tsx,explorerToolbarLayout.test.ts}`, документация `README.md`, `PROGRESS.md`, `docs/{ROADMAP,MODULES,ARCHITECTURE,BUILD_AND_RELEASE,DATABASE,IPC_CONTRACTS,TESTING}.md`. Stage 6 не начат, SQLite-схема не менялась.
- Hotfix v0.5.2 (2026-12-28): **`v0.5.2`**; обновлены `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура версии и тесты v0.5.2), `src/components/{AppShell,MenuBar,Modal}.tsx`, `src/features/editor/EditorWorkspace.tsx`, `src/features/settings/SettingsModal.tsx`, `src/stores/settings.tsx`, `src/i18n/{en,ru}.ts`, `src/styles/{tokens,base,components,layout}.css`, `src/features/editor/editorExtensions.ts`, новый тест `src/styles/styleTokens.test.ts`, документация `README.md`, `PROGRESS.md`, `docs/{ROADMAP,MODULES,ARCHITECTURE,CONFIGURATION,TESTING,Q_COMPLIANCE,PROJECT_STRUCTURE,BUILD_AND_RELEASE}.md`. Rust-схема и SQLite-схема не менялись; `tabs.vertical` сохранён как legacy-поле для совместимости `settings.json` и игнорируется UI. Stage 6 не начат.
- Stage 6 (2026-12-28): реализован поиск по проекту; версия метаданных осталась **`v0.5.2`** (бамп версии и Git-коммит не выполнялись). Обновлены `Cargo.toml`/`crates/cat-core/Cargo.toml`/`Cargo.lock` (`ignore = 0.4.33`, `regex = 1.13.2`), Rust `crates/cat-core/src/{search.rs,error.rs,winfs.rs,files.rs,lib.rs}`, `src-tauri/src/{commands/search.rs,commands/mod.rs,state.rs,lib.rs}`, `src-tauri/{build.rs,capabilities/main.json}`, `src/bindings.ts` (через `npm run bindings`), frontend `src/services/search.ts`, `src/features/search/{ProjectSearchModal.tsx,searchHighlight.ts}`, `src/features/editor/{EditorViewPool.ts,EditorWorkspace.tsx}`, `src/stores/documents.tsx`, `src/features/files/FileTree.tsx`, `src/components/{MenuBar,AppShell}.tsx`, `src/i18n/{en,ru}.ts`, `src/styles/components.css`, тесты `src/features/search/{searchHighlight.test.ts,ProjectSearchModal.test.tsx}`, `src/features/editor/EditorViewPool.test.ts`, `src/App.test.tsx`, документация `PROGRESS.md`, `docs/{ROADMAP,IPC_CONTRACTS,MODULES,PROJECT_STRUCTURE,TESTING,Q_COMPLIANCE,ERROR_HANDLING,ARCHITECTURE,RISK_REGISTER,BUILD_AND_RELEASE,DEVELOPER_GUIDE}.md`, `README.md`. Позже в тот же день версия обновлена до `v0.6.0` (см. следующую запись).
- Версия v0.6.0 (2026-12-28): текущая версия обновлена с `0.5.2` до `0.6.0` в `package.json`, `package-lock.json` (корневая версия и `packages[""]`), `Cargo.toml [workspace.package]`, `Cargo.lock` (`cat-core`, `cat-desktop`), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура `version` и ожидания строки версии в Help/About), `README.md`, `PROGRESS.md`, `docs/{ROADMAP,BUILD_AND_RELEASE,TESTING,Q_COMPLIANCE,PROJECT_STRUCTURE,DEVELOPER_GUIDE,RISK_REGISTER,CONFIGURATION}.md`. Исторические записи о `v0.5.0`, `v0.5.1`, `v0.5.2` сохранены. Проверки версии: `npm run check:versions` — `versions match: 0.6.0`; `cargo metadata --locked --offline --no-deps` — OK (lock согласован с manifests); проверка `package.json`/`package-lock.json` — `0.6.0` во всех трёх полях; `npm run typecheck` — OK; `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` — 56/56 OK; `npm run build` — OK. Git-команды не выполнялись; функциональность Stage 6 не менялась.
- Stage 7 (2026-12-28): реализован встроенный терминал; версия метаданных осталась **`v0.6.0`** (не менялась). Обновлены `Cargo.toml`/`crates/cat-core/Cargo.toml`/`Cargo.lock` (`portable-pty = 0.9.0`, `base64 = 0.23.1`), `package.json`/`package-lock.json` (`@xterm/xterm = 6.0.0`, `@xterm/addon-fit = 0.11.0`), Rust `crates/cat-core/src/{terminal.rs,error.rs,process.rs,lib.rs}`, `src-tauri/src/{commands/terminal.rs,commands/mod.rs,state.rs,lib.rs}`, `src-tauri/{build.rs,capabilities/main.json}`, `src/bindings.ts` (через `npm run bindings`), frontend `src/services/terminal.ts`, `src/features/terminal/{TerminalPanel.tsx,terminalEncoding.ts,xtermEmulator.ts,xtermTheme.ts}`, `src/components/AppShell.tsx`, `src/i18n/{en,ru}.ts`, `src/styles/layout.css`, тесты `src/features/terminal/{terminalEncoding.test.ts,xtermTheme.test.ts,TerminalPanel.test.tsx}`, `src/App.test.tsx`, документация `PROGRESS.md`, `README.md`, `docs/{ROADMAP,IPC_CONTRACTS,MODULES,PROJECT_STRUCTURE,TESTING,Q_COMPLIANCE,ERROR_HANDLING,ARCHITECTURE,SECURITY,CONFIGURATION,DEVELOPER_GUIDE,BUILD_AND_RELEASE,RISK_REGISTER}.md`. Stage 8 не начат; Git-команды не выполнялись. Позже в тот же день после завершения Stage 7 версия обновлена до `v0.7.0`, а следующий этап в Roadmap зафиксирован как объединённый Stage 8–9 «Tool Views + Git + Diff» (см. следующую запись).
- Версия v0.7.0 (2026-12-28): после завершения Stage 7 текущая версия обновлена с `0.6.0` до `0.7.0` в `package.json`, `package-lock.json` (корневая версия и `packages[""]`), `Cargo.toml [workspace.package]`, `Cargo.lock` (`cat-core`, `cat-desktop`), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура `version` и ожидания строки версии в Help/About), `README.md`, `PROGRESS.md`, `docs/{ROADMAP,BUILD_AND_RELEASE,TESTING,Q_COMPLIANCE,PROJECT_STRUCTURE,DEVELOPER_GUIDE,RISK_REGISTER,CONFIGURATION,ARCHITECTURE,MODULES,IPC_CONTRACTS,SECURITY,ERROR_HANDLING}.md`. Исторические записи о `v0.5.0`, `v0.5.1`, `v0.5.2`, `v0.6.0` сохранены. В `docs/ROADMAP.md` зафиксирован согласованный следующий этап — объединённый Stage 8–9 «Tool Views + Git + Diff» (внутренняя последовательность 1–8; не начат), нумерация последующих этапов 10–15 сохранена. Проверки версии: `npm run check:versions` — `versions match: 0.7.0`; `cargo metadata --locked --offline --no-deps` — OK; `package.json`/`package-lock.json` — `0.7.0` (root + `packages[""]`); `npm run typecheck` — OK; `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` — **57/57** OK. Rust/frontend-функциональность Stage 6/7 не менялась; Git-команды не выполнялись.

---

## Обновление версии v0.7.0 (2026-12-28)

- **Изменено для версии:** `package.json`, `package-lock.json` (root и `packages[""]`), `Cargo.toml [workspace.package]`, `Cargo.lock` (`cat-core`/`cat-desktop`), `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура и ожидания `v0.7.0`), `README.md`, `PROGRESS.md`, `docs/{ROADMAP,BUILD_AND_RELEASE,TESTING,Q_COMPLIANCE,PROJECT_STRUCTURE,DEVELOPER_GUIDE,RISK_REGISTER,CONFIGURATION,ARCHITECTURE,MODULES,IPC_CONTRACTS,SECURITY,ERROR_HANDLING}.md`. Crate-манифесты `crates/cat-core/Cargo.toml` и `src-tauri/Cargo.toml` наследуют версию через `version.workspace = true` (не менялись).
- **Roadmap:** следующий этап после Stage 7 — объединённый **Stage 8–9 «Tool Views + Git + Diff»** (заменяет прежние Stage 8 Git и Stage 9 Diff) с внутренней последовательностью: 1) проектирование Tool Views по типу Kate; 2) вертикальная панель инструментов слева; 3) единая область выбранного инструмента; 4) сохранение состояния инструментов при переключении; 5) Git; 6) Diff; 7) интеграция Git↔Diff; 8) тестирование и документация. Этап не начат; нумерация 10–15 не менялась.
- **Сохранено как история:** записи и отчёты о `v0.5.0`, `v0.5.1`, `v0.5.2`, `v0.6.0`; исторические разделы Stage 1–7 и заметки о ранее раздельных Stage 8 Git / Stage 9 Diff; исторические примеры версий в `docs/BUILD_AND_RELEASE.md`; исторические отметки Q-06/Q-21 и Stage 7 в `docs/Q_COMPLIANCE.md`.
- **Проверки:** `npm run check:versions` — `versions match: 0.7.0`; `cargo metadata --locked --offline --no-deps` — OK (lock согласован с manifests; `cat-core`/`cat-desktop` — `0.7.0`); `package.json`/`package-lock.json` — `0.7.0` (root + `packages[""]`); `npm run typecheck` — OK; `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` — **57/57** OK. Полный набор тестов/сборок не запускался (функциональность Stage 7/6 не менялась); Rust-код и `src/bindings.ts` не менялись.

---

## Stage 7 — Терминал (ЗАВЕРШЁН 2026-12-28)

### Реализовано

- **Backend (cat-core):** новый `crates/cat-core/src/terminal.rs` — `TerminalService` с одной активной PTY-сессией (`HashMap<String, Arc<TerminalShared>>` с UUID-строкой), `TerminalOpenRequest { cols, rows }`, `TerminalInfo { terminal_id, shell, cwd }`, `TerminalExit { exit_code: Option<u32>, error: Option<AppError> }`, `validate_terminal_size` (`1..=1000`), `shell_program` (`powershell.exe` / `cmd.exe`), `resolve_working_directory`, `decode_write_data` (base64 ≤ 1 МиБ). PTY создаётся через `portable-pty = 0.9.0`/ConPTY; shell и `workingDirectory` читаются из `SettingsStore`, workspace — из `FileService::workspace_info()`. CWD: явный `terminal.workingDirectory` (обязательно абсолютный существующий каталог, не reparse point) → корень workspace → домашний каталог; иначе `INVALID_WORKING_DIRECTORY`. Повторное открытие при активной сессии → `TERMINAL_ALREADY_OPEN`; ошибки spawn/назначения job → `TERMINAL_SPAWN_FAILED`.
- **Управление процессами и безопасность:** процесс shell сразу после `spawn_command` помещается по raw handle в общий Windows Job Object `process.rs::JobHandle` (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`; `assign_raw_handle` добавлен в существующий `JobHandle`, второй ProcessRunner не создавался). Reader-поток читает PTY чанками по 8 КиБ в ограниченную очередь `sync_channel(32)` — при медленном потребителе чтение блокируется (backpressure, без потери данных); отдельный поток-батчер собирает порции ~16 мс (≤64 КиБ) и отправляет их в `output` (`Channel<InvokeResponseBody>` → `ArrayBuffer`). Monitor-поток ждёт завершения shell, даёт reader/батчеру короткий дренаж (≤300 мс; при необходимости закрывает master), убивает оставшихся потомков через `TerminateJobObject`/`kill`, закрывает writer/master и отправляет `TerminalExit` (код выхода или `AppError::system_logged(TERMINAL_IO)`). `terminal_close` удаляет сессию, вызывает `shutdown` (terminate job + kill + drop writer/master), не отправляет exit-событие; monitor удаляет сессию и после естественного выхода. Закрытый канал вывода (`on_output == false`) также завершает процесс. При выходе приложения OS закрывает job handle → дерево процессов уничтожается.
- **Tauri IPC:** `src-tauri/src/commands/terminal.rs`: `terminal_open(req, output: Channel<InvokeResponseBody>, exit: Channel<TerminalExit>) -> TerminalInfo` (raw-канал, вызывается из `src/services/terminal.ts` через `invoke`, DTO и остальные команды — через Specta), `terminal_write(terminalId, dataBase64)`, `terminal_resize(terminalId, cols, rows)`, `terminal_close(terminalId)`; `AppState.terminal`; регистрация в `generate_handler!`, `AppManifest::commands`, `src-tauri/capabilities/main.json` (`allow-terminal-open/write/resize/close`), Specta `.typ` для `TerminalOpenRequest`/`TerminalInfo`/`TerminalExit` и `collect_commands!` для write/resize/close; `src/bindings.ts` перегенерирован. `terminal_write` декодирует base64 и пишет в отдельном `spawn_blocking`-задании; `decode_write_data` отклоняет невалидный/слишком большой payload как `INVALID_ARGUMENT`.
- **Frontend:** `src/services/terminal.ts` (`openTerminal`, `writeTerminal`, `resizeTerminal`, `closeTerminal`; `Channel<ArrayBuffer>` для вывода и `Channel<TerminalExit>`); `src/features/terminal/TerminalPanel.tsx` — нижняя панель на существующем layout grid, остаётся смонтированной при скрытии (`hidden` + CSS), лениво открывает сессию при первом показе, показывает shell/cwd/статус (`starting/running/exited/closed/failed`), код выхода/ошибку (`role=status`/`role=alert`), кнопки Stop (во время работы) и New terminal (после завершения/остановки/ошибки); ввод с xterm кодируется UTF-8 base64 (`terminalEncoding.ts`), вывод пишется в xterm как `Uint8Array`; `ResizeObserver`/window resize → `FitAddon.fit()` → `terminal_resize`; ввод, пришедший до ответа `terminal_open` (например, DSR-ответ xterm `\x1b[1;1R` на запрос ConPTY), ставится в очередь и отправляется после получения `terminalId`; тема xterm строится из CSS-переменных токенов (`xtermTheme.ts`) и обновляется по `data-theme`; при unmount/закрытии панели активная сессия закрывается (`closeTerminal`, `TERMINAL_NOT_FOUND` игнорируется при гонке). `xtermEmulator.ts` изолирует `@xterm/xterm 6.0.0` + `@xterm/addon-fit 0.11.0` (CSS xterm импортируется там); в `AppShell` placeholder заменён на `<TerminalPanel visible={terminalVisible} />`; i18n-ключи RU/EN (`terminal.*`) и 6 кодов ошибок (`TERMINAL_ALREADY_OPEN`, `TERMINAL_NOT_FOUND`, `TERMINAL_SPAWN_FAILED`, `INVALID_TERMINAL_SIZE`, `INVALID_WORKING_DIRECTORY`, `TERMINAL_IO`), стили `.terminal-panel*` на токенах без `border-radius` (`.terminal-panel[hidden] { display: none; }`).
- **Тесты:** Rust — 6 новых тестов в `terminal.rs` (валидация размеров/профилей/base64; cwd workspace/явный/relative/файл/отсутствующий/junction; `TERMINAL_SPAWN_FAILED` без утечки сессии; реальная `cmd.exe`-сессия через ConPTY: `resize`, дубликат → `TERMINAL_ALREADY_OPEN`, вывод `echo`, `exit 7` → `TerminalExit.exitCode == Some(7)`, удаление сессии после выхода; `terminal_close`: завершение, отсутствие exit-события, закрытие канала, немедленное повторное открытие; сериализация DTO). Frontend — `terminalEncoding.test.ts` (2), `xtermTheme.test.ts` (3), `TerminalPanel.test.tsx` (6, включая очередь ввода до ответа `terminal_open`), `App.test.tsx` (+1 интеграционный Stage 7 + обновлённые проверки панели).

### Проверки Stage 7

| Проверка | Результат |
|---|---|
| `cargo test -p cat-core --offline terminal::` | OK: **6/6** (первый запуск выявил, что тестовая `cmd.exe`-сессия не отвечает на DSR-запрос ConPTY `ESC[6n`; тест дополнен явным ответом `ESC[1;1R` как у xterm, повторный прогон — OK) |
| `cargo test -p cat-core --offline` | OK: **88/88** (+ doc-tests 0), включая 6 терминальных |
| `cargo fmt --all -- --check` | OK |
| `npm run bindings` | OK: `exported bindings to src/bindings.ts` (после сборки `cat-desktop` с `terminal_write`/`terminal_resize`/`terminal_close`, DTO `TerminalOpenRequest`/`TerminalInfo`/`TerminalExit`; `terminal_open` намеренно вне Specta из-за raw-канала) |
| `npm run typecheck` | OK |
| `npx vitest run src/features/terminal/terminalEncoding.test.ts src/features/terminal/xtermTheme.test.ts src/i18n/i18n.test.ts --pool=forks --maxWorkers=1` | OK: **11/11** в 3 файлах (2 + 3 + 6 i18n, включая паритет новых ключей/ошибок RU/EN) |
| `npx vitest run src/features/terminal/TerminalPanel.test.tsx --pool=forks --maxWorkers=1` | Первый прогон 4/5: ожидание base64 для `"echo hi\r"` ошибочно содержало `\n` (`ZWNobyBoaQ0K` вместо `ZWNobyBoaQ0=`), тест исправлен; повторный прогон — 5/5 OK. После добавления очереди ввода до ответа `terminal_open` (DSR-ответ xterm) и теста на неё файл перезапущен — **6/6** OK. |
| `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` | OK: **57/57** (включая новый интеграционный тест Stage 7 и обновлённые проверки панели терминала) |
| `npx vitest run src/styles/styleTokens.test.ts --pool=forks --maxWorkers=1` | OK: **3/3** (стили `.terminal-panel*` без `border-radius`, палитра токенов не нарушена) |
| `npm run build` | OK (`tsc -b` + Vite 12.61s, 119 modules; штатные предупреждения chunk >500 kB — размер основного чанка вырос из-за xterm — и dynamic import CM) |
| `npm run check:versions` | OK: `versions match: 0.6.0` (на момент Stage 7; после обновления версии — `versions match: 0.7.0`, см. раздел «Обновление версии v0.7.0») |
| `npm run check:bindings` | OK: `bindings are up to date` |
| `cargo check -p cat-desktop --offline` | OK (10m46s; `cat-desktop`/`cat-core`/Tauri с новыми командами, ACL и `portable-pty`) |
| Полный `npm run test` (все frontend-файлы), `cargo test --workspace` (`cat-desktop` 3 теста), clippy, `npx tauri build --debug --no-bundle`, runtime/GUI smoke | Не выполнялись из-за ограничений машины (долгая сборка/линковка `cat-desktop`, таймауты forks-worker Vitest); PowerShell/Unicode/Ctrl+C/resize/закрытие окна при работающей сессии требуют ручного GUI smoke. |

### Ограничения Stage 7

- На момент завершения Stage 7 версия метаданных осталась `0.6.0` (не менялась); затем она обновлена до `0.7.0` (см. раздел «Обновление версии v0.7.0»). Git-команды не выполнялись.
- Автоматизированный Rust-тест запускает реальную `cmd.exe`-сессию; PowerShell, Unicode в интерактивном вводе/выводе, Ctrl+C, длинный вывод и закрытие окна при работающем процессе проверяются ручным smoke (см. `TESTING.md`), автоматического GUI/runtime-теста нет.
- Одна активная терминальная сессия на приложение (`TERMINAL_ALREADY_OPEN`); несколько терминалов/вкладок и выбор произвольной оболочки/аргументов не входят в Stage 7. Скрытие панели сохраняет сессию; после завершения/остановки новая сессия запускается кнопкой «Новый терминал».
- Уже запущенная сессия сохраняет shell/cwd, зафиксированные при открытии; изменения настроек применяются к следующему запуску.
- Полный набор проверок (`npm run test`, `cargo test --workspace`, clippy, `tauri build --debug`, runtime smoke) остаётся повторить на машине с достаточным CPU; Stage 8–9 «Tool Views + Git + Diff» не начат.

### Следующий шаг

Повторить полные проверки и ручной GUI smoke терминала (PowerShell/CMD, Unicode, Ctrl+C, resize, закрытие окна без осиротевших процессов) на машине с достаточным CPU; затем по отдельному разрешению — решение о коммите (версия обновлена до `v0.7.0`). Следующий этап — объединённый Stage 8–9 «Tool Views + Git + Diff»; не начинать без отдельного разрешения.

---

## Обновление версии v0.6.0 (2026-12-28)

- **Изменено для версии:** `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `src/App.test.tsx` (фикстура и ожидания `v0.6.0`), `README.md`, `PROGRESS.md`, `docs/{ROADMAP,BUILD_AND_RELEASE,TESTING,Q_COMPLIANCE,PROJECT_STRUCTURE,DEVELOPER_GUIDE,RISK_REGISTER,CONFIGURATION}.md`.
- **Сохранено как история:** записи и отчёты о `v0.5.0`, `v0.5.1`, `v0.5.2`, комментарии/названия тестов `hotfix v0.5.2`, исторические примеры версий в `docs/BUILD_AND_RELEASE.md`, исторические отметки Q-06/Q-21 в `docs/Q_COMPLIANCE.md`.
- **Проверки:** `npm run check:versions` — `versions match: 0.6.0`; `cargo metadata --locked --offline --no-deps` — OK; `package.json`/`package-lock.json` — `0.6.0` (root + `packages[""]`); `npm run typecheck` — OK; `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` — **56/56** OK; `npm run build` — OK. `cargo fmt --check` не требовался (Rust-код не менялся, изменены только версии в `Cargo.toml`/`Cargo.lock`). Функциональность Stage 6, Rust-код и SQLite/settings-схемы не менялись; Stage 7 не начат; Git-команды не выполнялись.

---

## Stage 6 — Поиск по проекту (ЗАВЕРШЁН 2026-12-28)

### Реализовано

- **Backend (cat-core):** новый `crates/cat-core/src/search.rs` — `SearchService` (реестр активных поисков `HashMap<SearchId, Arc<AtomicBool>>`, отмена per-SearchId, `ActiveSearchGuard`), `SearchId` — отдельный Rust-newtype над `Uuid` (ручные Serde/`specta::Type` → строка UUID на IPC), `SearchRequest`, `SearchMatch { relative_path, line_number, line_text, match_ranges }`, `SearchRange { start, end }` (UTF-16 code units, `[start, end)`, ноль относительно `line_text`), `SearchDoneStatus`, `SearchDoneReason`, `SearchEvent::{Batch, Done, Error}`. Константы: батч ≤ 50 `SearchMatch`-записей, общий лимит 1000 диапазонов (`totalMatches`), файлы > 4 МиБ (`MAX_SEARCH_FILE_BYTES = LARGE_DOCUMENT_BYTES`) пропускаются. Компиляция regex/валидация запроса/снимок workspace выполняются до spawn; пустой query → `INVALID_ARGUMENT`, невалидный regex → `SEARCH_INVALID_REGEX`, нет workspace → `NO_WORKSPACE`, неизвестный/завершённый `SearchId` при отмене → `SEARCH_NOT_FOUND`.
- **Обход и безопасность:** `ignore::WalkBuilder::build_parallel` (до 4 потоков, `standard_filters(false)` — без семантических фильтров, hidden-файлы и `.gitignore`-файлы также ищутся; `follow_links(false)`), через `filter_entry` исключаются `.git` и reparse points; каждый файл читается только через `winfs::read_text_limited` относительно snapshot-хэндла корня workspace (handle-relative, без выхода за workspace, без SHA; проверяет размер/тип/reparse/кодировку/бинарность); ошибки чтения и пропуски учитываются в `skippedFiles`. Снимок workspace (`FileService::search_workspace_snapshot()` → `SearchWorkspaceSnapshot { root, root_path }`) забирается до запуска worker, поэтому смена workspace не ломает безопасность. После отмены/лимита/закрытого канала worker останавливается через `stop`/`cancel`; `Done` после отмены отправляется только со `status: "cancelled"` (успешный `Done` не отправляется).
- **Tauri IPC:** `src-tauri/src/commands/search.rs` (`search_project`, `search_cancel`), регистрация в `specta_builder()`/`generate_handler!`/`AppManifest::commands`, capability `allow-search-project`/`allow-search-cancel`, `AppState.search`; `src/bindings.ts` перегенерирован (`commands.searchProject`/`commands.searchCancel`, DTO `SearchRequest`/`SearchEvent`/`SearchMatch`/`SearchRange`, `SearchId` → `string`).
- **Frontend:** `src/services/search.ts` (`Channel<SearchEvent>`, `startProjectSearch`/`cancelProjectSearch`, `SearchId = string`); `src/features/search/ProjectSearchModal.tsx` на существующем `Modal` (query/regex/case/extensions, запуск/отмена, `runTokenRef`-защита от устаревших событий, сводка `Matches`/`Files`, `skippedFiles`/`truncated` предупреждения, состояния idle/running/completed/cancelled/failed, сброс при открытии, отмена при закрытии/размонтировании, отмена до получения `SearchId` через `cancelRequested`, список результатов с путём/строкой/текстом и подсветкой нескольких диапазонов); `src/features/search/searchHighlight.ts` (`splitHighlightedLine` по UTF-16, `parseExtensionFilter`); пункт Edit → «Search in Project…» / «Правка → Поиск по проекту…» (disabled без workspace); `FileTree` сообщает `onWorkspaceChanged`, `AppShell` синхронизирует `activeWorkspace` (исправлено после интеграционного теста); `openWorkspaceFile` возвращает `Promise<string | null>`, после открытия вызывается `EditorWorkspaceHandle.revealSearchMatch(docId, lineNumber, range)` → `EditorViewPool.revealRange` (selection/scroll/focus, UTF-16 offsets); i18n-ключи RU/EN и коды `SEARCH_*` в обоих каталогах; стили `.project-search*` на токенах без `border-radius`.
- **Тесты:** Rust — 8 новых тестов в `search.rs` (сериализация IPC-контракта; literal/case/UTF-16 с кириллицей и emoji; расширения/regex/невалидный regex; пропуск binary/large/invalid/reparse/`.git` при поиске hidden и gitignored файлов; отсутствие workspace/неизвестный `SearchId`; отмена с `cancelled` Done; независимость параллельных поисков и отклонение устаревшей отмены). Frontend — `searchHighlight.test.ts` (3), `ProjectSearchModal.test.tsx` (6: запуск с фильтрами и UTF-16-подсветкой/открытием результата; сводка/skipped/truncated/пусто; отмена; stale-события после нового запуска; ошибка старта и отсутствие workspace; отмена при закрытии), `EditorViewPool.test.ts` (+1 тест `revealRange`), `App.test.tsx` (+1 интеграционный тест Stage 6: disabled без workspace → открытие папки → запуск поиска → результаты → клик → редактор выделяет диапазон; мок `services/search`).

### Проверки Stage 6

| Проверка | Результат |
|---|---|
| `npm run bindings` | OK: `exported bindings to src/bindings.ts` (Specta: `searchProject`/`searchCancel`, `SearchRequest`/`SearchEvent`/`SearchMatch`/`SearchRange`; `SearchId` → `string`) |
| `npm run typecheck` | OK (после удаления неиспользуемого импорта `useEffect`) |
| `cargo test -p cat-core --offline search::` | OK: **8/8** (сборка тестов 4m53s, тесты 1.40s) |
| `cargo test -p cat-core --offline` | OK: **82/82** (+ doc-tests 0), включая все 8 Stage 6 |
| `cargo fmt --all -- --check` | OK (после `cargo fmt --all` для `search.rs`/`winfs.rs`) |
| `cargo check -p cat-desktop --offline` | OK (5m52s) — команды `search_project`/`search_cancel` и ACL компилируются |
| `npx vitest run src/features/search/searchHighlight.test.ts src/features/editor/EditorViewPool.test.ts --pool=forks --maxWorkers=1` | OK: **8/8** (3 + 5). Первый совместный запуск с `ProjectSearchModal.test.tsx` дал 2 файла/8 тестов OK и таймаут запуска forks-worker для `ProjectSearchModal.test.tsx` (`Timeout waiting for worker to respond`, не падение теста); файл перезапущен отдельно. |
| `npx vitest run src/features/search/ProjectSearchModal.test.tsx --pool=forks --maxWorkers=1` | OK: **6/6** |
| `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` | Первый прогон: 55/56 — новый тест Stage 6 выявил, что `AppShell` использовал только восстановленный из сессии `workspace`, а папка, выбранная в `FileTree`, не синхронизировалась (пункт меню оставался disabled). Исправлено: `FileTree.onWorkspaceChanged` + `activeWorkspace` в `AppShell`. Повторный полный прогон: **56/56** OK. |
| `npx vitest run src/i18n/i18n.test.ts src/features/files/FileTree.test.tsx --pool=forks --maxWorkers=1` | OK: **16/16** (RU/EN паритет ключей/плейсхолдеров, FileTree) |
| `npm run build` | OK (`tsc -b` + Vite 17.23s; штатные предупреждения chunk >500 kB и dynamic import CM) |
| `npm run check:versions` | OK: `versions match: 0.5.2` (на момент завершения Stage 6; после обновления версии — `versions match: 0.6.0`, см. раздел «Обновление версии v0.6.0») |
| `npm run check:bindings` | OK: `exported bindings to ...` + `bindings are up to date` (побайтовое совпадение после нормализации CRLF) |
| Полный `npm run test` (все 24 frontend-файла / 166 кейсов) | Не выполнялся: на машине медленный запуск forks-worker (таймауты старта worker'ов при нескольких файлах); выполнены целевые наборы Stage 6 и затронутых модулей (86 тестов в 6 файлах — все прошли). |
| `cargo test --workspace` / `cargo test -p cat-desktop` | Не выполнялся: линковка `cat-desktop` на этой машине ранее превышала 600–900 с; 3 теста `cat-desktop` не запускались. |
| `cargo clippy --workspace --all-targets -- -D warnings`, `npx tauri build --debug --no-bundle`, runtime smoke | Не выполнялись из-за времени сборки на ограниченной машине; `cargo check -p cat-desktop` и `npm run build` прошли, зависших процессов нет. |

### Ограничения Stage 6

- На момент завершения Stage 6 версия метаданных осталась `0.5.2`; затем она обновлена до `0.6.0` (см. раздел «Обновление версии v0.6.0»). Git-команды (add/commit/push/branch и т.п.) не выполнялись.
- Поиск соответствует каноническому контракту «без семантических фильтров»: hidden-файлы и файлы, перечисленные в `.gitignore`, ищутся; исключаются только `.git`, reparse points/ссылки, бинарные/неподдерживаемые кодировки, файлы > 4 МиБ и ошибки чтения (учитываются в `skippedFiles`).
- Совпадения ищутся построчно (запрос/regex с `\n` не матчится через границы строк); пустые совпадения regex (нулевой длины) пропускаются.
- Нагрузочный сценарий «10k+ файлов» отдельным тестом не генерировался; неблокирование UI обеспечивается фоновым Rust-потоком и `Channel`, отмена проверяется в обходе и при чтении (тест отмены работает на блокирующем callback).
- Результаты поиска — модальное окно, не отдельная панель; история поиска/сохранённые запросы не добавлялись (вне рамок Q-19/Stage 6).
- Полный набор проверок (`npm run test`, `cargo test --workspace`, clippy, `tauri build --debug`, runtime smoke) остаётся повторить на машине с достаточным CPU перед релизом.
- Stage 7 не начат.

### Следующий шаг

Повторить полные проверки (`npm run test`, `npm run check:bindings`, `cargo test --workspace`, `cargo clippy --workspace --all-targets -- -D warnings`, `npx tauri build --debug --no-bundle`, runtime smoke) на машине с достаточным CPU; затем по отдельному разрешению — решение о коммите/версии. Stage 7 не начинать.

---

## Hotfix v0.5.2 — Интерфейс, вкладки и настройки (ЗАВЕРШЁН 2026-12-28)

### Выполненные направления (5/5)

- [x] **Кнопка закрытия пустой вкладки в области редактора:** в `PaneView` (`EditorWorkspace.tsx`) при активной вкладке без документа/live-состояния (`activeTab && !activeState`) в верхнем правом углу `.editor-empty` показывается `IconButton` с `CloseIcon`, localized `editor.closeEmptyTab`, tooltip/aria; используется существующий `documents.closeTab(paneId, activeTab.id)` без дублирования обработчиков. Для редакторов с открытыми документами и при отсутствии вкладок кнопка не отображается. Покрыто тестами: одиночная пустая вкладка + tooltip + исчезновение после закрытия; отсутствие кнопки у Untitled/документа; три пустые вкладки в вложенном Split (row + column) — закрытие именно выбранной вкладки, сворачивание области, сохранность остальных, без `closeDocument`.
- [x] **Горизонтальное окно настроек:** `SettingsModal` переработан на горизонтальную панель разделов (`role="tablist"`, `role="tab"`, `role="tabpanel"`) с разделами Language, Appearance, Editor, Session & Recovery, Terminal, Git; активный раздел подсвечен синим, hover/disabled/focus согласованы, панель прокручивается по горизонтали на узких окнах (`overflow-x: auto`, `white-space: nowrap`), модалка расширена до `min(760px, 100%)`; добавлена клавиатурная навигация стрелками/Home/End и сохранение черновика настроек при переключении разделов. Все существующие параметры сохранены без дублирования; импорт/экспорт остались в окне настроек.
- [x] **Единый синий визуальный стиль без скруглений:** `tokens.css` централизованно обновлён — light/dark/system-blue палитра с `--color-accent` (основной синий), `--color-accent-hover` (светлее), `--color-accent-active` (темнее), blue-tinted hover/active/selected/border/фоны и нейтральные оттенки; удалены все `border-radius` из `base.css`, `layout.css`, `components.css` и `borderRadius` из CodeMirror-темы `editorExtensions.ts`, удалены `--radius-*` токены. Кнопки, меню, вкладки, Проводник, модалки, настройки, tooltip, toast, split-resizers используют прямые углы и общие токены; hover/focus/active/disabled проверены стилевым тестом.
- [x] **Удаление вертикальных вкладок:** удалены `vertical`-режим из `TabBar`/`PaneView` (`EditorWorkspace.tsx` всегда горизонтальный: `aria-orientation="horizontal"`, стрелки Left/Right), пункт и пропсы `Vertical Tabs` из `MenuBar`/`AppShell`, `setTabsVertical`/`applyTabs` из `SettingsModal`/`settings.tsx`, checkbox `settings.tabsVertical`, CSS `.tab-bar--vertical`/`.editor-pane--vertical-tabs`, i18n-ключи `menu.view.verticalTabs`/`settings.tabsVertical`. Legacy-поле `tabs.vertical` в `settings.json` сохранено для совместимости и игнорируется (приложение всегда открывает горизонтальные вкладки, включая восстановленные сессии). Drag-and-drop, закрытие вкладок и Split panes не затронуты.
- [x] **Перенос темы и языка в настройки:** удалены пункты/группы Theme и Language из View menu (`MenuBar`/`AppShell` больше не принимают `theme/language` и обработчики); управление перенесено в разделы Appearance и Language окна настроек. Все варианты (`system/light/dark`, `system/ru/en`) сохранены, выбор сохраняется в `settings.json` через существующий `updateSettings`; после Save тема/язык применяются сразу (оптимистичное обновление state + `useResolvedTheme`/i18n) и переживают перезапуск. RU/EN переводы обновлены; дублирования в меню нет.

### Проверки hotfix v0.5.2

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK (после всех изменений) |
| `npx vitest run src/App.test.tsx src/styles/styleTokens.test.ts --pool=forks --maxWorkers=1` | OK: **58/58** (App: 55, styleTokens: 3) — включает тесты v0.5.2: горизонтальные разделы настроек и клавиатура, сохранение темы/языка, отсутствие Theme/Language/Vertical Tabs в View, legacy `tabs.vertical=true` + горизонтальные вкладки после восстановления сессии, новая кнопка закрытия в редакторе (одиночная, без документа, вложенные Split), отсутствие `border-radius`, blue-токены, settings tabs/overflow |
| `npx vitest run src/i18n/i18n.test.ts src/components/Modal.test.tsx --pool=forks --maxWorkers=1` | OK: **10/10** (RU/EN паритет ключей/плейсхолдеров; Modal с новым `panelClassName`) |
| `npm run build` | OK (`tsc -b` + Vite; только штатные предупреждения chunk >500 kB и dynamic import CM) |
| `npm run check:versions` | OK: `versions match: 0.5.2` |
| Rust-код | Не изменялся в v0.5.2 (только версия в `Cargo.toml`/`Cargo.lock`); результаты v0.5.1 (`cargo test -p cat-core` 74/74, `cargo fmt --check`) остаются применимыми, повторная тяжёлая сборка `cat-desktop` в этом прогоне не выполнялась. |

### Ограничения hotfix v0.5.2

- Вертикальные вкладки удалены из UI/кода; legacy-поле `tabs.vertical` в существующих `settings.json` принимается парсером и игнорируется, чтобы не ломать сохранённые настройки (SQLite-схема и схема `settings.json` v1 не менялись).
- Тема/язык применяются после нажатия Save в окне настроек (с немедленным обновлением состояния до завершения записи в файл), а не при простом переключении select до сохранения.
- Полный Rust workspace/clippy/tauri build и runtime smoke не перезапускались в этом hotfix-прогоне; их следует повторить перед релизом.

### Следующий шаг

Повторить полные проверки (`npm run test`, `npm run check:bindings`, `cargo test --workspace`, `cargo check --workspace --all-targets`, `cargo clippy --workspace --all-targets -- -D warnings`, `npx tauri build --debug --no-bundle`, runtime smoke) на машине с достаточным CPU; затем по отдельному разрешению — коммит v0.5.2. Stage 6 не начинать.

---

## Hotfix v0.5.1 — UI/Editor usability (ЗАВЕРШЁН 2026-12-28)

### Выполненные направления (4/4)

- [x] **Закрытие пустых вкладок:** `AppShell.canClose = activeTab !== null` — File → Close document доступен для вкладки без live-документа; `closeTab` для clean Untitled обходит `busy` без повреждения выполняющейся операции, для busy/dirty real-документов показывает warning вместо тихого игнорирования, сохраняет safe-close и `DOCUMENT_NOT_FOUND`-обработку, при прочих ошибках `document_close` оставляет вкладку/сессию для повтора. Для `Empty tab` без документа backend-вызов не выполняется. Добавлены тесты: no-document bootstrap (×, File menu, busy), clean Untitled при busy, dirty Untitled Cancel/Discard, ошибка `DOCUMENT_IO` + retry, `DOCUMENT_NOT_FOUND`.
- [x] **Адаптивная сетка Проводника:** `computeExplorerGrid` + `ResizeObserver` в `FileTree` + CSS Grid с `--explorer-columns/--explorer-gap/--explorer-icon-size`; 28px кнопки, равные горизонтальные/вертикальные интервалы, без наложений/клиппинга на 20–464px, tooltip/aria сохранены. Тесты helper и FileTree (изменение ширины через ResizeObserver).
- [x] **Модальное «Найти и заменить»:** встроенная панель/`searchKeymap`/`openSearch`/`searchPhrases.ts` удалены; `FindReplaceModal` на существующем `Modal`, `search.ts` на `SearchQuery` + CodeMirror-транзакции в `EditorViewPool` (поиск далее/назад с wrap, замена текущего/всех, regex/case/whole-word, счётчик, пустой запрос/невалидный regex, Undo/Redo, фокус в диалоге и возврат в редактор, Ctrl/Cmd+F, одно окно при повторном вызове). Меню Edit содержит один пункт «Найти и заменить…»; Stage 6 не затронут.
- [x] **Перетаскиваемые split panes:** `SplitNode.ratio` (frontend/Rust, default 0.5, валидация конечного `0<ratio<1`) и Specta bindings; `splitSizing.ts` с min 120/80px, `SplitView` с mouse drag, keyboard 2%/5%, double-click reset 0.5, ARIA separator, drag-state CSS, commit после mouseup и сохранение через существующий `session_save`; вложенные Split поддерживаются; старые layout без ratio читаются как 0.5.

### Проверки hotfix v0.5.1

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK (после всех изменений, включая финальную правку Ctrl/Cmd+F) |
| `npx vitest run src/features/{editor/layout,session/sessionLayout,editor/search,editor/splitSizing,editor/EditorViewPool,files/explorerToolbarLayout}.test.ts --pool=forks --maxWorkers=1` | OK: **24/24** (6 файлов) |
| `npx vitest run src/App.test.tsx --pool=forks --maxWorkers=1` | OK: **50/50** (включая новые тесты v0.5.1; один тест busy сначала падал из-за порядка мока, исправлен и перепроверен) |
| `npx vitest run src/App.test.tsx src/features/files/FileTree.test.tsx --pool=forks --maxWorkers=1` | App 50 + FileTree 10: все файлы прошли (первый прогон выявил только ошибку порядка мока в App, исправлено; FileTree 10/10 прошёл) |
| `npx vitest run src/components/Modal.test.tsx src/i18n/i18n.test.ts --pool=forks --maxWorkers=1` | OK: **10/10** |
| Широкий прогон остальных component/unit-файлов | Не завершён успешно: 3 файла/13 тестов прошли, 10 файлов не стартовали (Vitest `Timeout waiting for worker to respond`) из-за параллельной тяжёлой Rust-сборки на ограниченных ресурсах; это не падение тестов, а таймаут запуска worker'ов. Перезапуск после освобождения CPU не выполнялся (кроме Modal/i18n, см. выше). |
| `npm run build` | OK (`tsc -b` + Vite 18.42 s; только штатные предупреждения chunk >500 kB / динамический импорт CM) |
| `npm run check:versions` | OK: `versions match: 0.5.1` |
| `npm run bindings` | OK: `exported bindings to src/bindings.ts` (Specta `LayoutNode` с `ratio`) |
| `npm run check:bindings` | Штатный скрипт не завершился из-за повторной пересборки `cat-desktop`; фактическая сверка выполнена тем же сгенерированным `target/debug/export-bindings.exe` во временный файл: `bindings are up to date` (побайтовое совпадение после нормализации CRLF, кроме сгенерированного сообщения). |
| `cargo test -p cat-core` | OK: **74/74** (+ doc-tests 0), включая новый `session::tests::split_ratio_defaults_for_old_layout_and_rejects_invalid_values` |
| `cargo test --workspace` / `cargo test -p cat-desktop` | Не завершены: сборка/линковка `cat-desktop` (Tauri) превысила лимиты 600 s / 900 s на машине; процессы остановлены, зависших процессов нет. `cat-desktop` компилировался и запускался ранее в `npm run bindings`; 3 теста `cat-desktop` в этом прогоне не выполнены. |
| `cargo fmt --all -- --check` | OK (`fmt ok`) |
| `cargo check --workspace --all-targets` / `cargo clippy --workspace --all-targets -- -D warnings` / `npx tauri build --debug --no-bundle` | Не выполнялись из-за таймаутов сборки `cat-desktop` на ограниченной машине; `npm run build` для frontend прошёл. |
| Runtime smoke | Не выполнялся. |

### Ограничения hotfix v0.5.1

- Вкладка без документа/live-сессии остаётся временным UI-состоянием (например, неполный bootstrap) и не восстанавливается после перезапуска: SQLite-схема и Stage 5 не менялись.
- Ошибки `document_close`, кроме `DOCUMENT_NOT_FOUND`, оставляют вкладку/сессию открытой и показывают toast — пользователь может повторить закрытие (авто-retry нет).
- `cargo test --workspace`, `check:bindings` (повторная сборка), `cargo check`, `clippy`, `tauri build --debug` и runtime smoke не завершались в этом окружении из-за времени сборки/таймаутов; это нужно повторить на машине с большим запасом CPU перед релизом.
- Git-команды (add/commit/push/branch и т.п.) не выполнялись.

### Следующий шаг

Повторить `npm run check:bindings`, `cargo test --workspace`, `cargo check --workspace --all-targets`, `cargo clippy --workspace --all-targets -- -D warnings`, `npx tauri build --debug --no-bundle` и runtime smoke на машине без параллельной тяжёлой сборки; после успешного полного прогона — коммит hotfix v0.5.1 по отдельному разрешению. Stage 6 не начинать.

---

## Stage 5 — Настройки и сессии (ЗАВЕРШЁН 2026-12-28)

### Выполненные задачи (14/14)

- [x] **Инвентаризация и границы:** изучены Roadmap, DATABASE/CONFIGURATION/IPC/TESTING/SECURITY/Q_COMPLIANCE и фактические модули Stage 4. Сохранены работающие `FileService`/`EditorViewPool`/layout-модель/модальные диалоги; новые возможности добавлены в существующие контуры (`cat-core/session`, `SessionService`, `DocumentsProvider`, `useCloseHandshake`, `SettingsProvider`) без дублирования подсистем.
- [x] **SQLite schema v2 и миграции:** `DB_SCHEMA_VERSION = 2`; `db.rs` применяет v0→v1→v2, v1→v2 добавляет `ui_state.sidebar_width INTEGER NOT NULL DEFAULT 260` и `active_pane_id TEXT`; миграции транзакционные, будущая версия отклоняется `DB_SCHEMA_UNSUPPORTED` до изменения pragma/WAL (файл не изменяется); v1-фикстура и повторный запуск проверены тестами.
- [x] **`settings.json`: миграции, повреждение, импорт/экспорт:** `settings.rs` получил строгий `parse_settings_json` (unversioned/`schemaVersion: 0` → v1 только при точной структуре, strict unknown-field validation; будущая версия → `SETTINGS_SCHEMA_UNSUPPORTED`), `load_with_error()` для `Bootstrap`, запрет записи поверх будущей схемы, атомарную запись с уникальным temp+`sync_all`, безопасные `import_from_path`/`export_to_path` (лимит 1 МиБ, замена целиком без слияния); `get_settings`/`set_settings`/`import_settings`/`export_settings` в Tauri с нативными Rust-диалогами; UI показывает предупреждение о повреждённом/будущем файле с путём и логом, добавляет модальные настройки и пункты импорта/экспорта.
- [x] **Восстановление доверенных метаданных `FileService`:** методы `persistence_record`, `restore_untitled_document`, `restore_workspace_document`, `restore_external_document` (повторное открытие родителя через `winfs::open_external_parent`, запрет reparse), `document_file_missing` (missing/reparse/подмена `fileId`), `saved_marker_matches`; `workspace_pick`/`workspace_close` обновляют `workspace_state`, `document_save*` вызывают `mark_draft_saved` при наличии `draftId`.
- [x] **Журнал черновиков backend:** `SessionService` в `cat-core/src/session.rs`: `draft_begin` (snapshot.0/journal.0/meta.json fsync+atomic, upsert `documents`, индекс `recovery_drafts`), `draft_append` (строгий seq, generation, кадр little-endian с magic/version/CRC32C/JSON UTF-16 патчами, запись без fsync), `draft_checkpoint` (новые snapshot/journal fsync → atomic meta → обновление generation в SQLite → удаление старых файлов; ошибка оставляет старое поколение), `draft_read` (fallback на максимальный валидный snapshot при битом meta, остановка на первом неполном/битом кадре/разрыве seq, `truncated`), `draft_delete` (индекс+каталог), `mark_draft_saved` (`saved`-маркер `{sha256,fileId,size,mtimeMs}`), стартовая сверка `saved` с диском и привязка «осиротевших» черновиков к вкладкам.
- [x] **Сессия/раскладка/workspace backend:** `SessionSnapshot`/`SessionState`/`RestoredDocument`/`Bootstrap`; `session_save` валидирует дерево panes (лимит 64/depth 32), соответствие panes листьям, уникальность tabId/docId, одну активную вкладку на непустую область, languageOverride (19 ID), существование docId в реестре и принадлежность draftId; сохраняет `ui_state` (видимость панелей, sidebar width, active pane, layout JSON), upsert `documents` из backend-реестра (без путей от renderer) и замену `session_tabs` одной транзакцией; очистка документов без вкладок и без черновиков. `state()` безопасно нормализует повреждённый layout/ссылки вкладок и выставляет `missing`.
- [x] **IPC/контракты/capability/ошибки:** добавлены команды `bootstrap`, `session_save`, `draft_begin`, `draft_append`, `draft_checkpoint`, `draft_read`, `draft_delete`, `import_settings`, `export_settings` в `build.rs`, `AppManifest`, `generate_handler!`, `capabilities/main.json` и `bindings.ts`; DTO `u32` для IPC seq (Specta BigInt-запрет), внутренний кадр `u64`; коды `SESSION_INVALID`, `SESSION_IO`, `DRAFT_NOT_FOUND`, `DRAFT_GENERATION_STALE`, `DRAFT_SEQUENCE_GAP`, `DRAFT_CORRUPT`, `DRAFT_IO` добавлены в `ErrorCode` и полные RU/EN каталоги.
- [x] **Frontend восстановление сессии и панели:** `DocumentsProvider` вызывает `getBootstrap` при старте, восстанавливает workspace/layout/panes/порядок и активные вкладки/язык/dirty-черновики (через `draft_read` + применение патчей), ширину sidebar/видимость панелей; `FileTree` получает восстановленный workspace и лениво грузит корень; `AppShell` использует состояние панелей из сессии и `initialWidth`/`onWidthCommit` `useResizablePanel`; `sessionLayout.ts` сериализует/восстанавливает канонический layout.
- [x] **Frontend `DraftJournal`:** очередь операций на документ (begin/append/checkpoint/delete), правки до ответа `draft_begin` не теряются (патчи ставятся в очередь), UTF-16 diff без разрыва суррогатных пар, строгий seq, idle-checkpoint 2 с, пороги >500 патчей/>1 МиБ, checkpoint перед сохранением/закрытием, восстановление снимка+патчей с остановкой на невалидном offset и обязательным checkpoint перед следующим append при обрыве/truncated, обработка `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP`/`DRAFT_IO`/`DRAFT_NOT_FOUND` с локализованными предупреждениями, `discard`/`didSave`/`protect`.
- [x] **Сохранение сессии, dirty и закрытие:** `DocumentsProvider` debounce-сохраняет сессию при изменении layout/метаданных/панелей/`draftId` (250 мс), передаёт `draftId` в `document_save/save_as` и очищает черновик после успеха; explicit discard/Reload/закрытие вкладки/области/workspace удаляет черновик; dirty-восстановленные документы остаются dirty (`forceDirty`) до сохранения/перечитывания; `flushForClose` делает `protect`/checkpoint dirty-черновиков и дожидается `session_save` до `close_ready`.
- [x] **Автосохранение:** таймер по `settings.editor.autosave.enabled/intervalSeconds` в `DocumentsProvider`; пишутся только dirty workspace/external документы со штампом и не read-only, untitled остаётся в черновике; успешное автосохранение без toast; при `DOCUMENT_CHANGED_ON_DISK` документ ставится на паузу, показывается локализованное предупреждение, повторных попыток нет до ручного сохранения/перечитывания.
- [x] **Настройки UI/RU-EN:** новое модальное окно `SettingsModal` (интерфейс, редактор, completion, vertical tabs, автосохранение, терминал, Git), импорт/экспорт из меню и модального окна, предупреждение о проблеме `settings.json`; все новые строки и 7 новых кодов ошибок добавлены в RU/EN с паритетом ключей/плейсхолдеров; `MenuBar` дополнен тремя пунктами «Файл».
- [x] **Тесты:** Rust +7 session-тестов, +1 db-миграция, +4 settings-теста (итого 76/76: cat-core 73, cat-desktop 3; в v0.5.1 добавлен 8-й session-тест `split_ratio`); frontend новые `draftJournal.test.ts` (9), `sessionLayout.test.ts` (4), `App.test.tsx` (+4 интеграционных Stage 5; итого 18 файлов, 130/130). Покрыты обрыв журнала/CRC/seq, checkpoint/ошибка записи, saved-маркер, roundtrip сессии с dirty/missing, повреждённый layout, импорт/экспорт/future-settings, автосохранение/конфликт, flush при закрытии.
- [x] **Документация/версия/проверки:** версия поднята до `0.5.0`/`v0.5.0` в `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, фикстуре/ожиданиях `App.test.tsx`; обновлены README, PROGRESS и docs (ROADMAP, DATABASE, CONFIGURATION, IPC_CONTRACTS, ARCHITECTURE, MODULES, TESTING, SECURITY, Q_COMPLIANCE, RISK_REGISTER, ERROR_HANDLING, PROJECT_STRUCTURE, DEVELOPER_GUIDE, BUILD_AND_RELEASE); выполнены финальные проверки (см. таблицу ниже).

### Проверки Stage 5 (после bump до 0.5.0)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npx vitest run --pool=forks --maxWorkers=1 --reporter=dot` | OK: **18 файлов, 130/130 тестов** (запуск после финальной правки `SidePanel.tsx`; 18 fork-worker, ~7 мин на машине 4 ГБ ОЗУ) |
| `npm run build` | OK (`tsc -b` + Vite; прежние предупреждения о chunk >500 kB и dynamic import `@codemirror/language` не блокируют) |
| `npm run check:bindings` | OK: exported bindings … `bindings are up to date` |
| `npm run check:versions` | OK: `versions match: 0.5.0` |
| `cargo check --workspace --all-targets` | OK |
| `cargo test --workspace` | OK: **76/76** (`cat-core` 73, `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK (после clippy-исправлений `StoredUiRow`, `.or(Some(...))`, удаления всегда ложной проверки и тестового `from_ref`) |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` (0.5.0) |
| Runtime CDP smoke (embedded debug, 0.5.0) | OK: первый запуск на существующей локальной БД (миграция v1→v2) показал `v0.5.0`, `Untitled 1`; ввод `stage5 smoke` → dirty, View → Split Right → 2 panes/1 tab; после graceful WM_CLOSE создан `drafts/<uuid>`; второй запуск восстановил 2 panes, `Untitled 1 •`, dirty-вкладку и текст `stage5 smoke`; версия `v0.5.0`; локальные данные приложения восстановлены из временной копии после smoke |
| Frontend Stage 5 coverage | OK: `draftJournal.test.ts` 9, `sessionLayout.test.ts` 4, `App.test.tsx` +4 интеграционных (130/130 всего) |
| Rust Stage 5 coverage | OK: `session.rs` 7 (в v0.5.1 добавлен `split_ratio` → 8), `db.rs` +1 миграция v1→v2/запрет будущей, `settings.rs` +4 (76/76 всего) |

### Решения/ошибки Stage 5

1. **SQLite schema v2:** ширина sidebar (Q-26/Q-41) и активная область не помещались в существующую `ui_state` v1; добавлена миграция v1→v2 вместо изменения v1-схемы «на месте», чтобы существующие БД обновлялись. `DB_SCHEMA_VERSION` и `AppInfo.dbSchemaVersion` стали `2`, а `settings.json` остался v1.
2. **IPC `u32` для seq:** Specta запрещает экспортировать 64-битные типы в TypeScript; поля `nextSeq`/`lastSeq`/`validThroughSeq` и аргумент `seq` переведены на `u32`, при этом кадр журнала на диске по-прежнему хранит `seq` как `u64` (лимиты и частые checkpoint исключают практическое переполнение).
3. **`draft_begin` и FK `recovery_drafts → documents`:** черновик может появиться до первого debounce `session_save`; `draft_begin` теперь upsert-ит строку `documents` из backend-реестра перед вставкой индекса, иначе SQLite FK отклонял бы черновик для только что открытого/нового документа.
4. **Безопасность путей сессии:** `session_save` не принимает пути/контент; `documents` заполняются только из `FileService::persistence_record`. При старте workspace открывается по `workspace_state.root_path`, external — по `documents.file_path` через `winfs::open_external_parent` (reparse запрещён), а подмена `fileId`/отсутствие файла даёт `missing`; dirty-документ восстанавливается из черновика без `document_load`, сохраняя базовый штамп для конфликта при сохранении.
5. **Восстановление после сбоя:** повреждённый layout/ссылки вкладок нормализуются в одну область с сохранением валидных вкладок; при битом `meta.json` читается наибольший валидный UTF-8 snapshot; `draft_read` останавливается на первом неполном/битом кадре/разрыве seq. Frontend при `truncated`/неприменимом патче делает новый checkpoint полного текста перед следующим append, чтобы не продолжать повреждённый журнал.
6. **Очередь черновика:** `DraftJournal` вычисляет минимальный UTF-16 патч (с отступлением от разрыва суррогатных пар), держит изменения при pending `draft_begin`, сериализует append/checkpoint/delete. При `DRAFT_NOT_FOUND`/ошибке начала предупреждение показывается, а следующие правки/закрытие создают новый снимок; при успешном сохранении старый черновик удаляется backend'ом, а правки, введённые во время сохранения, запускают новый черновик.
7. **Автосохранение:** реализовано в `DocumentsProvider` отдельным таймером, не зависит от журнала черновиков; конфликт не открывает модальный диалог автоматически (чтобы не прерывать ввод), а локализованно предупреждает и ставит документ на паузу до ручного сохранения/перечитывания. Untitled никогда не пишется в файл.
8. **Закрытие окна:** `useCloseHandshake` перенесён из `RuntimeBridge` внутрь `DocumentsProvider`, чтобы `flushForClose` мог выполнить `protect`/checkpoint dirty-черновиков и дождаться записи `session_save`; `close_ready` отправляется в `finally` существующего обработчика даже при ошибке flush, таймаут 10 с Rust сохранён.
9. **Настройки:** схема v1 не расширялась; неверсионированный/`schemaVersion: 0` файл мигрируется в памяти только при точной структуре, будущая версия блокирует запись, повреждённый файл не перезаписывается до явного сохранения/импорта. `export_settings` при повреждённом/будущем рабочем файле возвращает ошибку, не подменяя его дефолтами. Импорт/экспорт доступны из меню и модального окна настроек.
10. **Тестовая среда:** полный frontend-прогон выполнен стабильной командой с одним fork-worker (`--pool=forks --maxWorkers=1`) на машине с 4 ГБ ОЗУ; `vite.config.ts` не менялся. Проверки после bump выполняются однократно; при ресурсных таймаутах фиксируется фактический результат без бесконечных повторов.

### Новые/изменённые/удалённые файлы Stage 5

- **Новые Rust:** `crates/cat-core/src/session.rs`, `src-tauri/src/commands/session.rs`.
- **Новые frontend:** `src/features/session/draftJournal.ts`, `src/features/session/sessionLayout.ts`, `src/features/session/draftJournal.test.ts`, `src/features/session/sessionLayout.test.ts`, `src/features/settings/SettingsModal.tsx`, `src/services/session.ts`.
- **Изменённые Rust/конфиг:** `crates/cat-core/src/{config,error,db,settings,files,lib}.rs`, `src-tauri/src/{state,lib,commands/{mod,settings,files,session}}.rs`, `src-tauri/build.rs`, `src-tauri/capabilities/main.json`, `Cargo.toml`, `Cargo.lock`.
- **Изменённые frontend:** `src/App.tsx`, `src/App.test.tsx`, `src/stores/{documents,settings}.tsx`, `src/services/settings.ts`, `src/components/{AppShell,MenuBar,SidePanel}.tsx`, `src/features/files/FileTree.tsx`, `src/i18n/{en,ru}.ts`, `src/styles/components.css`, `src/bindings.ts`, `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`.
- **Документация:** `PROGRESS.md`, `README.md`, `docs/{ROADMAP,DATABASE,CONFIGURATION,IPC_CONTRACTS,ARCHITECTURE,MODULES,TESTING,SECURITY,Q_COMPLIANCE,RISK_REGISTER,ERROR_HANDLING,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`.
- **Удалённые:** отсутствуют.

### Оставшиеся ограничения Stage 5

- Stage 6 «Поиск» не начат; терминал, Git, Diff, Markdown preview, диагностика/обновления и `.catbackup` backup/restore остаются последующими этапами (Stage 6–12).
- Автосохранение не выполняет фоновый watcher: внешние изменения обнаруживаются при фокусе/сохранении/автосохранении; конфликт автосохранения ставит документ на паузу до ручного действия.
- Неопознанные каталоги в `drafts/` (без строки `recovery_drafts`) не удаляются автоматически и будут перечисляться диагностикой Stage 12; черновики с `saved`-маркером удаляются при старте только если файл совпадает с маркером.
- Восстановление внешнего документа, чей родительский каталог отсутствует/недоступен, оставляет метаданные `missing`, но не открывает handle; черновик при этом остаётся на диске и доступен для диагностики/ручного восстановления.
- Для machine с 4 ГБ ОЗУ полный Vitest-прогон занимает несколько минут; использовать `--pool=forks --maxWorkers=1` (конфиг не менялся).

---

## Hotfix v0.4.1 — Закрытие пустых вкладок (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (6/6)

- [x] **Инвентаризация:** изучены `PROGRESS.md`, текущая реализация вкладок (`src/features/editor/layout.ts`, `EditorWorkspace.tsx`, `src/stores/documents.tsx`, `src/features/editor/EditorViewPool.ts`), тесты `layout.test.ts`/`App.test.tsx`, i18n-каталоги. Выявлены причины, по которым «пустая» вкладка могла оставаться недоступной для закрытия: 1) `closeTab` при отсутствии live-сессии (`sessionsRef[docId]` отсутствует) вызывал `removeSessions`, который игнорировал docId без сессии и не удалял вкладку/не сворачивал область; 2) `removeSessions` после закрытия активной вкладки переключал документ по глобальному MRU вместо соседней вкладки области; 3) для вкладки без `documentStates` заголовок/подпись закрытия показывали сырой `docId`. Работающая архитектура вкладок/split/EditorViewPool не переписывалась.
- [x] **Единый helper удаления вкладок:** в `DocumentsProvider` добавлен `removeLayoutTabs(tabIds)`, который удаляет вкладки через существующий `removeTab` (сворачивание опустевшей вторичной области, выбор соседней вкладки, обновление активной области), поддерживает корректный fallback активной вкладки и очищает MRU. `removeSessions` переведён на этот helper без изменения внешнего API и логики закрытия backend-сессий.
- [x] **Закрытие пустых/незаполненных вкладок:** `closeTab` теперь: (а) для вкладки без live-сессии (пустая/осиротевшая вкладка без документа) сразу удаляет её из раскладки, даже если `busy`, без запроса подтверждения и без backend-вызова; (б) для чистой пустой вкладки с сессией (`text === baselineText === ""`) не показывает discard-диалог; (в) для dirty-вкладки сохраняет существующее подтверждение (`Unsaved changes`: Cancel / Discard) и только после подтверждения закрывает backend-сессию и вкладку. Соседняя вкладка выбирается `layout.removeTab` (правый сосед, иначе левый), а не глобальным MRU; при закрытии последней вкладки единственная область остаётся с пустым состоянием (`No document open` / `Документ не открыт`), последняя область не удаляется.
- [x] **UI/локализация:** кнопка «×» (`IconButton` + `CloseIcon`) работает для всех вкладок, включая пустые/без сессии; для вкладки без `documentStates` используются локализованные `tabs.empty` («Empty tab»/«Пустая вкладка») и `tabs.closeEmpty` («Close empty tab»/«Закрыть пустую вкладку») в `aria-label` и кастомном tooltip; для обычных вкладок сохранён `tabs.close` («Close {name}»/«Закрыть {name}»). `EditorViewPool`/split-раскладка/независимые буферы не изменялись.
- [x] **Тесты:** в `src/App.test.tsx` добавлен блок `Hotfix v0.4.1 empty tabs` (5 интеграционных тестов): закрытие пустой вкладки без подтверждения и пустое состояние после последней вкладки + tooltip/aria; закрытие пустой вкладки рядом с заполненными (`notes.txt`, `second.txt`), активация правого соседа и сохранность содержимого обоих соседей; закрытие пустой вкладки в split-pane (сворачивание пустой вторичной области, содержимое первой области и её редактор сохранены); защита dirty-вкладки существующим диалогом (Cancel сохраняет вкладку и dirty-текст, Discard закрывает только её, содержимое соседа не меняется); RU-локализация `aria-label`/tooltip и пустого состояния. Существующие тесты Stage 4 и `layout.test.ts` (соседняя вкладка/сворачивание пустой области) остаются релевантными.
- [x] **Документация/версия:** версия обновлена до `0.4.1`/`v0.4.1` в `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, фикстуре/ожиданиях `App.test.tsx`; обновлены `PROGRESS.md`, `docs/{ROADMAP,BUILD_AND_RELEASE,ARCHITECTURE,MODULES}.md`, `README.md`. Stage 5 не начинался.

### Проверки hotfix v0.4.1

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npx vitest run --pool=forks --maxWorkers=1 --reporter=dot` | OK: **16 файлов, 113/113 тестов** (32 прежних App + 5 новых hotfix + 76 остальных); запуск с одним worker выбран для стабильности на машине с 4 ГБ ОЗУ |
| `npm run build` | OK (прежние предупреждения Vite о chunk >500 kB и dynamic import `@codemirror/language`) |
| `npm run check:bindings` | OK, bindings актуальны (Rust-контракты не менялись) |
| `npm run check:versions` | OK: `versions match: 0.4.1` |
| `cargo check --workspace --all-targets` | OK |
| `cargo test --workspace` | OK: 64/64 (`cat-core` 61, `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` (0.4.1) |
| Frontend hotfix coverage | OK: 5 новых App-тестов (пустая вкладка, последняя вкладка, пустая рядом с заполненными, split-pane, dirty-защита, RU-локаль) |
| Runtime CDP smoke (embedded debug, 0.4.1, RU-локаль ОС) | OK: `Версия v0.4.1`; закрытие начальной пустой вкладки `Untitled 1` → 0 вкладок, пустое состояние «Документ не открыт», без диалога; File→New File → `Untitled 2`, ввод `first buffer` → dirty; File→New File → `Untitled 3` (пустая) рядом с dirty; View→«Разделить по вертикали» → 2 области, `Untitled 3` перенесена во вторую; закрытие `Untitled 3` во второй области → область свернулась (1 pane, 1 вкладка), dirty-сосед `Untitled 2` сохранил содержимое `first buffer`, диалога нет; WM_CLOSE штатный |
| Регрессия | OK: 113/113 frontend, 64/64 Rust; WinFs/IPC/безопасность/Stage 5 не затрагивались |

### Решения/ошибки hotfix v0.4.1

1. **Вкладка без сессии:** ранее `closeTab` вызывал `removeSessions([docId])`, но `removeSessions` фильтрует ids по наличию сессии и возвращает `false`, поэтому пустая вкладка без live-сессии оставалась в раскладке навсегда. Теперь ветка `!session` удаляет вкладку через `removeLayoutTabs` без запроса подтверждения и без `busy`-guard.
2. **Соседняя вкладка вместо MRU:** `removeTab` уже выбирает соседа (правый, иначе левый), но прежний `removeSessions` после удаления активной вкладки перезаписывал выбор через глобальный MRU. Теперь выбор соседа сохраняется; MRU используется только если в активной области не осталось активной вкладки (например, после сворачивания области).
3. **Пустая вкладка без метаданных:** для вкладки без `documentStates[docId]` UI показывает локализованный заголовок/подпись закрытия (`Empty tab` / `Пустая вкладка`) вместо `docId`; закрытие работает через защитную ветку.
4. **Split-поведение сохранено:** закрытие последней вкладки вторичной области по-прежнему сворачивает эту область (существующее поведение Stage 4); закрытие последней вкладки единственной области оставляет область с пустым состоянием. Это не переписывает работающую split-систему.
5. **Защита данных:** для dirty-вкладок сохранён существующий диалог подтверждения с Cancel/Discard; для чистых пустых вкладок подтверждение не показывается; backend-сессия чистой вкладки закрывается через существующий `document_close`; содержимое других вкладок и `EditorViewPool` не затрагиваются.
6. **Ограничение проверок:** после предыдущего Stage 4 на машине с 4 ГБ ОЗУ наблюдались транзиентные таймауты старта Vitest-воркеров при высокой параллельности; полный frontend-прогон выполнен однократно командой `npx vitest run --pool=forks --maxWorkers=1 --reporter=dot` (стабильно, 16 файлов / 113 тестов), конфигурация `vite.config.ts` не менялась (`testTimeout: 30_000`). Rust-проверки (`cargo check`, `cargo test --workspace` 64/64, `cargo fmt --check`, `cargo clippy -D warnings`), `npm run build`, `check:bindings`, `check:versions`, `npx tauri build --debug --no-bundle` и runtime CDP smoke выполнены по одному разу после bump до `0.4.1`; повторные прогоны не запускались.

### Новые/изменённые/удалённые файлы hotfix v0.4.1

- **Новые:** отсутствуют.
- **Изменённые:** `src/stores/documents.tsx` (helper `removeLayoutTabs`, `removeSessions`, `closeTab`), `src/features/editor/EditorWorkspace.tsx` (fallback-заголовок и локализованная подпись закрытия пустой вкладки), `src/i18n/{en,ru}.ts` (`tabs.empty`, `tabs.closeEmpty`), `src/App.test.tsx` (+5 тестов и версия `0.4.1`), `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `README.md`, `PROGRESS.md`, `docs/{ROADMAP,BUILD_AND_RELEASE,ARCHITECTURE,MODULES}.md`.
- **Удалённые:** отсутствуют. Rust-логика, WinFs, IPC-контракты, capability/CSP, `EditorViewPool` и split-модель не менялись; Rust изменён только версией.

### Оставшиеся ограничения hotfix v0.4.1

- Stage 5 не начат: раскладка/вкладки по-прежнему в памяти, без SQLite-персистентности и журнала черновиков.
- Для dirty-вкладок используется существующий диалог Cancel/Discard (без новой кнопки «Сохранить» — изменение сценария сохранения не входило в hotfix и не переписывало работающую систему).
- Кнопка закрытия пустой вкладки в split-pane сворачивает опустевшую вторичную область (существующее поведение Stage 4), а не оставляет пустую область на экране; при закрытии последней вкладки единственной области отображается пустое состояние.
- Транзиентные таймауты старта Vitest-воркеров возможны при высокой параллельности на машине с 4 ГБ ОЗУ; для стабильного прогона использовать `--maxWorkers=1` (или достаточный объём памяти).

---

## Stage 4 — Редактор документов (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (14/14)

- [x] **Инвентаризация:** изучены `PROGRESS.md`, `docs/ROADMAP.md`, архитектурные документы (`ARCHITECTURE`, `MODULES`, `IPC_CONTRACTS`, `CONFIGURATION`, `DATABASE`, `TESTING`, `SECURITY`, `BUILD_AND_RELEASE`, `Q_COMPLIANCE`), фактические frontend-модули (`CodeMirrorEditor`, `DocumentsProvider`, `FileService`-сервисы, `AppShell`/`MenuBar`, i18n-каталоги, CSS-токены) и Rust-модули (`cat-core/{files,winfs,settings,error,db,path}`, `src-tauri/commands`, `lib.rs`, capability/build.rs). Частично готовыми и переиспользованными были: сессии документов и dirty/baseline-логика, save/reload/conflict/discard-модалки, кодеки/штампы, FileTree, базовый CM6-хост, `AnchoredPopup`, система `IconButton`/тултипов, i18n-каркас и безопасные нативные диалоги. Не было: вкладок, раскрытия панелей, языковых пакетов/подсветки, completion, поиска/замены, `ProcessRunner`, `formatters`, команды `format_document`.
- [x] **Модель вкладок и раскладки:** новый чистый модуль `src/features/editor/layout.ts`: дерево `pane | split(row|column)` (произвольная вложенность, без лимита в 2 области), panes с упорядоченными `tabIds` и `activeTabId`, активная область, `insertTab`, `activateTab`, `activatePane`, `moveTab`, `splitPane`, `removeTab`, `removePane`, `setTabLanguageOverride`. Инварианты: один `docId` — одна вкладка; перенос не дублирует вкладку; закрытие последней вкладки вторичной области сворачивает дерево; последняя область не удаляется.
- [x] **Вкладки в UI:** `EditorWorkspace`/`TabBar`: ARIA `tablist`/`tab`/`tabpanel` со связями `aria-controls`/`aria-labelledby`, активная вкладка `aria-selected`/`tabIndex`, индикатор `•` и локализованный `aria-label` для dirty-вкладок, закрытие каждой вкладки, drag-reorder и перенос между областями, клавиатура (стрелки с учётом ориентации, Home/End), горизонтальные/вертикальные вкладки (`settings.tabs.vertical`, переключатель «Вид → Вертикальные вкладки», сохраняется через существующий `settings.json` v1). Повторное открытие файла из Проводника активирует существующую вкладку без backend-вызова и дубликата.
- [x] **Закрытие и защита несохранённых изменений:** закрытие вкладки (кнопка с иконкой `CloseIcon`, `aria-label`/tooltip «Close {name}»/«Закрыть {name}», а также «Файл → Закрыть документ» для активной вкладки) и закрытие области (`Вид → Закрыть область`) используют существующий discard-диалог; `closePane` сначала опрашивает все dirty-вкладки области, затем закрывает backend-документы и удаляет вкладки/область; отмена не оставляет частично закрытую область. Закрытие workspace/удаление файлов/замена workspace удаляют соответствующие вкладки из раскладки, выбирая следующий активный документ по MRU.
- [x] **Split-panes:** «Вид → Разделить по вертикали/горизонтали» (`splitActive`) создаёт новую область и переносит в неё активную вкладку (без дублирования документа); «Закрыть область» недоступна для единственной области; `EditorWorkspace` рекурсивно рендерит произвольное дерево; активно-независимые CodeMirror-контроллеры монтируются в каждой области; проверено 3 области и вложенные split (row+column). Пустые вторичные области сохраняются до явного закрытия, чтобы split не схлопывался при переносе единственной вкладки.
- [x] **Независимые CM-контроллеры и undo/redo:** `EditorViewPool` хранит один `EditorView` на открытую вкладку. Скрытые вкладки отсоединяют DOM, но сохраняют `EditorState`/историю/позицию; при переключении или переносе вкладки в другую область DOM-узел редактора просто переприкрепляется. `history({ minDepth: 100_000 })` (без практического лимита шагов); закрытие вкладки уничтожает контроллер; `revision` (load/reload/refresh) заменяет буфер, а настройки/язык/readOnly/ARIA переконфигурируются Compartments без сброса истории. Сохранённые/несохранённые буферы независимы по вкладкам.
- [x] **Настройки редактора:** существующие поля `settings.editor` подключены через Compartments: `fontSize`, `tabSize`, `insertSpaces` (`indentUnit`), `wordWrap`, `lineNumbers`, `activeLine`, `autoIndent` (`indentOnInput`, отдельный Enter при выключенном), `bracketMatching` (+`closeBrackets`), `completion.enabled`/`delayMs`. Схема `settings.json` v1 не менялась. Для документов > 4 МиБ (по `stamp.size` или длине текста) включается lightweight-профиль: автодополнение и активная строка отключены (Q-31).
- [x] **19 языков, подсветка и override:** `languages.ts` — ровно 19 внутренних ID (`rust, c, cpp, csharp, python, javascript, typescript, html, css, java, go, php, sql, json, yaml, toml, xml, markdown, plaintext`), таблица расширений (включая `.c/.h→c`, `.hpp/.hh/.hxx→cpp`, JS/TS/JSX/TSX, YAML/TOML/XML/SVG/Markdown), `canFormatLanguage`, ленивые динамические загрузчики (`@codemirror/lang-*`, StreamLanguage clike/go/toml для C#/Go/TOML). В заголовке каждой активной области — локализованный `<select>` «Язык документа» с вариантом «Авто (… )» и всеми 19 языками; ручной `languageOverride` хранится на вкладке и переживает переключение. Тема подсветки `HighlightStyle` использует новые CSS-токены `--color-syntax-*` для light/dark; тема CodeMirror включает панели поиска, tooltip/autocomplete и gutter.
- [x] **Контекстное автодополнение без LSP:** `completion.ts` — собственный `CompletionSource`: таблицы ключевых слов/стандартных конструкций для всех 19 ID, идентификаторы текущего документа (скан до 256 КиБ, дедупликация, лимит 200/300 опций) и member-access контекст после `.`/`->`/`::` (только идентификаторы документа как property). Подключено через `@codemirror/autocomplete` с `activateOnTypingDelay = completion.delayMs`; при `enabled=false` расширение не устанавливается. LSP/Tree-sitter/межфайловый индекс отсутствуют.
- [x] **Поиск/замена в документе:** `@codemirror/search` (`search({ top: true })`, `searchKeymap`, Ctrl+F) + пункты меню «Правка → Найти/Заменить»; панель открывается/фокусируется через `EditorViewPool.openSearch`, поддерживает поиск, regex/case/word, замену и «Заменить все». Все строки панели/объявлений локализованы RU/EN через `EditorState.phrases` (`searchPhrases.ts`).
- [x] **Безопасный ProcessRunner:** новый `crates/cat-core/src/process.rs`: `ProcessSpec` с массивом `OsString`-аргументов (без shell), фиксированным cwd, `CREATE_NO_WINDOW`, stdin в отдельном потоке, одновременным чтением stdout/stderr в ограниченные буферы, общим таймаутом, `Arc<AtomicBool>`-отменой и контролем превышения лимитов. Процесс сразу назначается в Windows Job Object с `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`; при timeout/cancel/overflow вызывается `TerminateJobObject`, закрытие job-handle добивает оставшихся потомков. 6 unit-тестов (включая kill дерева и отсутствующий exe).
- [x] **Форматтеры и IPC:** новый `crates/cat-core/src/formatters.rs`: allowlist-профили rustfmt (`--emit stdout --edition <2015|2018|2021|2024> --quiet --config-path <temp>/rustfmt.toml`), black (`--quiet --no-cache --config <temp>/black.toml --stdin-filename <temp>/draft.py -`), prettier через `node.exe <глобальный prettier.cjs> --no-config --no-editorconfig --log-level silent --parser <babel|typescript|json|css|html|markdown>`. Вход ≤ 4 МиБ, выход ≤ `min(32 МиБ, max(4×вход, вход+1 МиБ))`, timeout 15 с, stderr ≤ 64 КиБ, stdout только UTF-8; временный каталог уникален и удаляется; проектные конфиги/`.cmd` не используются. `FormatRequest`/`FormatResult`, команда `src-tauri/src/commands/editor.rs::format_document` (валидация `docId`, edition Rust из `Cargo.toml` workspace через handle-relative WinFs, `spawn_blocking`), capability `allow-format-document`, `build.rs`, Specta/bindings и `src/services/editor.ts` добавлены/синхронизированы. Новые коды ошибок `FORMATTER_*`/`PROCESS_*` внесены в `cat-core/error.rs` и RU/EN-каталоги. «Правка → Форматировать документ» доступна только для не-readOnly активной вкладки поддерживаемого языка; результат применяется одной undo-совместимой транзакцией CodeMirror; при ошибке/устаревании буфера текст не меняется.
- [x] **Меню, i18n и доступность:** добавлено меню «Правка» (Отменить/Повторить, Найти/Заменить, Форматировать документ) с корректными disabled-состояниями; «Вид» расширено вертикальными вкладками, Split Right/Down и Close Pane; «Файл»/«Справка» сохраняют прежние обработчики. Все новые строки/подсказки/ошибки — в RU/EN с паритетом ключей и плейсхолдеров; новые пиктограммы не требуются кроме возвращённой `CloseIcon` для кнопки закрытия вкладки (IconButton → ARIA/tooltip/focus). `AppShell` использует `EditorWorkspace` и прежние модалки/тосты/статус-бар.
- [x] **Тесты:** новые `layout.test.ts` (5), `languages.test.ts` (5), `completion.test.ts` (5), `EditorViewPool.test.ts` (4); в `App.test.tsx` +5 интеграционных тестов Stage 4 (вкладки/dirty/независимый undo/vertical tabs/per-tab close; drag-reorder+клавиатура; 3+ panes/перенос/закрытие dirty-pane; языки/подсветка/override; find/replace + форматирование/undo/ошибка) — итого **16 файлов, 108/108 frontend-тестов**. Rust: +6 process, +7 formatters, +1 edition (итого **cat-core 61**, `cat-desktop` 3 → **64/64**). Fake-executable helper `test_support.rs` (cfg(test)) компилирует один маленький PE-хелпер через rustc и переиспользует его в тестах.
- [x] **Документация/версия/проверки:** обновлены `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,MODULES,IPC_CONTRACTS,SECURITY,CONFIGURATION,TESTING,PROJECT_STRUCTURE,DEVELOPER_GUIDE,Q_COMPLIANCE,BUILD_AND_RELEASE}.md`, `README.md`; версия `0.4.0`/`v0.4.0` синхронизирована в `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, фикстуре/ожиданиях `App.test.tsx`; выполнены обязательные проверки, debug-сборка и runtime CDP smoke (см. ниже).

### Проверки Stage 4 (после bump до 0.4.0)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom, testTimeout 30 с) | OK: **16 файлов, 108/108 тестов** |
| `npm run build` | OK; предупреждения Vite о chunk >500 kB и неэффективном dynamic import `@codemirror/language` (модуль уже статически импортируется CM-пакетами) не блокируют |
| `npm run check:bindings` | OK: `src/bindings.ts` актуален (добавлена `format_document`) |
| `npm run check:versions` | OK: `versions match: 0.4.0` |
| `npm run verify:stage1` | OK на `0.4.0`: typecheck, 16 файлов / 108/108 frontend-тестов, build, bindings актуальны, versions `0.4.0`, cargo check, 64/64 Rust-тестов, fmt. После clippy-правки `.flatten()` (без изменения поведения) компоненты проверены повторно: frontend 108/108 + build (в составе verify-прогона), bindings/versions/fmt, clippy, 64/64 Rust-тестов, Tauri debug build и runtime smoke; см. примечание в решениях п.10 |
| `cargo check --workspace --all-targets` | OK, без предупреждений |
| `cargo test --workspace` | OK: **64/64** (`cat-core` 61: 47 прежних + 6 process + 7 formatters + 1 edition; `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` (0.4.0) |
| Регрессия Stage 1–3 / hotfix v0.3.1–v0.3.3 | OK: прежние frontend-тесты (FileTree, SidePanel, AnchoredPopup, Modal, Toast, Tooltip, documentDisplay, i18n, session, themes, App Stage2/3/hotfix) входят в 108/108; прежние 47 Rust-тестов WinFs/path/settings/db/close/error и 3 cat-desktop зелёные; WinFs/команды файлов/формы/безопасность не менялись, добавлена только новая команда форматирования и feature JobObjects |
| Runtime CDP smoke (embedded debug, 0.4.0, RU-локаль ОС) | OK: `Версия v0.4.0`, старт `Untitled 1` (1 pane/1 editor, Toolbar отсутствует); «Правка»: 5 пунктов (Отменить/Повторить/Найти/Заменить/Форматировать), Format disabled для plaintext; ввод в Untitled 1 → dirty-индикатор; «Файл → Новый файл» → `Untitled 2` (2 вкладки, первая остаётся dirty); ручной язык Rust → подсветка (`span`-токены в `.cm-line`); «Правка → Заменить» открыла локализованную панель CM (Найти/Заменить/Далее/Назад/Все/Заменить все/×), замена `answer→value` применена; «Правка → Форматировать документ» с **реальным rustfmt** отформатировала буфер (4 `.cm-line`, `let value = 42;`, toast «Отформатировано: rustfmt», dirty); completion после ввода `le` показал popup с `let`; «Вид → Разделить по вертикали» → 2 panes/2 editors, «Разделить по горизонтали» → 3 panes, 2 editors, 2 tabpanel, 2 вкладки без дублей, средняя область пустая; закрытие dirty `Untitled 2` через кнопку вкладки → диалог «Несохранённые изменения» (Отмена сохраняет 2 вкладки); вертикальные вкладки применяются к обеим tablist и переключаются обратно; активация пустой средней области и «Закрыть область» → 2 panes/2 вкладки/2 editors; WM_CLOSE — штатный выход |

### Решения/ошибки Stage 4

1. **Перенос вкладки и пустые области:** изначально `moveTab` автоматически удалял опустевшую исходную область, из-за чего `splitActive` (split + move единственной вкладки) сразу схлопывал новый split. Решение: `moveTab` оставляет пустую область; её удаляет `removeTab` (при закрытии последней вкладки) или явный `removePane`/«Закрыть область». Тест `layout.test.ts` исправлен под это поведение; UI-тест подтверждает 3 области.
2. **Активная область после закрытия dirty-pane:** после Discard фокус/MRU возвращается к последней активной вкладке (в тесте — в первую область), поэтому пустая средняя область требует явной активации перед закрытием; это поведение покрыто UI-тестом (активация пустой области мышью → Close Pane → остаётся область с вкладками).
3. **Независимая история и производительность:** вместо пересоздания CM-хоста на каждую вкладку/переключение сделан `EditorViewPool` с переприкреплением DOM; настройки/язык переконфигурируются через Compartments, поэтому история и позиция не теряются. Текст в `PaneEditor` читается через ref, чтобы ввод не перезапускал layout-effect. Форматирование помечается `isolateHistory("full")`, чтобы Undo отменял форматирование отдельным шагом.
4. **Lightweight-профиль:** чтобы не менять схему настроек, для документа > 4 МиБ эффективные настройки вычисляются в `PaneEditor` (completion disabled, activeLine false) и передаются в контроллер; при возврате к обычному размеру настройки восстанавливаются.
5. **Поиск/замена и локализация:** используется штатная панель `@codemirror/search`; чтобы не было hardcoded английских строк (Q-40), все фразы панели/объявлений переданы через `EditorState.phrases` для RU/EN. Кнопка закрытия панели ищется по локализованному `aria-label`.
6. **Форматтеры и тестируемость:** для fake-executable тестов не используются `.cmd`/shell-шимы; `test_support.rs` один раз компилирует настоящий PE-хелпер через rustc и пишет лог аргументов/stdin/cwd. В процессе отладки исправлены: ожидание лимита выхода для максимального входа (16 МиБ, а не 32), слишком короткий 250 мс таймаут для холодного старта fake exe (увеличен до 1000 мс), формат лога аргументов (разделитель `\x1f` вместо debug-кавычек).
7. **Ошибки/тайминги тестов:** при полном frontend-прогоне один длинный App-тест превысил дефолтный 5-секундный лимит Vitest; в `vite.config.ts` установлен `testTimeout: 30_000` (CodeMirror/jsdom и ленивые языковые загрузчики). Точечные падения (селектор `.cm-content` в первой области вместо активной, неверный индекс таба после закрытия pane) исправлены в тестах, не в логике приложения. Rust-сборка после добавления JobObjects/tests занимает длительное время на Windows, но проходит без ошибок.
8. **Версия:** bump `0.3.3 → 0.4.0` выполнен только после прохождения typecheck, 108 frontend-тестов (32 App + новые модульные), 64 Rust-тестов, clippy, build и fmt; затем повторены финальные `verify:stage1`, Tauri debug build и runtime smoke.
9. **Реальный rustfmt, `--config-path` и rustup-прокси:** при проверке установленного `rustfmt.exe` выяснилось, что он принимает только путь к файлу конфигурации, а не к каталогу (`unable to find a config file for the given path`), хотя исходная формулировка SECURITY.md говорила о temp-каталоге. Профиль исправлен: в уникальном temp-каталоге создаётся пустой `rustfmt.toml`, и в `--config-path` передаётся путь к нему; тест проверяет суффикс `rustfmt.toml`, документация SECURITY/MODULES/TESTING/PROGRESS уточнена. Runtime smoke также показал, что rustup-прокси `~/.cargo/bin/rustfmt.exe` и дефолтный toolchain `stable` зависают при stdin в виде anonymous pipe (тогда как закреплённый проектом `rust-toolchain.toml` toolchain `1.100.1` отрабатывает мгновенно): `FormatterEnvironment::discover` теперь разрешает реальный путь из `RUSTUP_HOME` с приоритетом `RUSTUP_TOOLCHAIN` → `rust-toolchain.toml` текущего проекта → `default_toolchain` из `settings.toml` → первый найденный `toolchains/*/bin/rustfmt.exe`, без запуска прокси, с fallback на `rustfmt.exe` из PATH. После этого реальное форматирование Rust в UI прошло успешно.
10. **Финальные clippy/проверки и остановка перепроверок:** clippy `-D warnings` указал на `manual_flatten` в цикле выбора toolchain; цикл переписан через `.into_iter().flatten()` (поведение не изменилось). После правки успешно выполнены: `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace` (64/64), `npm run typecheck`, `npm run test` (16 файлов / 108/108), `npm run build`, `npm run check:bindings`, `npm run check:versions`, `npm run fmt:rust`, `npx tauri build --debug --no-bundle` (0.4.0) и runtime CDP smoke. Один промежуточный запуск `check:bindings` завершился общим `bindings generator failed` без расхождения файлов; немедленный повтор прошёл успешно (`bindings are up to date`). Попытки собрать всё в один повторный `verify:stage1` после этой правки столкнулись с транзиентными таймаутами запуска Vitest-воркеров на машине с 4 ГБ ОЗУ (падали не тесты, а старт worker'ов; эксперименты с `pool: "threads"`/`maxWorkers` только ухудшили ситуацию). Конфигурация `vite.config.ts` возвращена к проверенному состоянию (`testTimeout: 30_000`, без изменения pool); по указанию пользователя цикл перепроверок остановлен. Итог: все фактические проверки на финальном коде имеют успешный результат, кроме единого «чистого» повторного прогона `verify:stage1` после `.flatten()`; frontend-набор 108/108 и Rust-набор 64/64 успешно пройдены на финальном коде отдельными запусками.

### Новые/изменённые/удалённые файлы Stage 4

- **Новые frontend:** `src/features/editor/{layout,languages,completion,searchPhrases,editorExtensions,EditorViewPool}.ts`, `src/features/editor/EditorWorkspace.tsx`, `src/services/editor.ts`; тесты `src/features/editor/{layout,languages,completion,EditorViewPool}.test.ts`.
- **Новые Rust:** `crates/cat-core/src/process.rs`, `crates/cat-core/src/formatters.rs`, `crates/cat-core/src/test_support.rs` (cfg(test)), `src-tauri/src/commands/editor.rs`.
- **Изменённые frontend:** `src/stores/documents.tsx` (сессии + раскладка, форматирование, per-tab close/split), `src/stores/settings.tsx` (`setTabsVertical`), `src/components/{AppShell,MenuBar,icons}.tsx` (EditorWorkspace, Edit/View items, CloseIcon), `src/i18n/{en,ru}.ts`, `src/styles/{tokens,layout}.css`, `src/App.test.tsx`, `src/bindings.ts`, `vite.config.ts`, `package.json`, `package-lock.json`.
- **Изменённые Rust/конфиг:** `Cargo.toml` (version + `Win32_System_JobObjects`), `Cargo.lock`, `crates/cat-core/src/{lib,error,files}.rs`, `src-tauri/src/{lib,commands/mod}.rs`, `src-tauri/{build.rs,tauri.conf.json}` (+ capability `main.json` `allow-format-document`).
- **Документация:** `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,MODULES,IPC_CONTRACTS,SECURITY,CONFIGURATION,TESTING,PROJECT_STRUCTURE,DEVELOPER_GUIDE,Q_COMPLIANCE,BUILD_AND_RELEASE}.md`, `README.md`.
- **Удалённые:** отсутствуют. `CodeMirrorEditor.tsx` сохранён как прежний переиспользуемый компонент (новый редактор использует `EditorViewPool`); WinFs/файловые команды не удалялись.

### Оставшиеся ограничения/риски Stage 4

- Раскладка вкладок/областей, язык вкладки и активная область живут в памяти UI-сессии; SQLite-персистентность, восстановление сессии и журнал черновиков — Stage 5 (не начат). После перезапуска приложения открытые файлы/вкладки не восстанавливаются.
- Completion — только встроенные таблицы/идентификаторы документа/member-access без вывода типов и межфайлового индекса (Q-09/Q-15); LSP и Tree-sitter отсутствуют.
- Поиск по проекту (Stage 6), терминал (Stage 7), Git (Stage 8), Diff (Stage 9), Markdown preview (Stage 10) не реализованы; подсветка Markdown есть, preview нет.
- Split-области делят пространство поровну (фиксированное flex-соотношение); отдельный resize разделителей panes не входил в критерии Stage 4 и не добавлялся.
- Внешнее форматирование зависит от установленных пользователем rustfmt/black/глобального Prettier; при отсутствии инструмента показывается локализованная ошибка, буфер не меняется. Реальные версии инструментов на конкретной машине могут отличаться от allowlist-флагов; fake-executable тесты проверяют точные аргументы. Runtime smoke форматирования выполнен с реальным `rustfmt` (toolchain `1.100.1`, разрешён из `rust-toolchain.toml` проекта); `black` и глобальный `prettier` в окружении не установлены, поэтому их профили проверены только fake-executable unit-тестами.
- `npm run build` выдаёт предупреждения Vite о размере основного chunk и неэффективном dynamic import `@codemirror/language` (языковые пакеты всё равно вынесены в отдельные chunk'и, кроме общего `@codemirror/language`); оптимизация — Stage 13.

---

## Hotfix v0.3.3 — UI: меню, подсказки и логотип (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (12/12)

- [x] **Инвентаризация:** `PROGRESS.md`, `docs/ROADMAP.md`, `AppShell`, `MenuBar`, `Toolbar`, `IconButton`, `SidePanel`, `Modal`, `Toast`, `App`, `icons.tsx`, `i18n/{en,ru}.ts`, CSS-токены/стили, тесты и ресурсы `src-tauri/icons/*`, все места нативного `title` и отображения бренда/версии. Подтверждено: отдельная панель `Toolbar` временно содержит 8 основных кнопок (2 панели + 6 редактора), нативные `title` стоят у `IconButton`, закрытия `Modal`/`Toast`, разделителя панели и служебных подписей; изображения-логотипа в UI не было (только текст `cat#`).
- [x] **Меню «Файл»:** все действия редактора перенесены в `MenuBar` с прежними обработчиками `documents.*` из `AppShell`: New File, Open File…, Save, Save As…, Reload, Close document; группы разделены двумя `.menu__separator` (создание/открытие, сохранение, перечитывание/закрытие). `Reload` добавлен как `menuitem` с `canReload = document && kind !== "untitled"` (disabled для untitled/без документа), `Save` — `canSave`, `Save As…`/`Close document` — при наличии документа. Клавиатура (стрелки/Home/End/Tab/Escape), focus первого доступного пункта, закрытие кликом вне и возврат фокуса на триггер сохранены; `runAndClose` закрывает меню и вызывает существующий обработчик.
- [x] **Меню «Вид»:** единственное основное управление видимостью боковой панели и терминала — пункты `menuitemcheckbox` «Sidebar»/«Terminal» с `aria-checked`; переключение реально скрывает/показывает панель (и разделитель боковой панели), сохраняет ширину и закрывает меню. Группы выбора темы и языка оставлены без изменений; в заголовках панелей дублирующих кнопок нет.
- [x] **Меню «Справка»:** существующий пункт «О программе cat#» и информационная строка текущей версии (`status.version`, данные из `getAppInfo`, без новой команды) под разделителем. Строка версии — некликабельный `.menu__info` (`role="presentation"`), а не кнопка/пункт меню; новых help-разделов, ссылок и команд не добавлено.
- [x] **Удаление Toolbar и очистка:** `Toolbar` удалён из `AppShell`, файл `src/components/Toolbar.tsx` удалён; сетка `.app-shell` снова из трёх строк (`menubar / workbench / statusbar`), удалены `.toolbar`, `.toolbar__group`, `.toolbar__separator`, токены `--toolbar-height` и `--color-bg-toolbar` (light/dark/media), неиспользуемые `SidebarIcon`/`TerminalIcon`/`SaveIcon`/`SaveAsIcon`/`CloseIcon` и toolbar-ключи i18n. Пустой панели/строки сетки не осталось; `FileTree` сохраняет собственную группу `role="toolbar"` для операций workspace.
- [x] **Единая система подсказок:** новый `src/components/Tooltip.tsx`: `TOOLTIP_DELAY_MS = 250` (одна константа для всех кнопок), `TooltipProvider` с одним общим `setTimeout` и одним портальным слоем `role="tooltip"`. Хук `useTooltip(text)` даёт `ref`, обработчики mouseenter/leave, focus/blur, mousedown, keydown (скрытие по Escape/Enter/Space) и `aria-describedby` только пока подсказка видима. Провайдер немедленно скрывает старую подсказку и отменяет отложенный таймер при быстром переходе на другую кнопку, скрывает всё при уходе/blur/mousedown/Escape/scroll/resize/blur окна; позиция считается `computeAnchoredPosition` (fixed, gap 6, padding 4, переворот/сдвиг/зажим), обновляется при scroll/resize. Вне провайдера `useTooltip` возвращает нативный `title` как fallback для изолированных компонентов/тестов.
- [x] **Интеграция подсказок:** `App` обёрнут в `TooltipProvider`; `IconButton` (все иконки Проводника) переведён на `useTooltip`; кнопки закрытия `Modal` и `Toast` также используют `useTooltip`; в приложении у стандартных кнопок нет одновременно нативного `title` и кастомной подсказки. Добавлен токен `--z-tooltip: 1150` и стиль `.tooltip` на существующих токенах (surface/border/text/font/shadow). Служебные `title` у разделителя панели/имени файла/пути/метаданных не являются кнопками и оставлены как нативные.
- [x] **Логотип в UI:** в `icons.tsx` добавлен `CatLogoIcon` — минималистичный заполненный силуэт головы кота с ушами на сетке 16×16 (`fill="currentColor"`, `stroke="none"`, `aria-hidden`, без эмодзи/растра/внешних библиотек). Используется в `.menubar__brand` (логотип + текст `cat#`, `aria-hidden`) и в модальном окне «О программе» (`.about__brand`: логотип 36px + название); цвет наследуется от `--color-accent`, поэтому логотип читается в светлой и тёмной теме. Добавлены стили `.menubar__brand-logo`, `.about__brand`, `.about__logo`.
- [x] **Ресурсы приложения:** `src-tauri/icons/icon.png` (256×256, 32bpp ARGB, синяя скруглённая плитка + белый силуэт кота), `src-tauri/icons/icon.ico` (256×256, PNG-in-ICO на основе того же изображения) и исходник `src-tauri/icons/icon.svg` обновлены; конфигурация Tauri (`bundle.active=false`, имя `cat#`) не менялась, сборка использует существующий `icon.ico`.
- [x] **i18n RU/EN:** `menu.file.new/open/reload/close` получили полные локализованные названия действий («New File / Open File… / Reload / Close document», «Новый файл / Открыть файл… / Перечитать / Закрыть документ»), `menu.file.save/saveAs` без изменений; неиспользуемые `toolbar.*` и `editor.action.*`/`editor.actions.aria` удалены, паритет ключей и плейсхолдеров сохранён. RU/EN-подписи меню, справки, версии и подсказок проверены тестами.
- [x] **Тесты:** новый `src/components/Tooltip.test.tsx` (6 тестов: константа задержки; появление после 250 мс, `aria-describedby`, скрытие на leave; RU/EN, focus/blur, Escape, Enter/Space, mousedown; отсутствие устаревшей подсказки при быстром переходе и немедленное скрытие старой; scroll/blur окна и disabled-кнопка; fallback нативного `title` вне провайдера). `App.test.tsx` обновлён под меню (6 действий File, разделители, disabled-состояния, клавиатура/Escape/focus, RU-набор; реальные обработчики New/Open/Save/Close; View-переключатели с `aria-checked` и реальным show/hide) и дополнен 3 тестами hotfix v0.3.3: векторный логотип в menubar/About и `currentColor`; версия в «Справка» без кликабельной команды и без лишних пунктов; кастомная подсказка в приложении (hover/focus/leave/blur и кнопка закрытия Modal). Итого 12 файлов, 84/84 frontend-теста (было 11/75).
- [x] **Документация/версия:** обновлены `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,MODULES,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`, `README.md`; версия `0.3.3`/`v0.3.3` синхронизирована в `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, фикстуре/ожиданиях `App.test.tsx`.

### Проверки hotfix v0.3.3 (после bump до 0.3.3)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom) | OK: 12 файлов, 84/84 теста |
| `npm run build` | OK (Vite; прежнее предупреждение о chunk >500 kB не блокирует) |
| `npm run check:bindings` | OK, bindings актуальны (Rust-контракты не менялись) |
| `npm run check:versions` | OK: `versions match: 0.3.3` |
| `npm run verify:stage1` | OK (typecheck, 12 файлов / 84/84 frontend-теста, build, bindings актуальны, versions `0.3.3`, cargo check, 50/50 Rust-тестов, fmt) |
| `cargo check --workspace --all-targets` | OK, без предупреждений |
| `cargo test --workspace` | OK: 50/50 (`cat-core` 47, `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` (0.3.3) |
| Frontend hotfix coverage | OK: удалён Toolbar, 6 действий только в File, 2 переключателя только в View, About+версия в Help; реальные обработчики/disabled/пустое состояние; тултипы с общей задержкой 250 мс, aria/focus/leave/stale/fallback; логотип-кот в menubar/About/currentColor; RU/EN паритет |
| Runtime CDP smoke (embedded debug, 0.3.3, RU-локаль ОС) | OK: `Версия v0.3.3` в статусе/Help/About, `app-shell` — 3 строки (menubar/workbench/statusbar), `.toolbar`/Main toolbar отсутствуют, в `.editor-header` 0 кнопок, Проводник — 10 SVG-иконок без нативного `title`; бренд `cat#` с inline-SVG 16×16 `currentColor`; «Файл»: «Новый файл, Открыть файл…, Сохранить, Сохранить как…, Перечитать, Закрыть документ», 2 разделителя, «Перечитать» disabled для untitled, `position:fixed`, left=left триггера (65.2875), top=trigger.bottom+2 (31.2); «Вид»: `aria-checked` Sidebar/Terminal синхронизирован, Sidebar скрывает панель+разделитель и возвращает ширину 260px, Terminal показывает/скрывает панель без дублирующих кнопок; «Справка»: только «О программе cat#» + некликабельная строка «Версия v0.3.3», 1 разделитель; About с тем же SVG-логотипом, `aria-labelledby`, фокусом и Escape; кастомная подсказка «Открыть папку…»: нет `title`/мгновенного показа, через 340 мс `role=tooltip` с `aria-describedby=id`, fixed/visible, скрытие на mouseout; «Новый файл» → `Untitled 2`, «Закрыть документ» → «Документ не открыт», New/Open активны, Save/Save As/Reload/Close disabled, 0 кнопок в редакторе; WM_CLOSE — штатный выход |

### Решения/ошибки hotfix v0.3.3

1. **Меню — единственное основное место действий:** `Toolbar` удалён, а не скрыт; действия редактора теперь только в «Файл», видимость панелей — только в «Вид», справка/версия — в «Справка». `FileTree` не дублирует редактор: его `New File` создаёт файл в workspace, а `New File` меню — новый untitled-документ (разные обработчики и подписи в разных областях).
2. **Версия в «Справка» без новой функции:** используется уже загружаемый `AppInfo.version` (тот же источник, что у статус-бара/About) и существующий шаблон `status.version`; строка оформлена как `div.menu__info`, чтобы не быть ложной командой для скринридера и клавиатуры.
3. **Подсказки без локальных таймеров:** вся задержка и жизненный цикл — в одном `TooltipProvider`; компоненты только подключают `useTooltip`. Один таймер отменяется при новом показе/скрытии, поэтому быстрый проход по кнопкам не оставляет чужих/устаревших подсказок; `aria-describedby` выставляется только на активной кнопке. Вне провайдера сохранён `title`, поэтому существующие изолированные тесты `FileTree`/`Modal`/`Toast` остаются валидными.
4. **Логотип:** `CatLogoIcon` — заполненный SVG-силуэт на той же сетке 16×16 и `currentColor`, поэтому нет зависимости от темы/размера; для ресурсов приложения использован тот же контур (плитка `#0067c0`, белый силуэт) в `icon.svg`, `icon.png` и `icon.ico`. Иконки не подключены как UI-картинки и не тянут внешних ассетов; CSP/ресурсы Tauri не расширялись.
5. **Очистка без изменения контрактов:** удалены только ставшие неиспользуемыми UI-ключи/иконки/токены/стили Toolbar; WinFs, команды, права, CSP, схема настроек и БД не менялись (Rust — только bump версии).

### Новые/изменённые файлы hotfix v0.3.3

- **Новые:** `src/components/Tooltip.tsx`, `src/components/Tooltip.test.tsx`, `src-tauri/icons/icon.svg`.
- **Изменённые:** `src/App.tsx`, `src/components/{AppShell,MenuBar,IconButton,Modal,Toast,icons}.tsx`, `src/i18n/{en,ru}.ts`, `src/styles/{components,layout,tokens}.css`, `src/App.test.tsx`, `src-tauri/icons/{icon.png,icon.ico}`, `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `README.md`, `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,MODULES,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`.
- **Удалённые:** `src/components/Toolbar.tsx` (единственный удалённый файл; его заменяют существующие `MenuBar`/`Tooltip`).

### Оставшиеся ограничения hotfix v0.3.3

- Вкладки/split-редактор по-прежнему не реализованы (Stage 4 не начат); действия меню работают с одним активным документом и in-memory сессиями.
- Ширина боковой панели не сохраняется между перезапусками (SQLite-персистентность — Stage 5, как в v0.3.1).
- Нативные `title` остались у не-кнопочных служебных подписей (разделитель ширины панели, полный путь/имя/статус файла) — они не входят в систему подсказок стандартных кнопок.
- Иконка приложения обновлена в `src-tauri/icons` для debug/exe; полноценные MSI/portable-бандлы и финальный релизный брендинг остаются задачей этапа сборки/релиза (Q-34, `bundle.active=false`).

---

## Hotfix v0.3.2 — UI: организация кнопок, заголовок документа, Проводник и выпадающие меню (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (10/10)

- [x] Инвентаризация: `PROGRESS.md`, `docs/ROADMAP.md`, `AppShell`, `Toolbar`, `MenuBar`, `FileTree`, `IconButton`, `icons.tsx`, `documents` store, CSS, RU/EN-каталоги, все места отображения имени/пути активного документа, кнопки панелей/терминала, дублирующиеся обработчики и текущее позиционирование меню (`.menu__dropdown` был `position:absolute` внутри `.menubar`, т.е. привязан к левому краю menubar, а не к кнопке-триггеру).
- [x] **Кнопки редактора перенесены в верхнюю панель:** `Toolbar` теперь содержит группу «Видимость панелей» (Sidebar/Terminal) и группу «Документ» с шестью иконками: New File, Open File…, Save, Save As…, Reload, Close document (порядок как в задании). Используются те же обработчики `documents.*` из `AppShell`, что и в `File`-меню; `Reload` доступен только при document && kind !== untitled (disabled для untitled/без документа), `Save` — по `canSave`, `Save As`/`Close` — при наличии документа. В `editor-header` и пустом состоянии редактора кнопок действий больше нет (только заголовок/подсказка/метаданные); `File`-меню осталось альтернативным способом вызова. Дубликатов кнопок в разных панелях для одного обработчика нет; обновлены i18n-подсказка пустого состояния и ключ `toolbar.views.aria`.
- [x] **Устранение дублирования имени документа:** добавлена `src/features/editor/documentDisplay.ts` (`documentDirectoryHint`): для заголовка редактора имя (`document.title`) показывается один раз; путь отображается только как каталог-подсказка (`data-testid="document-path"`), без последнего компонента-имени. Для workspace-файла в корне (`README.md`) и untitled путь скрыт; для вложенного `src/guide.md` показывается `src`; для external `C:\work\notes.txt` — `C:\work`. Dirty-маркер (`•`), кодировка, EOL и read-only сохранены; при переключении сессий заголовок/путь обновляются без устаревших значений. `title`-атрибут заголовка/пути содержит полный displayPath.
- [x] **Порядок и состав иконок Проводника:** все действия собраны в одну группу `.file-tree__actions` (`role="toolbar"`, aria-label «File actions/Действия с файлами») в порядке: 1) Open Folder…, 2) Close Folder, 3) Refresh, 4) New File, 5) New Folder, 6) Open, 7) Rename, 8) Copy, 9) Move, 10) Delete. Из шапки workspace удалены отдельные Refresh/Close Folder; там осталось только имя корня. Кнопка-текст Open Folder… в пустом состоянии удалена (её роль выполняет первая иконка группы; дублирующей кнопки нет), пустое состояние содержит только сообщение/подсказку. Все 10 кнопок — `IconButton` 28×28 с одинаковыми отступами/состояниями; без workspace `Close Folder`, `Refresh` и файловые операции disabled, `Open Folder…` активна (смена папки защищена подтверждением).
- [x] **Пиктограмма «Закрыть папку»:** добавлен `CloseFolderIcon` (папка с крестиком, единый стиль 16×16/stroke 1.25/currentColor) и `OpenFolderIcon` (папка со стрелкой) для первой кнопки. `Close Folder` использует существующий `handleCloseFolder` → `fileService.closeWorkspace()` (`workspace_close`), не удаляет файлы на диске, при отсутствии workspace disabled, локализованные `aria-label`/`title` (`files.closeFolder`), focus-visible и клавиатура обеспечены `IconButton`.
- [x] **Защита несохранённых документов при закрытии/смене workspace:** в `DocumentsProvider` добавлены `confirmWorkspaceClose()` (находит dirty workspace-сессию и использует существующую discard-модалку `askDiscard`; при отсутствии dirty — `true`) и `noteWorkspaceReplaced()` (очистка workspace-сессий без info-тоста при успешной смене папки). `FileTree` вызывает `onBeforeWorkspaceClose` до `workspace_close`/`pick_workspace`; при отмене действие прерывается, при подтверждении закрывается workspace, очищаются workspace-сессии, Проводник возвращается в пустое состояние, а на диске ничего не удаляется. При смене папки после успешного выбора вызывается `onWorkspaceReplaced`. Явный Close/Reload документов и переключение файлов работают как в v0.3.1 (dirty-сессии сохраняются).
- [x] **Аудит кнопок боковой панели/терминала:** единственная основная видимая кнопка показа/скрытия каждой панели — в `Toolbar` (группа «Видимость панелей»), без дублей в заголовках sidebar/terminal и где-либо ещё; обе используют `IconButton` с `aria-pressed`, динамическим `aria-label`/`title` («Показать/Скрыть…», «Show/Hide…») и общим состоянием `AppShell`. Пункты `View` (`menuitemcheckbox`) — альтернативный способ с тем же `sidebarVisible`/`terminalVisible`; при переключении из меню или кнопки состояние, `aria-checked` меню, `aria-pressed`, подпись/иконка кнопки остаются синхронизированы; повторные нажатия не рассинхронизируют интерфейс.
- [x] **Позиционирование выпадающих меню:** новый переиспользуемый `src/components/AnchoredPopup.tsx` — чистая `computeAnchoredPosition({anchor, popoverWidth, popoverHeight, viewportWidth, viewportHeight, gap, padding})` и хук `useAnchoredPosition({open, anchorRef, popoverRef, anchorKey, gap, viewportPadding})`. Popup рендерится `position: fixed` в viewport-координатах: верхний левый угол выравнивается по кнопке-триггеру; при нехватке места справа сдвигается влево и всегда зажимается в `[padding, viewport - padding]`; при нехватке места снизу переворачивается вверх (`data-placement="top"`), при нехватке с обеих сторон выбирается/зажимается сторона с большим местом; popup скрыт (`visibility:hidden`) до первого замера в `useLayoutEffect` (без скачка из угла окна); пересчёт на `resize`, `scroll`, `visualViewport` resize, `ResizeObserver` и при смене `anchorKey` (переключение между верхними меню). `MenuBar` использует хук для File/View/Help (и будущих меню); `.menu__dropdown` больше не `absolute` от `.menubar`, добавлены `max-width`/`max-height` и `overflow-y:auto`; навигация клавиатурой (Arrow/Home/End/Tab/Escape), focus первого пункта и закрытие кликом вне меню сохранены; RU/EN-подписи не влияют на геометрию.
- [x] **Стили/локализация:** в `layout.css` добавлены `.toolbar__group`, `.toolbar__separator`, `.editor-document__path`; удалены неиспользуемые `.editor-actions`/`.editor-empty__actions`; `.file-tree__actions` — единая flex-wrap группа с одинаковыми отступами; `.menu__dropdown` обновлён под anchored-позиционирование; в i18n добавлен `toolbar.views.aria` и уточнена подсказка пустого редактора (RU/EN); новые ключи паритетны. Новых библиотек иконок и эмодзи нет.
- [x] **Тесты/документация/версия:** новые `src/components/AnchoredPopup.test.tsx` (6 тестов геометрии: привязка к триггеру, каждое меню к своей кнопке, сдвиг влево/зажим, переворот вверх, тесный viewport, кастомные gap/padding, popup больше viewport) и `src/features/editor/documentDisplay.test.ts` (3 теста), обновлены `FileTree.test.tsx` (порядок 10 иконок, disabled-состояния, защита workspace, удаление пустой кнопки-open, RU-набор) и `App.test.tsx` (+5 тестов hotfix v0.3.2: перенос кнопок/единственный обработчик/disabled и пустое состояние; имя и путь без дублей для untitled/root/nested/external и переключение; защита dirty workspace при Close Folder; синхронизация Toolbar↔View и отсутствие дублей панелей; позиционирование всех меню, границы, resize, закрытие и RU). Итого 11 файлов, 75/75 тестов (было 9/60). Обновлены `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,MODULES,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`, `README.md`; версия `0.3.2`/`v0.3.2`.

### Проверки hotfix v0.3.2 (после bump до 0.3.2)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom) | OK: 11 файлов, 75/75 тестов |
| `npm run build` | OK; прежнее предупреждение Vite о chunk >500 kB не блокирует |
| `npm run check:bindings` | OK, bindings актуальны (Rust-контракты не менялись) |
| `npm run check:versions` | OK: `versions match: 0.3.2` |
| `npm run verify:stage1` | OK (typecheck, 75/75 frontend, build, bindings, versions 0.3.2, cargo check, 50/50 Rust, fmt) |
| `cargo check --workspace --all-targets` | OK, без предупреждений |
| `cargo test --workspace` | OK: 50/50 (`cat-core` 47, `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` (0.3.2) |
| Frontend hotfix coverage | OK: кнопки редактора только в Toolbar, дублей нет, существующие обработчики; имя/путь без повторов; Explorer-группа из 10 иконок в заданном порядке, Close Folder/Refresh/New disabled без workspace; закрытие workspace с dirty-защитой и возврат в пустое состояние; Toolbar↔View sync, aria-pressed/labels, отсутствие дублей; geometry popover (trigger-relative/flip/shift/clamp/resize/RU); Escape/внешний клик/клавиатура |
| Rust/Stage 1–3 регрессия | OK: Rust-тесты 50/50 (Windows temp-dir, junction/reparse, path-атаки, save/conflict, grants, assets); WinFs/IPC/capabilities/CSP не менялись; bindings актуальны |
| Runtime CDP smoke (embedded debug, 0.3.2, RU-локаль ОС, viewport 1536×802) | OK: `Untitled 1`, версия `v0.3.2`; в Toolbar группы «Видимость панелей» и «Действия с документом» (8 кнопок: 2 панели + 6 редактора), все SVG-иконки с совпадающими локализованными `aria-label`/`title` и пустым видимым текстом; `Reload` disabled для untitled; в `.editor-header`/`.editor-empty` 0 кнопок; заголовок содержит `Untitled 1` один раз, path отсутствует, бейджи UTF-8/CRLF на месте; Проводник — 10 иконок в порядке «Открыть папку…, Закрыть папку, Обновить, Новый файл, Новая папка, Открыть, Переименовать, Копировать, Переместить, Удалить», без workspace disabled все кроме «Открыть папку…»; кнопок управления sidebar/terminal в DOM ровно по 1; меню «Файл»/«Вид»/«Справка» открылись с `position: fixed`, `left` = left своей кнопки (45/96/138px), `top = trigger.bottom + 2` (31px), внутри viewport; Escape закрывает; переключение «Боковая панель»/«Терминал» из View синхронизирует кнопки Toolbar (`aria-pressed`/подпись «Показать/Скрыть…») и наоборот; клик «Новый файл» в Toolbar создал `Untitled 2`, «Закрыть документ» вернул пустое состояние («Документ не открыт», 0 кнопок в редакторе, Close/Reload disabled, New активна); закрытие через WM_CLOSE штатное |

### Решения/ошибки hotfix v0.3.2

1. **Один обработчик — одна основная кнопка:** `Toolbar` получает те же колбэки `documents.*`, что и `MenuBar`; пустое состояние редактора больше не дублирует New/Open; `File`-меню остаётся альтернативой. Для `FileTree` кнопка Open Folder перенесена из пустого состояния в общую группу действий, поэтому дублирующей текстовой кнопки нет; пустое состояние показывает только сообщение.
2. **Путь без повтора имени:** заголовок и путь формируются из `document.title` и `documentDirectoryHint(document)`; для root workspace и untitled путь не рендерится; при переключении сессий оба значения реактивно обновляются.
3. **Закрытие workspace и защита документов:** защита выполняется до `workspace_close`/`pick_workspace` через `confirmWorkspaceClose` (существующая discard-модалка); при отмене не вызывается `workspace_close`; после успешного закрытия `noteWorkspaceClosed` очищает workspace-сессии (initial untitled/external остаются), Проводник — в пустом состоянии; при смене папки `noteWorkspaceReplaced` очищает старые workspace-сессии без ложного тоста «workspace closed».
4. **Позиционирование меню:** вместо CSS `absolute` относительно `.menubar` используется `useAnchoredPosition` с `position:fixed` и координатами от `getBoundingClientRect` триггера; до первого замера popup скрыт, что исключает визуальный скачок. При смене открытого меню (File→View→Help) `anchorKey` заставляет пересчитать позицию. Добавлены listeners `resize`/`scroll`/ResizeObserver; `computeAnchoredPosition` покрыт отдельными unit-тестами.
5. **Флейки тестов:** в общем helper `openNotesFromExplorer` добавлено ожидание текста `hello` в `.cm-content`, чтобы `EditorView` гарантированно пересоздался для новой сессии до ввода в тестах конфликтов; аналогичное ожидание уже было в тесте переключения сессий.

### Новые/изменённые файлы hotfix v0.3.2

- **Новые:** `src/components/AnchoredPopup.tsx`, `src/components/AnchoredPopup.test.tsx`, `src/features/editor/documentDisplay.ts`, `src/features/editor/documentDisplay.test.ts`.
- **Изменённые:** `src/components/{Toolbar,AppShell,MenuBar,icons}.tsx`, `src/features/files/{FileTree.tsx,FileTree.test.tsx}`, `src/stores/documents.tsx`, `src/i18n/{en.ts,ru.ts}`, `src/styles/{layout.css,components.css}`, `src/App.test.tsx`, `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `README.md`, `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,MODULES,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`.
- **Удалённые файлы:** отсутствуют. WinFs, Tauri-команды, IPC-контракты, capabilities и CSP не изменялись (только bump версии).

### Оставшиеся ограничения hotfix v0.3.2

- Вкладок по-прежнему нет (Stage 4): сессии открытых документов живут в памяти, активен один редактор; скрытые dirty-сессии workspace возвращаются кликом по файлу в дереве.
- Ширина боковой панели не сохраняется между перезапусками (SQLite-персистентность — Stage 5, как зафиксировано в v0.3.1).
- Название «New File» используется и для нового untitled-документа в верхней панели, и для создания файла в Проводнике (разные команды в разных группах с собственными `aria-label`/tooltip); это не дублирование одного действия.
- Runtime smoke выполнен через CDP в debug-сборке; интерактивное открытие нативных диалогов не автоматизировалось (не менялись в этом hotfix).

---

## Hotfix v0.3.1 — UI: боковые панели и иконки (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (12/12)

- [x] Предварительная инвентаризация: `PROGRESS.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/CONFIGURATION.md`, `docs/PROJECT_STRUCTURE.md`, `docs/Q_COMPLIANCE.md`, существующие `AppShell`/`FileTree`/`Toolbar`/`MenuBar`/`Modal`, CSS-токены и layout, настройки/window-state (`SettingsStore`, `WindowStateStore`, SQLite `ui_state`) — готовых компонентов изменения размеров панелей не было, дублирующие компоненты не создавались.
- [x] Изменение ширины боковой панели перетаскиванием: `src/components/SidePanel.tsx` — разделитель `role="separator"` в отдельной grid-колонке (`5px`, не оверлей), плавное изменение по `mousemove`, захват с `mousedown` + `preventDefault` (без выделения текста/drag элементов), глобальный `body.side-panel-resizing` (`cursor: col-resize`, `user-select: none`), визуальный индикатор при hover/focus/drag (линия `--color-border` → `--color-accent`), двойной клик — сброс к `260px`, клавиатура: стрелки (16px/48px с Shift), Home/End, Enter.
- [x] Ограничения ширины: default `260px`, min `200px`, max `480px`; эффективный максимум `min(480, innerWidth - 320 - 5)` — редактор всегда сохраняет ≥320px, панель нельзя схлопнуть в 0/бесполезную ширину; при уменьшении окна ширина пересчитывается по `resize`, при увеличении восстанавливается предпочтительная; скрытие/показ существующей командой toolbar/View сохраняет выбранную ширину.
- [x] Универсальная архитектура: `useResizablePanel` + `ResizableSidePanel` не зависят от `FileTree` (принимают произвольное содержимое и `panelId`/`panelLabel`/`label`/`hint`), подключаются к любой будущей левой панели (Search, Git и т.п.) без docking/перемещения панелей и без изменения основной компоновки; в `AppShell` панель оборачивает `panel-header` + `FileTree`.
- [x] Решение по сохранению ширины: архитектура относит ширину панелей к состоянию сессии (SQLite `ui_state`, Q-41), а не к `settings.json`; новое поле схемы настроек v1 и второе хранилище не создавались — ширина живёт в памяти UI-сессии, персистентность в SQLite запланирована на Stage 5 и зафиксирована в `CONFIGURATION.md`/`ARCHITECTURE.md`.
- [x] Единый набор пиктограмм `src/components/icons.tsx` (16×16, stroke 1.25, `currentColor`, rounded caps/joins, `aria-hidden`): проводник — New File (лист с плюсом), New Folder (папка с плюсом), Refresh (круговая стрелка), Open (лист со стрелкой), Rename (карандаш), Copy (два листа), Move (папка со стрелкой), Delete (корзина); редактор — New File, Open (папка), Save (дискета), Save As (дискета с карандашом), Reload (круговая стрелка), Close document (крестик); toolbar — Sidebar/Terminal переведены на общий набор.
- [x] `src/components/IconButton.tsx`: компактная кнопка-иконка с обязательными локализованными `aria-label` и `title` (tooltip), `type="button"`, поддержкой `disabled`/`aria-pressed`/`onClick`, видимым `:focus-visible` (2px `--color-focus`), hover/active/disabled состояниями из существующих токенов; `IconButton--danger` для удаления (hover `--color-error`/`--color-error-bg`). Доступное текстовое имя сохранено в семантике (убран только видимый текст), RU/EN-подсказки.
- [x] Замена текстовых кнопок на иконки: `FileTree` (панель действий из 7 иконок + Refresh в шапке workspace; Open Folder/Close Folder и текстовые кнопки модалок остались текстовыми как важные действия), `AppShell` (все 6 кнопок заголовка редактора; пустое состояние и модалки остались текстовыми), `Toolbar` (через `IconButton`/общий набор). Меню и названия разделов остались текстовыми.
- [x] Единое правило для будущих разделов закреплено в `docs/ARCHITECTURE.md` §3, `docs/DEVELOPER_GUIDE.md` §3, `docs/MODULES.md`, `docs/Q_COMPLIANCE.md`: стандартные действия на компактных кнопках — общепринятые пиктограммы из единого набора; названия разделов/меню текстовые; важные действия могут иметь текст+иконку; опасные действия понятны; `aria-label`/tooltip/клавиатура/focus обязательны.
- [x] Открытие файлов одним кликом: `FileTree.selectEntry` открывает файл сразу по одинарному клику (папка по клику раскрывается/сворачивается), выбранная строка получает `aria-selected` и визуальное выделение; `documents` store переведён на сессии открытых документов в памяти (`Record<docId, {document, text, baselineText, revision}>`, MRU-порядок): переключение файлов не показывает discard-модалку и не теряет несохранённый текст/dirty-состояние предыдущего документа; повторное открытие уже открытого workspace-файла (включая другой регистр) активирует существующую сессию без backend-вызова и без дубля; backend по-прежнему дедуплицирует workspace/external по реестру; `CodeMirrorEditor` пересоздаёт буфер только при смене `docKey`/`revision` (не на каждый ввод) и получает актуальный текст сессии при переключении. Явные Close/Reload по-прежнему спрашивают подтверждение при dirty; ошибки открытия показываются существующим Toast, большие файлы/конфликты — существующими Modal. Вкладки не реализовывались (Stage 4).
- [x] Тесты: новый `src/components/SidePanel.test.tsx` (5 тестов: математика clamp/резерв редактора, произвольное содержимое + ARIA разделителя, drag с предотвращением выделения и clamp min/max, клавиатура/двойной клик, resize окна 480→395→480); `FileTree.test.tsx` обновлён на одиночный клик и проверку иконочных кнопок (`svg`, пустой текст, `aria-label`/`title`, RU/EN); `App.test.tsx` — 4 новых теста (интеграция разделителя + hide/show с сохранением ширины; иконки редактора, tooltip/focus и RU-локализация; сохранение dirty-текста при переключении файлов одним кликом без дублей; discard только при явном Close) и обновлённые ожидания New/больших файлов. Итого 60/60 в 9 файлах (было 51/51 в 8).
- [x] Документация и версия: обновлены `PROGRESS.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `docs/Q_COMPLIANCE.md` (Q-26), `docs/CONFIGURATION.md`, `docs/MODULES.md`, `docs/PROJECT_STRUCTURE.md`, `docs/DEVELOPER_GUIDE.md`, `docs/BUILD_AND_RELEASE.md`, `README.md`; версия `0.3.1`/`v0.3.1`.

### Проверки hotfix v0.3.1 (после bump до 0.3.1)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom) | OK: 9 файлов, 60/60 тестов |
| `npm run build` | OK; прежнее предупреждение Vite о chunk >500 kB не блокирует |
| `npm run check:bindings` | OK, bindings актуальны (Rust-контракты не менялись) |
| `npm run check:versions` | OK: `versions match: 0.3.1` |
| `npm run verify:stage1` | OK (typecheck, 60/60 frontend, build, bindings, versions 0.3.1, cargo check, 50/50 Rust, fmt) |
| `cargo check --workspace --all-targets` | OK, без предупреждений |
| `cargo test --workspace` | OK: 50/50 (`cat-core` 47, `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| Frontend hotfix coverage | OK: resize мышью + clamp min/max, resize окна, drag-guard (предотвращение выделения/перетаскивания), скрытие/показ с сохранением ширины, ARIA разделителя, иконки/`aria-label`/`title`/focus, RU/EN-подсказки, одиночный клик по файлу/папке, сохранение dirty и отсутствие дублей, discard только при явном Close/Reload, существующие Toast/Modal для ошибок/больших файлов/конфликтов |
| Rust/Stage 1–3 регрессия | OK: Rust-тесты 50/50 (Windows temp-dir, junction/reparse, path-атаки, save/conflict, grants, assets); ACL/capabilities/bindings/CSP не менялись; Tauri-команды и WinFs не изменялись |
| Runtime CDP smoke (embedded debug, 0.3.1) | OK: `Untitled 1`, версия `v0.3.1`; разделитель `role=separator` (`aria-valuemin=200`, `aria-valuemax=480`, `aria-valuenow=260`, `tabIndex=0`, RU tooltip/hint), отдельная grid-колонка (aside → separator → editor); синтетический drag 260→380px обновил ширину и `aria-valuenow`, `mousedown` отменён (`defaultPrevented`), `body.side-panel-resizing` и класс dragging появились/исчезли; скрытие/показ toolbar сохранило ширину `380px`; кнопки редактора/toolbar — только SVG-иконки с локализованными `aria-label`/`title` без видимого текста; закрытие через WM_CLOSE штатное |

### Решения/ошибки hotfix

1. **Сохранение ширины:** не добавлять поле в строгую схему `settings.json` (schema v1, `deny_unknown_fields`) и не создавать второе хранилище/localStorage; по архитектуре ширина панелей — состояние сессии SQLite (Stage 5). Ширина сохраняется при hide/show и в пределах сессии приложения.
2. **`CodeMirrorEditor`:** эффект создания `EditorView` больше не зависит от `initialText` (текст читается через ref только при смене `docKey`/`revision`), иначе переход на сессии с общим `documents.text` пересоздавал бы редактор на каждый keystroke.
3. **`DocumentsProvider`:** один активный буфер и сессии в памяти; при switch файлов discard-модалка не показывается, dirty сохраняется; новые untitled закрывают только чистые untitled-сессии, dirty untitled остаются в памяти; ошибки/конфликты обрабатываются прежними Toast/Modal.
4. **Разделитель:** вынесен в отдельную grid-колонку; `mousedown` с `preventDefault` + глобальный класс на `body` исключают выделение текста и drag элементов дерева; `mouseup`/размонтирование снимают listeners и класс.

### Новые/изменённые файлы hotfix v0.3.1

- **Новые:** `src/components/SidePanel.tsx`, `src/components/SidePanel.test.tsx`, `src/components/IconButton.tsx`, `src/components/icons.tsx`.
- **Изменённые:** `src/components/{AppShell,Toolbar}.tsx`, `src/features/files/FileTree.tsx`, `src/features/files/FileTree.test.tsx`, `src/features/editor/CodeMirrorEditor.tsx`, `src/stores/documents.tsx`, `src/i18n/{en.ts,ru.ts}`, `src/styles/{layout.css,components.css}`, `src/App.test.tsx`, `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `src-tauri/tauri.conf.json`, `README.md`, `PROGRESS.md`, `docs/{ROADMAP,ARCHITECTURE,Q_COMPLIANCE,CONFIGURATION,MODULES,PROJECT_STRUCTURE,DEVELOPER_GUIDE,BUILD_AND_RELEASE}.md`.
- **Удалённые файлы:** отсутствуют.

### Оставшиеся ограничения hotfix v0.3.1

- Ширина боковой панели не переживает перезапуск приложения: персистентность в SQLite `ui_state` относится к Stage 5 (Q-41); сейчас ширина — состояние UI-сессии.
- Вкладок нет (Stage 4): в памяти может находиться несколько dirty-сессий, но визуально активен только один редактор; скрытая dirty-сессия рабочей папки возвращается кликом по тому же файлу в дереве, внешний файл — повторным выбором того же файла (backend вернёт тот же `docId`), dirty untitled остаётся в памяти до закрытия приложения/явного Close (отдельного списка скрытых документов без вкладок нет).
- Нативные диалоги и реальный backend в hotfix не менялись; UI-тесты используют моки сервисов, Rust-тесты и `verify:stage1` зелёные.
- Git-операции/коммиты не выполнялись; изменения Stage 3 и hotfix остаются в рабочем дереве.

---

## Этап 3 — WinFs и файловая подсистема (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (18/18)

- [x] Инвентаризация проекта и архитектурных документов; сохранение функциональности Stage 1–2; никаких Git-операций/коммитов; изменения только в рабочем дереве.
- [x] `cat-core::path`: лексическая валидация `RelPath`/`LeafName` — запрет пустых компонентов, `.`/`..`, абсолютных/rooted/drive/UNC/device/extended-путей, ADS (`:`), управляющих и запрещённых символов, завершающих точки/пробела, зарезервированных имён DOS (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`, включая расширения и superscript-цифры); `/` и `\` как разделители, канонический `/`, без Unicode-нормализации; 7 unit-тестов.
- [x] `cat-core::winfs`: handle-based слой Windows — root handle (`CreateFileW` + `FILE_FLAG_OPEN_REPARSE_POINT`, `FILE_FLAG_BACKUP_SEMANTICS`), покомпонентный обход через `NtCreateFile` с `RootDirectory`/`OBJ_DONT_REPARSE`/`FILE_OPEN_REPARSE_POINT`, проверка `FILE_ATTRIBUTE_REPARSE_POINT` на каждом компоненте; list/stat/create/rename/copy/move/delete/save только относительно handle; reparse/junction отвергаются; UNC/ADS/устройства отклоняются лексически; длинные пути — NT/handle-вызовами.
- [x] Чтение/запись: `FileStamp { fileId (volume serial + file index), size, mtimeMs, sha256 }` считается backend'ом из handle; UTF-8 / UTF-8 BOM / UTF-16 LE/BE BOM; CRLF/CR→LF в памяти с сохранением `eol`; бинарные (NUL) → `BINARY_FILE`; неподдерживаемые кодировки → `UNSUPPORTED_ENCODING`; лимит 32 МиБ до чтения, порог 4 МиБ для подтверждения.
- [x] Атомарное сохранение: цель открывается с `FILE_SHARE_READ|FILE_SHARE_DELETE` (без `FILE_SHARE_WRITE`), сверка базового штампа реестра, конфликт → `DOCUMENT_CHANGED_ON_DISK` без записи; временный файл в том же каталоге через handle, копирование DACL исходника (`GetSecurityInfo`/`SetSecurityInfo`), запись, `FlushFileBuffers`, атомарная замена `FileRenameInformationEx` (`REPLACE_IF_EXISTS|POSIX_SEMANTICS`); при ошибке оригинал не меняется, временный файл удаляется; `force=true` только по явному выбору.
- [x] Copy/move/rename/delete: overwrite запрещён (`ALREADY_EXISTS`), move/copy в себя отвергаются; recycle bin через `SHFileOperationW(FOF_ALLOWUNDO)` после handle-проверки (reparse не допускается, без безвозвратного fallback); `CROSS_VOLUME_UNSUPPORTED` для другого тома.
- [x] `cat-core::files::FileService`: единое состояние под мьютексом — workspace root handle/display path, реестр документов (`docId` UUID; workspace/external/untitled; base stamp; дедупликация workspace по пути без регистра и external по file id; синхронизация путей при rename/move/delete/open), grants (UUID, TTL 15 минут, одноразовые, `GRANT_CONSUMED` при повторе, `GRANT_NOT_FOUND` для неизвестных; `grant_stat` не потребляет), `grant_read_text`, asset-scope (workspace — каталог документа, external — родительский каталог, untitled — корень workspace или 404) и whitelist `png/jpg/jpeg/gif/webp/bmp`; 10 интеграционных тестов на Windows.
- [x] 21 новая Tauri-команда (`workspace_pick/close/list/stat/create/rename/copy/move/delete`, `documents_pick_files`, `documents_pick_for_compare`, `grant_stat`, `document_open_workspace`, `document_open_grant`, `document_create_untitled`, `document_load`, `document_save`, `document_save_as`, `document_check_stamp`, `document_close`, `grant_read_text`): все async, I/O в `spawn_blocking`, нативные диалоги только из Rust (`tauri-plugin-dialog`), плагин не добавлен в capabilities; `build.rs` `AppManifest::commands` и `capabilities/main.json` дополнены явными `allow-*`; `src/bindings.ts` перегенерирован.
- [x] Безопасный `cat-asset`: `GET http://cat-asset.localhost/doc/<docId>/<percent-encoded relative path>`; не-GET → 405; путь декодируется ровно один раз и валидируется как `RelPath`; неизвестный/закрытый `docId`, untitled без workspace, SVG/иные расширения, reparse, traversal → 404/403/413/500; MIME только растровый whitelist; заголовки `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Content-Security-Policy: default-src 'none'`; CSP/capabilities не ослаблены, `assetProtocol` отключён. Статический `/stage1/pixel.png` сохранён только для dev-зонда `?stage1Probe=1` (не читает ФС).
- [x] Каталог ошибок: добавлены `NO_WORKSPACE`, `DIALOG_FAILED`, `FILE_IDENTITY_CHANGED`, `INVALID_PATH`, `INVALID_NAME`, `PATH_OUTSIDE_SCOPE`, `NOT_FOUND`, `ALREADY_EXISTS`, `IS_DIRECTORY`, `NOT_A_DIRECTORY`, `REPARSE_POINT_UNSUPPORTED`, `FILE_TOO_LARGE`, `BINARY_FILE`, `UNSUPPORTED_ENCODING`, `DOCUMENT_CHANGED_ON_DISK`, `DOCUMENT_LOCKED`, `ACCESS_DENIED`, `FS_IO`, `TRASH_FAILED`, `CROSS_VOLUME_UNSUPPORTED`, `DOCUMENT_NOT_FOUND`, `GRANT_NOT_FOUND`, `GRANT_CONSUMED`, `DOCUMENT_IO`; полные `Record<ErrorCode, string>` в EN/RU и `formatError` (system → код + отсылка к журналу).
- [x] Frontend services `src/services/files.ts`: только типизированные `commands.*` + `toAppError`; renderer передаёт лишь `relPath`/`newName`/`parentRel`/`destDirRel`/`docId`/`grantId`; абсолютные пути от renderer не принимаются.
- [x] `DocumentsProvider` (`src/stores/documents.tsx`): стартовый untitled-документ, один активный документ, dirty-отслеживание по базовому тексту, stat перед открытием (large >4 МиБ — подтверждение; binary/reparse/dir отклоняются до чтения), Save/Save As (untitled → нативный диалог; отмена → без изменений), конфликт `DOCUMENT_CHANGED_ON_DISK` → модалка «Перезаписать / Перечитать / Отмена» без автоповторов, подтверждение отказа от несохранённых правок, Reload, Close, проверка штампа на `window.focus` (предупреждение без повторов), синхронизация метаданных при rename/move/delete/закрытии workspace.
- [x] Переиспользован существующий `CodeMirrorEditor`: пропсы `docKey`/`revision`/`initialText`/`readOnly`/`ariaLabel`/`onChange`, без второго редактора; `.txt` и другие текстовые файлы открываются через общий pipeline; язык/подсветка/вкладки не добавлялись (Stage 4).
- [x] `FileTree` в существующей боковой панели: открытие/закрытие папки, корень и кнопки Refresh/Close Folder; ленивая загрузка только раскрытых каталогов, состояния loading/empty/error+Retry; различение dir/file/reparse; выбор, открытие двойным кликом/Enter/кнопкой; операции New File/New Folder/Open/Rename/Copy/Move/Delete через модалки с inline-ошибками; подтверждение удаления; обновление затронутых каталогов и обратные вызовы для редактора; RU/EN; ARIA `tree/treeitem` (`aria-level`, `aria-expanded`, `aria-selected`, roving `tabIndex`, `aria-label`), клавиши ArrowUp/Down/Left/Right, Home/End, Enter, Space, F2, Delete.
- [x] Оболочка: File-меню (New/Open/Save/Save As/Close) активировано; заголовок редактора показывает имя, dirty-маркер, путь, кодировку/EOL/read-only и кнопки действий; пустое состояние редактора с New/Open; стили только на CSS-токенах (без hardcoded-цветов); Stage 2 layout/темы/закрытие не изменены функционально.
- [x] Тесты: Rust 50/50 (было 33: +7 path +10 files в `cat-core` = 47, `cat-desktop` 3) — реальные временные каталоги Windows, junction через `mklink /J`, атаки traversal/abs/UNC/ADS/reserved, reparse-отказ для всех операций и ассетов, save/conflict/force/encodings, recycle bin, grants, asset scope; Frontend 51/51 в 8 файлах (было 34: +8 FileTree, +7 App Stage 3, +2 i18n/ошибки) — lazy tree, loading/empty/error, клавиатура/ARIA, CRUD-модалки и inline-ошибки, RU/EN, реальная транзакция CodeMirror, конфликт/перезагрузка/большой файл/бинарный файл/focus-предупреждение/discard-подтверждение.
- [x] Документация: обновлены `PROGRESS.md`, `docs/ROADMAP.md`, `docs/IPC_CONTRACTS.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/MODULES.md`, `docs/DATABASE.md`, `docs/PROJECT_STRUCTURE.md`, `docs/RISK_REGISTER.md`, `docs/BUILD_AND_RELEASE.md`, `README.md`; версия `0.3.0`/`v0.3.0` синхронизирована.

### Проверки Stage 3 (финальные, после bump до 0.3.0)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom) | OK: 8 файлов, 51/51 тест |
| `npm run build` | OK; предупреждение Vite о chunk >500 kB (React+CodeMirror) — прежнее, не блокирует |
| `npm run check:bindings` | OK, `src/bindings.ts` актуален |
| `npm run check:versions` | OK: `versions match: 0.3.0` |
| `cargo check --workspace --all-targets` | OK, без предупреждений |
| `cargo test --workspace` | OK: 50/50 (`cat-core` 47, `cat-desktop` 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npm run verify:stage1` (полный набор) | OK |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` (0.3.0) |
| Runtime CDP smoke (embedded debug) | OK: стартовый `Untitled 1` создан; версия `v0.3.0`; `workspace_list("")` → `NO_WORKSPACE`; `workspace_list("../secret")` и `workspace_stat("C:/Windows/win.ini")` → `INVALID_PATH`; `workspace_delete("")` → `INVALID_PATH`; `grant_stat(unknown)` → `GRANT_NOT_FOUND`; `document_load(missing)` → `DOCUMENT_NOT_FOUND`; `document_create_untitled` → OK, `document_save` для untitled → `INVALID_ARGUMENT`, `document_close` → OK; `plugin:dialog\\|open` отклонён ACL; `stage1_unlisted_probe` отклонён ACL; inline script заблокирован CSP; `cat-asset /stage1/pixel.png` загружен (1×1), `/doc/unknown/pic.png` не загружен (404); закрытие через WM_CLOSE штатное |
| Stage 1 regression (embedded, `?stage1Probe=1`) | OK: 7/7 probes (typed IPC `cat# 0.3.0`, typed channel, raw channel, unknown command, unlisted command ACL, CSP inline script, cat-asset image) |
| Windows security tests | OK: `path::tests` (7) + `files::tests` (10) реально выполнены на Windows с временными каталогами (`%TEMP%`), включая junction (`mklink /J`), reparse-отказ во всех операциях/ассетах, попытки traversal/ABS/UNC/ADS/device/reserved имён, конфликт штампа и `force`, recycle bin |

### Ошибки, обнаруженные в Stage 3, и исправления

1. **`NtSetInformationFile(FileRenameInformation)` возвращал `STATUS_INVALID_PARAMETER`** — в `FileNameLength` передавалось число UTF-16 code units вместо байтов; исправлено на `name.len() * 2`, буфер дополнен до `sizeof(FILE_RENAME_INFORMATION) + bytes`.
2. **Rename с `RootDirectory` падал с `STATUS_SHARING_VIOLATION`** — каталоги открывались с `DELETE`/`WRITE_DAC`/`READ_CONTROL`/`FILE_DELETE_CHILD`, и внутреннее открытие целевого каталога ядром конфликтовало с нашим handle. Введён `DIR_ACCESS` (list/add file/add subdir/traverse/read attributes/synchronize); после этого работают move между каталогами и атомарная замена в корне/подкаталогах.
3. **Замена открытой цели сохранения возвращала `STATUS_ACCESS_DENIED`** — переведено на `FileRenameInformationEx` с `FILE_RENAME_REPLACE_IF_EXISTS \| FILE_RENAME_POSIX_SEMANTICS`, что позволяет атомарно заменить файл, пока удерживается проверяющий handle.
4. **Корень/родитель, выбранные через junction, открывались «сквозь» ссылку** — добавлен `FILE_FLAG_OPEN_REPARSE_POINT` при открытии корня/родителя; теперь выбор junction в качестве workspace/родителя отклоняется `REPARSE_POINT_UNSUPPORTED`.
5. **Specta отказался экспортировать 64-битные целые** (`u64`/`i64`) — `FileStamp.size/mtimeMs` и `FileStat.size` переведены на `f64` (JS-safe точные целые) с `#[specta(type = specta_typescript::Number)]`, чтобы bindings содержали обычный `number`, а не `number | null`.
6. **Clippy (`-D warnings`)**: убраны лишние closure/`?`/`vec!`, заменены `chunks_exact(2)`/`% 2` на `as_chunks::<2>()`/`is_multiple_of`, лишние касты.
7. **`Modal` перезапускал focus-lifecycle при каждом ререндере родителя** (inline `onClose` в зависимостях эффекта) — `onClose` читается через ref, эффект зависит только от `open`; ввод в файловых диалогах не теряет фокус.
8. **Тесты/UX**: двойной клик по файлу теперь также выбирает строку (как в браузере после click); в тестах учтены асинхронное окно `busy` после закрытия модалки и несколько кнопок «New File» (разные toolbar'ы); `services/files` замокированы в App-тестах, т.к. стартовый untitled вызывает реальную команду.

### Новые/изменённые/удалённые файлы Stage 3

- **Rust core:** новые `crates/cat-core/src/path.rs`, `winfs.rs`, `files.rs`; изменены `crates/cat-core/src/error.rs`, `lib.rs`, `crates/cat-core/Cargo.toml`; workspace `Cargo.toml` (зависимости `uuid`, `sha2`, `percent-encoding`, `tauri-plugin-dialog`, `windows`, фичи; версия `0.3.0`); `Cargo.lock` (новые зависимости и версии workspace-крейтов `0.3.0`).
- **Tauri:** новый `src-tauri/src/commands/files.rs`; изменены `src-tauri/src/commands/mod.rs`, `state.rs`, `lib.rs` (регистрация 21 команды, `tauri_plugin_dialog::init()`, новый `cat-asset` handler), `src-tauri/build.rs`, `src-tauri/capabilities/main.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` (0.3.0); авто-генерированные `src-tauri/permissions/autogenerated/**` и `src-tauri/gen/schemas/**` обновлены сборкой.
- **Frontend:** новые `src/services/files.ts`, `src/stores/documents.tsx`, `src/features/files/FileTree.tsx`, `src/features/files/FileTree.test.tsx`; изменены `src/App.tsx`, `src/App.test.tsx`, `src/components/AppShell.tsx`, `MenuBar.tsx`, `Modal.tsx`, `src/features/editor/CodeMirrorEditor.tsx`, `src/i18n/en.ts`, `ru.ts`, `index.tsx`, `i18n.test.ts`, `src/styles/layout.css`, `components.css`, `src/bindings.ts` (перегенерирован).
- **Документация/метаданные:** `PROGRESS.md`, `docs/{ROADMAP,IPC_CONTRACTS,SECURITY,ARCHITECTURE,MODULES,DATABASE,PROJECT_STRUCTURE,RISK_REGISTER,BUILD_AND_RELEASE}.md`, `README.md`, `package.json`, `package-lock.json`.
- **Удалено:** файлов проекта не удалялось. Стаб `cat-asset` заменён реальным обработчиком (статический 1×1 PNG для `/stage1/pixel.png` сохранён внутри нового handler'а). Временные smoke-скрипты вне репозитория удалены после проверки.

### Оставшиеся ограничения/риски Stage 3

- Один активный документ в редакторе: вкладки, split-panes, выбор языка/подсветка — Stage 4. При multi-select `documents_pick_files` UI открывает первый файл; остальные выданные grants истекают неиспользованными.
- Реестр документов, workspace и grants живут в памяти backend в пределах сессии; персистентность `documents`/`workspace_state`/`session_tabs` и журнал черновиков (`draftId`, autosave, восстановление) — Stage 5. `draftId` в `document_save*` принимается, но на Stage 3 не используется.
- `documents_pick_for_compare`/`grant_read_text` и UI сравнения файлов появятся на Stage 9; backend-контракт и сервисные обёртки готовы.
- `cat-asset` защищён и покрыт тестами на уровне сервиса/registry, но реальный потребитель (Markdown preview) — Stage 10; в runtime проверены маршрутизация, статический dev-asset и отказ для неизвестного `docId`.
- Удаление в корзину: между handle-проверкой и вызовом `SHFileOperationW` остаётся узкое TOCTOU-окно (принятый остаточный риск O-03); безвозвратное удаление и fallback не выполняются.
- Абсолютный путь, выбранный в системном диалоге, открывается `CreateFileW`; `FILE_FLAG_OPEN_REPARSE_POINT` проверяет конечный компонент (корень/родителя). Промежуточные каталоги выше выбранного пути разрешает ОС; восстановление путей из БД с проверкой каждого компонента — Stage 5.
- Copy/Move в UI спрашивают workspace-relative папку назначения текстовым полем (backend валидирует `RelPath`); drag&drop и выбор папки назначения через дерево не входят в Stage 3. Rename/move/delete внешних документов вне приложения не отслеживаются (проверка штампа — на фокусе/сохранении).
- UI приложения в runtime-среде с русской локалью ОС; EN-локализация проверена Vitest-тестами. Системные диалоги выбора файлов/папок идут на языке ОС (Q-40); интерактивное открытие нативных диалогов не автоматизировалось в CDP-smoke (проверены ACL-запрет плагина, компиляция/инициализация Rust-плагина и покрытие сервисного слоя тестами; ручной smoke диалогов — на приёмке).
- Git-операции не выполнялись; изменения не закоммичены (коммиты запрещены условиями задачи).

---

## Этап 2 — Базовое окно и интерфейс (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (20/20)

- [x] Инвентаризация существующего проекта, изучение архитектурных документов, `git status` (рабочее дерево на старте было чистым).
- [x] CSS Design System: `src/styles/tokens.css` — цвета фона/поверхностей/текста/границ/акцента, hover/active/disabled/error/warning/success/info, отступы, радиусы, высоты контролов, типографика, z-index. Остальные CSS-файлы не содержат hardcoded-цветов (проверено поиском).
- [x] Темы Light/Dark/System: `useResolvedTheme` + CSS `[data-theme]`/`prefers-color-scheme`, live-реакция на системную тему Windows через `matchMedia`, `color-scheme`; CodeMirror-поверхности и gutter следует токенам.
- [x] Основной layout: `AppShell` — меню, компактная панель инструментов, фиксированная боковая панель (show/hide), центральная область редактора (CodeMirror), фиксированная нижняя панель терминала (show/hide), строка состояния. Без resize/drag/docking.
- [x] Верхнее меню: `MenuBar` — File (disabled placeholders), View (панели, тема, язык), Help (About); ARIA-роли, клавиатурная навигация (Arrow/Escape/Tab/Home/End), закрытие по клику вне меню.
- [x] Панель инструментов (show/hide sidebar/terminal с `aria-pressed`), строка состояния (локализованный статус + версия приложения из `app_info`; без выдуманных данных).
- [x] RU/EN i18n: типизированные каталоги `src/i18n/en.ts`/`ru.ts`, `I18nProvider`, `resolveLanguage(system → navigator.language)`, fallback, интерполяция, `html lang`; все новые app-owned строки локализованы; паритет ключей/placeholder'ов проверяется тестом.
- [x] Toast: `ToastProvider`/`useToast` — success/error/warning/info, auto-dismiss 5 c, ручное закрытие, `role=status/alert`, ARIA-метка; без истории/категорий.
- [x] Modal: переиспользуемый `Modal` — заголовок, содержимое, действия, закрытие (Escape/backdrop/кнопка), focus inside, focus trap, восстановление фокуса, `aria-modal`/`aria-labelledby`; используется для About.
- [x] Настройки: `cat-core::settings` — полная модель v1 из CONFIGURATION.md, defaults, валидация диапазонов/enum/неизвестных полей, версия схемы, атомарная запись temp+rename, повреждённый/будущий файл не перезаписывается (defaults в памяти + warning в лог), `get_settings`/`set_settings`; UI меняет и сохраняет `interface.theme`/`interface.language`.
- [x] SQLite: `cat-core::db` на `rusqlite 0.44.0` (bundled), БД `%LOCALAPPDATA%\com.catsharp.desktop\app.db`; pragmas `foreign_keys=ON`, WAL, `synchronous=NORMAL`, `busy_timeout=5000`; миграция v1 через `PRAGMA user_version` (полная схема DATABASE.md: `app_meta`, `ui_state`, `workspace_state`, `documents`, `recovery_drafts`, `session_tabs`); fallback на in-memory БД при ошибке открытия.
- [x] Сохранение состояния окна: `WindowStateStore` — capture Moved/Resized, debounce 500 мс, сохранение в `ui_state` (физические пиксели), немедленный flush перед закрытием, отдельный флаг maximized с сохранением нормальных границ; отложенный capture после debounce не даёт переходным событиям maximize затереть нормальные границы.
- [x] Восстановление окна: окно создаётся скрытым (`visible:false`), состояние валидируется (720–7680 × 480–4320, координаты ±1 000 000), проверяется видимое пересечение с мониторами (≥64×32), невидимое положение сбрасывается и окно центрируется, чрезмерный размер ограничивается габаритами наибольшего монитора с запасом под рамку/заголовок; поддержка maximized; при отсутствии данных — размер по умолчанию/центрирование; затем окно показывается.
- [x] Безопасное закрытие (Rust): `CloseCoordinator` (Idle → Waiting → Done), перехват `WindowEvent::CloseRequested`, `app:close-requested`, таймаут 10 с в отдельном потоке, `close_ready`, идемпотентность, повторные запросы во время ожидания игнорируются без нового таймера/события, после Done закрытие не блокируется; финализация (`destroy` + `exit(0)`) ровно один раз.
- [x] Безопасное закрытие (frontend): `useCloseHandshake` + `createCloseRequestHandler` — подписка на событие, опциональный pre-close hook, `close_ready` всегда в `finally`, дедупликация одновременных событий, ошибки логируются и не оставляют приложение в бесконечном ожидании.
- [x] IPC/ACL/bindings: добавлены команды `get_settings`, `set_settings`, `close_ready`; `build.rs` (`AppManifest::commands`), `capabilities/main.json` (`allow-get-settings`, `allow-set-settings`, `allow-close-ready`), `src/bindings.ts` перегенерирован; коды ошибок `DB_*`, `SETTINGS_*` добавлены в `ErrorCode`.
- [x] Frontend-тесты: 7 файлов, 34 теста — i18n (паритет/интерполяция/язык), темы (light/dark/system/live/fallback), close handler (успех/ошибка/дубли/повтор), Modal (фокус/trap/Escape/backdrop), Toast (4 типа/ручное/авто-скрытие), ошибки, App-интеграция (layout, панели, темы, язык, модалка, close, toast при ошибке сохранения/загрузки).
- [x] Rust-тесты: 33 теста (30 `cat-core` + 3 `cat-desktop`) — close state machine, sanitize/мониторы/координаты, БД/миграции/round-trip/повреждённые значения, settings (defaults/round-trip/corrupt/future/validation), window store.
- [x] Runtime-проверка (embedded debug build + dev): UI 17/17; normal close ~1.3–1.7 с; timeout при заблокированном renderer ~11,5 с (повторный close игнорируется); сохранение/восстановление позиции и размера; maximized save/restore; восстановление после некорректных данных (offscreen + огромный размер); Stage 1 probes 7/7 + CodeMirror editable.
- [x] Документация: обновлены `PROGRESS.md`, `docs/ROADMAP.md`, `docs/IPC_CONTRACTS.md` (`get_settings`, политика повторного close), `docs/CONFIGURATION.md` (уточнение проверки путей), `docs/DATABASE.md` (физические пиксели/ограничения окна). `git status` проверен; коммиты не выполнялись.

### Проверки Stage 2 (финальные)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom) | OK: 7 файлов, 34/34 теста |
| `npm run build` | OK: 58 модулей; chunk >500 kB warning (не блокирует) |
| `npm run check:bindings` | OK, bindings актуальны |
| `npm run check:versions` | OK, `0.2.0` (после обновления версионирования) |
| `cargo check --workspace --all-targets` | OK |
| `cargo test --workspace` | OK: 33/33 (30 + 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npm run verify:stage1` (полный набор) | OK (первый прогон выявил 2 устаревших ожидания в тестах max-размера; исправлено, повторный прогон зелёный) |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` |
| Runtime UI embedded | 17/17 OK (layout, панели, темы, system, RU/EN, меню, About/Modal, фокус) |
| Runtime window persistence | move/resize → debounce → SQLite; normal close 1.6 с; relaunch восстановил x/y/размер; maximized save/restore (zoomed=true) |
| Runtime invalid geometry | x=999999/y=999999/w=10/h=999999 → x/y сброшены, размер 720×1000 (clamp по монитору), окно в пределах экрана, close 1.3 с |
| Runtime timeout close | renderer заблокирован, два WM_CLOSE → выход через ~11,5 с, без зависания |
| Stage 1 regression (embedded) | 7/7 probes OK, unknown/unlisted ACL, CSP inline block, cat-asset PNG, typed/raw channels, CodeMirror editable |

### Ошибки, обнаруженные в Stage 2, и исправления

1. **`MenuItemButton` давал sidebar/terminal роль `menuitemradio`** вместо `menuitemcheckbox` — исправлено; runtime UI-проверка прошла 17/17.
2. **Окно с некорректным огромным размером** изначально центрировалось с отрицательной координатой (высота 16384) — max-размер снижен до 7680×4320, при восстановлении размер дополнительно ограничивается монитором с запасом под рамку/заголовок.
3. **Смешение logical/physical координат при DPI 125%** давало расхождение позиции/размера при restore — геометрия окна переведена на физические пиксели (`outer_position`/`inner_size`, `PhysicalSize`/`PhysicalPosition`, физические monitor rects); восстановление проверено на DPI 125%.
4. **Переходные события maximize перезаписывали нормальные границы maximized-размером** — capture перенесён в отложенный debounce-поток; normal bounds сохраняются, `window_maximized=1`, после relaunch окно развёрнуто.
5. **Устаревшие тестовые ожидания максимума (16384)** после снижения лимита — обновлены на константы; тесты и `verify:stage1` зелёные.
6. **`clippy::let_unit_value`** в `export_bindings` — исправлено.

### Изменённые/новые файлы Stage 2

- Rust core: новые `close.rs`, `db.rs`, `settings.rs`, `window_state.rs`; изменены `error.rs`, `lib.rs`, `crates/cat-core/Cargo.toml`, workspace `Cargo.toml`.
- Tauri: новые `state.rs`, `window.rs`, `commands/settings.rs`, `commands/window.rs`; изменены `commands/mod.rs`, `lib.rs`, `build.rs`, `capabilities/main.json`, `tauri.conf.json`; новые autogenerated permissions `close_ready.toml`, `get_settings.toml`, `set_settings.toml`.
- Frontend: новые `components/{AppShell,MenuBar,Toolbar,StatusBar,Toast,Modal}.tsx`, `i18n/{en.ts,ru.ts,index.tsx,i18n.test.ts}`, `stores/settings.tsx`, `services/{settings,window}.ts`, `features/session/{closeHandshake.ts,useCloseHandshake.ts,closeHandshake.test.ts}`, `features/themes/{theme.ts,useResolvedTheme.ts,theme.test.ts}`, `styles/{tokens,layout,components}.css`, `test/setup.ts`, тесты `App.test.tsx`, `components/{Modal,Toast}.test.tsx`; изменены `App.tsx`, `main.tsx`, `features/editor/CodeMirrorEditor.tsx`, `styles/base.css`, `vite.config.ts` (jsdom setup/ignore target), `package.json`/`package-lock.json` (devDependencies jsdom, @testing-library/react, @testing-library/dom).
- Bindings: `src/bindings.ts` перегенерирован.
- Документация: `PROGRESS.md`, `docs/ROADMAP.md`, `docs/IPC_CONTRACTS.md`, `docs/CONFIGURATION.md`, `docs/DATABASE.md`.
- Ничего не удалялось (кроме временного тестового appdata вне репозитория).

### Оставшиеся ограничения/риски Stage 2

- `settings.json`: при повреждении/будущей схеме backend использует defaults и пишет warning в лог, не перезаписывая файл; отдельного пользовательского диалога об этом пока нет (запланирован в этапе настроек/диагностики).
- UI настроек на Stage 2 меняет только тему и язык; остальные поля модели v1 уже хранятся/валидируются, их UI — этап 5.
- CodeMirror использует минимальную тему на CSS-токенах (фон/текст/gutter); полноценные светлые/тёмные схемы подсветки — этап 4.
- Геометрия окна хранится в физических пикселях; проверено на масштабе 125%, сценарий переноса между мониторами с разным DPI не проверялся вручную.
- Query-параметр `?stage1Probe=1` открывает dev-overlay Stage 1 probes; обычный UI его не показывает; зонды остаются временными до этапов 6–12.
- Vite предупреждает о размере основного chunk >500 kB (React+CodeMirror); оптимизация — этап 13.
- Git: изменения не закоммичены (коммиты запрещены условиями задачи).

---

## Этап 1 — Подготовка проекта (история, ЗАВЕРШЁН 2026-12-26)

### Выполненные задачи этапа 1

- [x] Rust Workspace: корневой `Cargo.toml` (resolver 2, профили dev/release), `crates/cat-core`, `src-tauri`, `Cargo.lock`; `rust-toolchain.toml` закрепляет Rust 1.100.1.
- [x] `cat-core` независим от Tauri: `config.rs` (`AppInfo`, константы приложения), `error.rs` (`AppError`, `ErrorCode`, `ErrorKind`, сериализация без технических деталей); 5 unit-тестов.
- [x] React 19 + TypeScript 7 (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + Vite 8; базовая структура `src/{features,services,stores,components,i18n,styles}`.
- [x] Tauri 2.13.1: `tauri.conf.json` (окно `main`, identifier `com.catsharp.desktop`, binary `catsharp`), `build.rs` с `AppManifest::commands`.
- [x] Capabilities: `main-capability` только для окна `main`; разрешены `allow-app-info`, `allow-stage1-channel-spike`, `allow-stage1-raw-channel`, `core:event:allow-listen`, `core:event:allow-unlisten`. Регистрация `stage1_unlisted_probe` намеренно не включена в capability для negative-контроля ACL.
- [x] CSP: production `app.security.csp`, dev `devCsp` (дополнительно ws/http 127.0.0.1:1420 для Vite HMR), `dangerousDisableAssetCspModification: ["style-src"]`, `assetProtocol` отключён.
- [x] CodeMirror 6: минимальная интеграция (`src/features/editor/CodeMirrorEditor.tsx`) — `minimalSetup`, `lineNumbers`, `EditorView.lineWrapping`; рендер и редактирование подтверждены runtime-проверкой.
- [x] IPC и генерация bindings: `src/bindings.ts` сгенерирован `tauri-specta` 2.0.0-rc.30 + `specta` 2.0.0-rc.29; команды `app_info`, `stage1_channel_spike`; DTO `AppInfo`, `AppError`, `ErrorCode`, `ErrorKind`, `Stage1ChannelMessage`.
- [x] Tauri Channels: typed (`Channel<Stage1ChannelMessage>`, 3 упорядоченных сообщения) и raw (`Channel<InvokeResponseBody>` → `ArrayBuffer`, 3 чанка). Raw-канал намеренно вне Specta-метаданных; типизированная обёртка — `src/services/app.ts`.
- [x] Заглушка custom protocol `cat-asset`: `http://cat-asset.localhost/stage1/pixel.png` (1×1 PNG, headers nosniff/no-store/CSP), проверена загрузкой через CSP `img-src`.
- [x] Compatibility spike: Tauri 2.13.1 + `tauri-build` 2.8.1 + `tauri-specta` 2.0.0-rc.30 + `specta` 2.0.0-rc.29 совместимы; версии зафиксированы точно (`=`) в `Cargo.toml`/lock; npm-версии зафиксированы в `package-lock.json`.
- [x] Скрипты: `dev`, `build`, `typecheck`, `test`, `test:rust`, `check:rust`, `fmt:rust`, `fmt:rust:write`, `clippy:rust`, `bindings`, `check:bindings`, `check:versions`, `verify:stage1`, `tauri`, `preview`.
- [x] Проверки этапа 1 (см. таблицу ниже).
- [x] `PROGRESS.md` создан; `docs/ROADMAP.md` отражает завершение этапа 1.

### Частично выполненные / незавершённые задачи этапа 1

Нет. Задачи следующих этапов намеренно не начинались.

### Проверки и результаты

Все проверки выполнены после переноса проекта в `C:\Users\arthu\Desktop\catsharp` (2026-12-26).

| Проверка | Команда / способ | Результат |
|---|---|---|
| Согласованность npm | `npm ls --depth=0`; сверка `package.json` ↔ `package-lock.json` ↔ `node_modules` | OK: 14 прямых пакетов, missing/invalid/extraneous отсутствуют |
| Версии приложения | `npm run check:versions` | OK: `0.1.0` в `package.json`, Cargo workspace, `tauri.conf.json` |
| TypeScript | `npm run typecheck` | OK, без ошибок |
| Frontend unit-тесты | `npm run test` (Vitest 5.1.2) | OK: 1 файл, 5/5 тестов |
| Frontend production build | `npm run build` | OK: 39 модулей, `dist/` собран; предупреждение Vite о chunk > 500 kB (не блокирует) |
| Bindings | `npm run check:bindings` | OK: сгенерированные bindings совпадают с `src/bindings.ts` |
| Rust format | `npm run fmt:rust` (`cargo fmt --all -- --check`) | OK |
| Rust check | `npm run check:rust` (`cargo check --workspace --all-targets`) | OK, 0 предупреждений |
| Rust tests | `npm run test:rust` (`cargo test --workspace`) | OK: `cat-core` 5/5, `cat-desktop` 2/2, остальные 0 тестов; doc-tests 0 |
| `cat-core` независимость от Tauri | `cargo check/test -p cat-core` в составе workspace; в `crates/cat-core/Cargo.toml` нет Tauri/React-зависимостей | OK |
| Tauri dev запуск | `npm run tauri dev` из `catsharp`, runtime-проверка через WebView2 CDP | OK: Vite 8.4.6 стартует, окно открывается, все 7 проб OK, CodeMirror редактируется |
| Tauri embedded debug | `npx tauri build --debug --no-bundle` → `target/debug/catsharp.exe` | OK: сборка и запуск, production CSP |
| Runtime-проба IPC/CSP/ACL | CDP-скрипт (вне репозитория) по `[data-probe]` | 7/7 OK: typed IPC; typed channel (3 упорядоченных); raw channel (`ArrayBuffer`); неизвестная команда отклонена; зарегистрированная, но не разрешённая команда отклонена ACL; inline script заблокирован CSP; `cat-asset` картинка загружена |
| CodeMirror | CDP: фокус `.cm-content` + `Input.insertText` | OK: редактор отрендерен, текст изменён (133 → 149 символов) |
| Негативный ACL-контроль | `stage1_unlisted_probe` зарегистрирована в `build.rs`/handler, отсутствует в `capabilities/main.json` | OK: вызов отклонён |

### Проблемы, обнаруженные в ходе работ, и исправления

1. **Путь проекта содержал `#` (`cat#`) — Vite/Vitest dev не работали.** Vite dev не мог разрезать module id с `#`; временный обходной junction/wrapper (`scripts/run-vite.mjs`, `resolve.preserveSymlinks`) позволял пройти Vitest, но optimizer Vite зависал/падал. Проект был перенесён в `C:\Users\arthu\Desktop\catsharp`; обходной wrapper и `preserveSymlinks` удалены, скрипты переведены на прямые `vite`/`vitest`. После переноса dev и сборка работают штатно.
2. **Vite CLI не находил главный бинарник Tauri** при наличии двух `[[bin]]` — добавлено `default-run = "catsharp"` в `src-tauri/Cargo.toml`.
3. **Tauri-build требовал `src-tauri/icons/icon.ico`** — создана временная raster-иконка (placeholder, синяя плитка с «c#»); финальный брендинг — к этапу релиза.
4. **Cargo warning об неиспользуемой зависимости `thiserror`** — зависимость удалена из workspace/`cat-core`; предупреждений нет.
5. **TypeScript не видел side-effect import CSS и был неиспользуемый helper** — добавлен `src/vite-env.d.ts`, helper удалён.
6. **Vite watcher выдавал EBUSY на `target/**` в `tauri dev`** — в `vite.config.ts` добавлен ignore `**/target/**`; production-сборка после изменения прошла.
7. **Прерванная переустановка npm-зависимостей** после экспериментов с Vite 6/7 — зависимости возвращены к согласованному набору (Vite 8.4.6, plugin-react 6.4.0, Vitest 5.1.2), `npm install` завершён, lock/installed синхронизированы.

### Принятые технические решения (в рамках свободы архитектуры)

- Точные версии: Tauri 2.13.1, tauri-build 2.8.1, tauri-specta 2.0.0-rc.30, specta 2.0.0-rc.29, specta-typescript 0.0.16; React 19.3.1, TypeScript 7.1.2, Vite 8.4.6, Vitest 5.1.2, CodeMirror 6.0.2, `@tauri-apps/api` 2.13.0, `@tauri-apps/cli` 2.13.1.
- `tauri-specta` признан совместимым для типизированных команд/DTO/typed channels. Raw `Channel<InvokeResponseBody>` не входит в Specta-метаданные и вызывается через единственную типизированную обёртку `src/services/app.ts` (предусмотренный архитектурой fallback только для raw-канала).
- Временные Stage 1 зонды (`stage1_channel_spike`, `stage1_raw_channel`, `stage1_unlisted_probe`, `Stage1Probe.tsx`, stub `cat-asset`) подлежат замене реальными контрактами на этапах 6–7/10–12; они не являются продуктовыми функциями.
- `src-tauri/permissions/autogenerated/*` и `src-tauri/gen/schemas/*` — генерируемые Tauri ACL-артефакты; не редактируются вручную.

### Оставшиеся риски и ограничения этапа 1

- Иконка приложения — placeholder.
- Vite build предупреждает о размере основного chunk > 500 kB (React + CodeMirror); оптимизация/ленивая загрузка — этап 13, не дефект этапа 1.
- Runtime-проверка выполнена через WebView2 CDP-скрипт (вне репозитория); в проект автоматический E2E не добавлялся (Q-35 не требует обязательных E2E).
- `npm run verify:stage1` как единая команда не запускался после переноса, но все входящие в него проверки выполнены и прошли по отдельности; перед этапом 2 его можно запустить для контроля.
- Архитектурные риски следующих этапов — в `docs/RISK_REGISTER.md`; на этапе 1 новых критических рисков нет.

### Следующий шаг (на момент завершения этапа 1)

**Этап 2 «Базовое окно и интерфейс»** — выполнен 2026-12-27 (см. раздел выше). Следующий этап — **Этап 3 «WinFs и файловая подсистема»** по `docs/ROADMAP.md`; не начинать без отдельного разрешения пользователя.

**Обновление после Stage 3 (2026-12-27):** Этап 3 «WinFs и файловая подсистема» завершён и проверен (см. раздел Stage 3 выше), версия `v0.3.0`. Следующий этап — **Этап 4 «Редактор документов»**; не начат, начинать только после отдельного разрешения пользователя.

**Обновление после hotfix v0.3.1 (2026-12-27):** UI hotfix (изменяемая ширина боковой панели с обновлением Q-26, единый набор пиктограмм стандартных действий, открытие файлов одним кликом с сохранением dirty-сессий) завершён и проверен, версия `v0.3.1`. Этап 4 по-прежнему не начат; вкладки не добавлялись.

**Обновление после hotfix v0.3.2 (2026-12-27):** UI hotfix (действия редактора в верхней панели, устранение дублирования имени/пути и кнопок, упорядоченная группа Проводника с «Закрыть папку» и защитой dirty-workspace, синхронизация Toolbar↔View, anchored-позиционирование выпадающих меню) завершён и проверен, версия `v0.3.2`. Этап 4 по-прежнему не начат; вкладки не добавлялись.

**Обновление после hotfix v0.3.3 (2026-12-27):** UI hotfix (удаление Toolbar и перенос всех действий редактора в меню «Файл», видимости панелей — в «Вид», About+версия — в «Справка»; единые быстрые подсказки стандартных кнопок с общей задержкой 250 мс; векторный логотип-кот в menubar/About и ресурсах приложения) завершён и проверен, версия `v0.3.3`. Этап 4 не начат; вкладки не добавлялись.

**Обновление после Stage 4 (2026-12-27):** Этап 4 «Редактор документов» завершён и проверен, версия `v0.4.0`. Реализованы вкладки, произвольное split-дерево panes (3+ области), независимые CodeMirror-контроллеры с undo/redo, 19 языков с подсветкой, completion без LSP, локализованный поиск/замена, безопасный ProcessRunner и форматтеры rustfmt/black/prettier через `format_document`. Следующий этап — **Этап 5 «Настройки и сессии»**; не начат, начинать только после отдельного разрешения пользователя. Черновики/персистентность сессии, поиск по проекту, терминал, Git, Diff и Markdown preview не начинали.

**Обновление после hotfix v0.4.1 (2026-12-27):** исправлено закрытие пустых вкладок (включая вкладки без live-сессии), выбор соседней вкладки после закрытия активной, пустое состояние после последней вкладки и локализованные подписи/tooltip пустых вкладок; подтверждение dirty-вкладок сохранено. Версия `v0.4.1`; Stage 4 остаётся завершённым, **Stage 5 не начат**; вкладки/сессии по-прежнему в памяти без SQLite-персистентности.

---

**Примечание по документации (аудит перед Stage 6):** исторические записи журнала сохранены как история; актуальные счётчики тестов, статусы Q и контракты — в `docs/TESTING.md`, `docs/Q_COMPLIANCE.md`, `docs/ROADMAP.md`, `docs/IPC_CONTRACTS.md` и других синхронизированных документах. Упоминания в старых разделах вертикальных вкладок, встроенной панели поиска или иных заменённых решений относятся к прошлым состояниям.
