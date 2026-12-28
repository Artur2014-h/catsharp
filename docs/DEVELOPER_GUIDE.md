# cat# — Руководство разработчика

Актуально для **v0.7.0 (Stage 1–7 + hotfix v0.3.1–v0.3.3/v0.4.1/v0.5.1/v0.5.2)**. Исходный код проекта существует и развивается по `docs/ROADMAP.md`; Stage 7 реализован, следующий объединённый Stage 8–9 «Tool Views + Git + Diff» не начат; версия метаданных обновлена до `0.7.0`. Архитектурные границы обязательны, пока пользователь явно не изменил Q-01—Q-43.

## 1. Предварительные условия

Windows 10/11 x64, Rust 1.100.1 (зафиксирован в `rust-toolchain.toml`), Node.js LTS + npm, MSVC build tools, WebView2 Runtime, Tauri CLI 2 (devDependency), для MSI — WiX через Tauri CLI (Planned — Stage 15). Git, PowerShell/CMD, formatters — внешние необязательные инструменты.

## 2. Текущее состояние и быстрый старт

Stage 1–7 реализованы (см. `PROGRESS.md` и `docs/ROADMAP.md`): workspace из `crates/cat-core` и `src-tauri`, frontend Vite/React/TS, SQLite schema v2, `settings.json` v1, файловые операции WinFs, редактор с 19 языками, вкладки/split, темами, поиском в документе, форматированием, сессией и черновиками, поиск по проекту, встроенный терминал (xterm/ConPTY).

Текущая структура и зависимости описаны в `docs/PROJECT_STRUCTURE.md` (§1 — фактическое дерево Stage 1–7, §2 — планируемые модули Stage 8–15, §3 — фактические и планируемые зависимости). Не создавать будущие модули/файлы раньше соответствующего этапа Roadmap.

Основные команды: `npm run dev`, `npm run tauri dev`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run bindings`, `npm run check:bindings`, `npm run check:versions`, `npm run check:rust`, `npm run test:rust`, `npm run fmt:rust`, `npm run verify:stage1`; Rust-команды — `cargo test -p cat-core`, `cargo test --workspace`, `cargo check --workspace --all-targets`, `cargo fmt --all -- --check`, `cargo clippy --workspace --all-targets -- -D warnings`.

## 3. Правила кода

- **Границы:** системные операции — только `cat-core`/`src-tauri`; React не импортирует `@tauri-apps/api` напрямую (только `src/services/`); компоненты не вызывают `invoke`. В `cat-core` нет типов Tauri.
- **Пути:** в командах нет абсолютных путей от renderer (кроме валидируемых полей настроек). Не использовать `std::fs` с путями, полученными из пользовательского ввода/relPath; только `WinFs`/handle-relative операции. Не добавлять canonicalize+starts_with как проверку безопасности. Новые файловые операции обязаны иметь тест на traversal/reparse/TOCTOU-модель.
- **Ошибки:** новые коды добавляются в `ErrorCode` (`crates/cat-core/src/error.rs`) и оба каталога `enErrors`/`ruErrors` (`src/i18n/en.ts`, `src/i18n/ru.ts`); тест полноты обязателен. Никаких `map_err(|e| e.to_string())` в командах; технические детали — в `tracing`, не в `AppError`. `ErrorBoundary`/`log_frontend`/файловый журнал — Planned — Stage 12 (не считать их существующими).
- **Контракты:** DTO в `cat-core`/`src-tauri` с `specta::Type`/`Serialize`/`Deserialize`; после изменения — `npm run bindings` и `npm run check:bindings`. Не редактировать `src/bindings.ts` вручную.
- **Процессы:** только через `ProcessRunner` (`crates/cat-core/src/process.rs`); без `Command::new("cmd").arg("/c")`, без shell-строк; фиксированные подкоманды/флаги; новые флаги formatters проверяются на реальных версиях и документируются в SECURITY.md. Внешние инструменты запускаются без `.cmd`-шимов, с фиксированным cwd, ограниченными stdout/stderr, timeout/отменой и Job Object kill-on-close; проектные конфиги инструментов не читаются.
- **Потоки:** для высокой пропускной способности — `Channel` (как в Stage 6 `Channel<SearchEvent>` и будущих потоковых подсистемах), не Tauri events. Новые events допустимы только для редких уведомлений и должны быть в capability/контракте.
- **CSP/capabilities:** не расширять без необходимости; не включать `core:default`, `fs`, `shell`, `http`, `assetProtocol`; не добавлять remote-источники.
- **Документы/данные:** не помещать контент документов в SQLite/логи/бэкапы. Любая новая таблица — миграция + тест; любое новое поле settings — валидация/дефолт/миграция/документация.
- **Q-ограничения:** не добавлять LSP, плагины, Tree-sitter, индексатор, auto-update, auto-retry/rollback, move/dock панелей, multi-root, кастомные темы и т.п. без отдельного согласования. Resize левой боковой панели разрешён обновлением Q-26 (v0.3.1) и использует только переиспользуемый `ResizableSidePanel`/`useResizablePanel`; новые разделы на том же месте подключаются к этому механизму, а не создают собственный.
- **Пиктограммы:** стандартные действия на компактных кнопках — общепринятые пиктограммы из единого `src/components/icons.tsx`; названия разделов и пункты меню остаются текстовыми; важные действия могут сочетать текст и иконку; опасные действия остаются понятными. Каждая иконка-кнопка имеет локализованный `aria-label`, подсказку, клавиатурный доступ и видимый focus. Логотип приложения — inline SVG `CatLogoIcon` (`currentColor`) в едином наборе; ресурсы `src-tauri/icons/{icon.svg,icon.png,icon.ico}` обновлены на силуэт кота в v0.3.3.
- **Единственное место действия:** у команды один обработчик и один основной видимый элемент управления. Отдельной панели инструментов нет (удалена в v0.3.3): действия редактора — пункты меню «Файл» (New File, Open File…, Save, Save As…, Reload, Close document; также импорт/экспорт настроек и «Настройки…»), видимость панелей — `menuitemcheckbox` меню «Вид» с реальным show/hide, в «Справка» — About и существующая версия; тема и язык — в окне настроек (v0.5.2), не в меню «Вид». Исключение v0.5.2: для пустой вкладки без документа в правом верхнем углу области редактора показывается кнопка закрытия пустой вкладки, использующая существующий `closeTab`; для редакторов с документом команды так не дублируются. `FileTree` сохраняет собственную группу иконок для операций с workspace. В заголовке документа имя показывается один раз, путь — только каталог без повтора имени (`documentDirectoryHint`).
- **Подсказки:** стандартные кнопки используют единый `TooltipProvider`/`useTooltip` (`src/components/Tooltip.tsx`) с одной задержкой `TOOLTIP_DELAY_MS` и одним общим таймером; не создавать локальные таймеры/настройки задержки в компонентах. Подсказка доступна с клавиатуры (focus), скрывается при уходе/blur/mousedown/Escape/scroll/resize, не оставляет устаревший текст при быстром перемещении и связывается через `aria-describedby`. Вне провайдера допустим fallback на нативный `title`.
- **Редактор и вкладки (Stage 4; v0.5.1/v0.5.2):** раскладка — чистая модель `src/features/editor/layout.ts` (панели-области в дереве split без лимита 2; вкладки упорядочены, один `docId` — одна вкладка; `SplitNode.ratio`). Вкладки только горизонтальные, drag-reorder; вертикальные удалены v0.5.2, `tabs.vertical` — legacy-поле, игнорируется. CodeMirror-контроллеры живут в `EditorViewPool` по одному на вкладку и не пересоздаются при переключении/переносе между областями; закрытие вкладки освобождает контроллер. Языки добавляются только через `languages.ts` (ID, расширения, lazy loader, i18n label, тесты); ручной override — `languageOverride` вкладки. Завершённость/настройки редактора переконфигурируют Compartments, а не пересоздают состояние. Поиск в документе — модальное окно `FindReplaceModal.tsx` + `search.ts` (v0.5.1; встроенная панель CM удалена). Completion — только встроенный `completion.ts` (без LSP/Tree-sitter). Тема/язык применяются из настроек после Save.
- **Сессия и черновики (Stage 5):** `DocumentsProvider` — единственный владелец фронтенд-сессии (layout/вкладки/dirty/панели/sidebar width/автосохранение); `sessionLayout.ts` строит канонический снимок без путей/контента, `DraftJournal` сериализует операции черновика на документ и не отправляет патчи до подтверждённого `draft_begin`. Не хранить текст документов/черновиков в SQLite, сторе или логах; новые поля `settings.json` требуют валидации/дефолта/миграции/документации (текущая схема остаётся v1); новые поля состояния сессии — через SQLite-миграцию `vN→vN+1` и тест миграции. При добавлении команд сессии обновлять `session.rs` DTO, `commands/session.rs`, `build.rs`, capability и `src/bindings.ts`.
- **Будущие подсистемы:** Tool Views + Git + Diff (объединённый Stage 8–9), Markdown preview (Stage 10), Diagnostics/logging/updates/backup (Stage 12), release-скрипты (Stage 15) — пока не реализованы; при работе над ними сначала синхронизировать соответствующие разделы документации и не выдавать плановые контракты за существующие. Keybindings Q-22 частично: поле в схеме и проверка непустоты, без применения; этап реализации не назначен.
- **Выпадающие меню/поповеры:** использовать переиспользуемый `useAnchoredPosition`/`computeAnchoredPosition` (`src/components/AnchoredPopup.tsx`): позиционирование относительно триггера, переворот вверх/сдвиг влево/удержание в границах окна, пересчёт при resize; закрытие по Escape/клику вне и клавиатурная навигация обязательны. Не создавать отдельную систему позиционирования для каждого меню.

## 4. Как добавить язык

1. Добавить запись в языковой реестр (MODULES.md): ID, расширения, label-ключ RU/EN, lazy loader, completion provider (если есть).
2. Убедиться, что группа Q-07 не размывается; обновить таблицу в MODULES.md/Q_COMPLIANCE.md при изменении состава.
3. Для отсутствующего официального пакета — StreamLanguage; не тянуть Tree-sitter/LSP.
4. Тесты: определение по расширению, ручной override, загрузка, подсветка (smoke), отсутствие падения для пустого/большого файла.

## 5. Как добавить команду

1. DTO + сервис в `cat-core` (без Tauri) + unit/integration тест.
2. Тонкая `#[tauri::command] async fn` в `src-tauri/commands`, возврат `Result<_, AppError>`; валидация ID/входа; тяжёлая работа — в `spawn_blocking`.
3. Добавить в `AppManifest::commands` (`src-tauri/build.rs`), capability `allow-<command>` (`src-tauri/capabilities/main.json`), регистрацию в `collect_commands!`/`generate_handler!` и `src/bindings.ts` (генерацией).
4. `npm run bindings`, обёртка в `src/services`, тест IPC (разрешена/запрещена), запись в IPC_CONTRACTS.md.

## 6. Как добавить/изменить formatter

1. Только по решению пользователя (Q-23); проверить реальный `--help` установленной версии.
2. Отдельный профиль аргументов, без общих «универсальных» флагов; изоляция проектного конфига; stdin→stdout; лимиты/таймаут/отмена.
3. Тест аргументов на fake executable, тест ошибок/лимитов; обновить SECURITY.md и CONFIGURATION.md (если меняются настройки).

## 7. Работа с документацией

- Документы в `docs/` — единый согласованный комплект. Изменение контракта/схемы/команды требует синхронного обновления IPC_CONTRACTS, DATABASE/CONFIGURATION, MODULES, SECURITY, TESTING, ROADMAP/RISK_REGISTER и Q_COMPLIANCE (если затрагиваются Q).
- Открытые вопросы из RISK_REGISTER.md не «решать молча»: временное поведение явно помечается в CONFIGURATION/ARCHITECTURE/RISK_REGISTER.
- Не заявлять, что документ/функция реализованы, пока кода нет; будущие возможности помечать `Planned — Stage N` и отделять от фактического состояния.
- Версионирование — по `BUILD_AND_RELEASE.md` §6: Pre-release `v0.{stage}.{hotfix}` (semver в метаданных без `v`); версия этапа устанавливается только после его завершения и проверки; переход на `v1.0.0` — только после Stage 15 и отдельного утверждения. Синхронно обновляются `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`; `npm run check:versions` проверяет `package.json`, `Cargo.toml [workspace.package]` и `tauri.conf.json` (lock-файлы синхронизируются отдельно).

## 8. Тестирование и локальные команды

- Rust-тесты inline в модулях (`#[cfg(test)]`); отдельного `tests/` пока нет. Frontend-тесты colocates (`*.test.ts(x)`). Текущее статическое количество: Rust 91 `#[test]` (`cat-core` 88, `cat-desktop` 3), frontend 27 файлов/178 кейсов; это не означает, что все они пройдены в v0.7.0 — см. TESTING.md и PROGRESS.md.
- Полный frontend-прогон на ограниченной машине выполняется `npx vitest run --pool=forks --maxWorkers=1 --reporter=dot`; целевые прогоны — через `npx vitest run <files>`. Не выдавать таймаут запуска worker'ов за падение тестов.
- Локальные команды (из `package.json`): `npm run dev` · `npm run tauri dev` · `npm run build` (`tsc -b && vite build`) · `npm run typecheck` (`tsc -b --pretty false`) · `npm run bindings` · `npm run check:bindings` · `npm run check:versions` · `npm run test` · `npm run test:rust` · `npm run check:rust` · `npm run fmt:rust` · `npm run fmt:rust:write` · `npm run clippy:rust` · `npm run verify:stage1`. Команды `verify`, `verify-build`, `--self-test --report` и release-скрипты — Planned — Stage 15 (в Stage 1–5 отсутствуют).

## 9. Безопасность при разработке

- Не запускать неизвестные проектные Git hooks/formatters/скрипты при тестировании на реальных репозиториях; тестовые репозитории — только временные.
- Не добавлять сбор credentials, сетевые запросы кроме update check (Planned — Stage 12), телеметрию.
- Не коммитить `drafts/`, `app.db`, `logs/`, `dist/`; проверить `.gitignore` при изменениях.
