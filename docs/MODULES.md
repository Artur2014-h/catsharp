# cat# — Модули

Каждая подсистема имеет одну зону ответственности. Системная логика не дублируется во frontend; UI не выполняет файловых/процессных/сетевых операций.

## 1. Editor

- **Где:** `src/features/editor`, `crates/cat-core/src/formatters`, `crates/cat-core/src/process`.
- **Ответственность:** CodeMirror-контроллер на открытую вкладку; документы в `EditorState`; split-дерево panes; вкладки; язык/подсветка; автодополнение; поиск/замена в документе; undo/redo; запуск форматирования.
- **Границы:** файловый ввод-вывод, черновики и сохранение — Documents/Session; форматирование текста — backend (`format_document`); персистентность раскладки/вкладок — `cat-core/session` + `DocumentsProvider` (Stage 5).
- **Языковой реестр (16 групп Q-07 → 19 внутренних ID):**

| Группа Q-07 | Внутренние ID | Расширения (основные) | Парсер CM6 |
|---|---|---|---|
| Rust | `rust` | `.rs` | `@codemirror/lang-rust` |
| C и C++ | `c`, `cpp` | `.c`, `.h`; `.cpp`, `.cc`, `.cxx`, `.hpp`, `.hh`, `.hxx` | `@codemirror/lang-cpp` для обоих; отдельные ID и ручной выбор |
| C# | `csharp` | `.cs` | StreamLanguage (clike C#) |
| Python | `python` | `.py`, `.pyw` | `@codemirror/lang-python` |
| JavaScript и TypeScript | `javascript`, `typescript` | `.js`, `.mjs`, `.cjs`, `.jsx`; `.ts`, `.mts`, `.cts`, `.tsx` | `@codemirror/lang-javascript` (варианты JS/TS/JSX/TSX в языке, не отдельные ID) |
| HTML и CSS | `html`, `css` | `.html`, `.htm`; `.css` | `@codemirror/lang-html` (со встроенными CSS/JS), `@codemirror/lang-css` |
| Java | `java` | `.java` | `@codemirror/lang-java` |
| Go | `go` | `.go` | StreamLanguage (go) |
| PHP | `php` | `.php` | `@codemirror/lang-php` |
| SQL | `sql` | `.sql` | `@codemirror/lang-sql` |
| JSON | `json` | `.json`, `.jsonc` (с оговоркой парсера) | `@codemirror/lang-json` |
| YAML | `yaml` | `.yaml`, `.yml` | `@codemirror/lang-yaml` |
| TOML | `toml` | `.toml` | StreamLanguage toml |
| XML | `xml` | `.xml`, `.xsd`, `.xsl`, `.svg` (как текст) | `@codemirror/lang-xml` |
| Markdown | `markdown` | `.md`, `.markdown` | `@codemirror/lang-markdown` |
| Plain Text | `plaintext` | без известного расширения / ручной выбор | без language-пакета |

Неоднозначные `.h` по умолчанию `c`, `.hpp` — `cpp`; ручной выбор языка хранится у вкладки (`languageOverride`). Пакеты грузятся лениво. C не «растворяется» в `cpp`: отдельные ID, отдельные подписи, тест реестра проверяет оба.

- **Реализация Stage 4 (вкладки/области/контроллер):** `layout.ts` — чистая модель дерева `pane|split(row|column)` без лимита в две области, упорядоченных вкладок и активной вкладки в каждой области; `EditorWorkspace.tsx` — рекурсивный рендер, `tablist`/`tab`/`tabpanel`, drag-reorder, переключение стрелками/Home/End, per-tab закрытие с подтверждением discard, split right/down (активная вкладка переносится в новую область), close pane (последняя область не закрывается); `EditorViewPool.ts` — один `EditorView` на вкладку, скрытые вкладки лишь отсоединяют DOM (история undo/redo и позиция сохраняются), закрытие вкладки освобождает контроллер; при смене revision буфер заменяется, настройки/язык/readOnly переконфигурируются через Compartments. `documents.tsx` хранит сессии и раскладку в памяти, не допускает дубликатов docId/вкладок, сохраняет прежние save/reload/conflict/discard-обработчики для активной вкладки; с Stage 5 синхронизирует сессию/черновики с SQLite (см. §10).
- **Языки/подсветка:** `languages.ts` — 19 ID, определение по расширению и ленивые загрузчики; `editorExtensions.ts` — тема CodeMirror на CSS-токенах, `HighlightStyle` на `--color-syntax-*`, настройки `editor.*` (fontSize, tabSize, insertSpaces, wordWrap, lineNumbers, activeLine, autoIndent, bracketMatching, completion), `history({ minDepth: 100_000 })`, keymap. В hotfix v0.5.1 встроенная поисковая панель/фразы `searchPhrases.ts` удалены: поиск и замена идут через `FindReplaceModal.tsx` + `search.ts` (`SearchQuery`). Документы > 4 МиБ используют lightweight-профиль (без completion и active line).
- **Автодополнение (Q-09):** `@codemirror/autocomplete` + собственный `createCatCompletionSource` (`completion.ts`): таблицы ключевых слов/стандартных конструкций для всех 19 языков, идентификаторы текущего документа (ограниченный скан, дедупликация, лимит 300 опций) и member-access контекст после `.`/`->`/`::`. Без LSP, межфайлового индекса и вывода типов. Настройки `editor.completion.enabled` и `delayMs` (activateOnTypingDelay); при отключении автодополнение не подключается.
- **Undo/redo:** история CodeMirror с `minDepth = 100000` (без практического лимита шагов); живёт в контроллере вкладки, переживает переключение/перенос между областями, освобождается при закрытии вкладки; в SQLite не сохраняется.
- **Поиск/замена в документе:** `@codemirror/search` (`search({ top: true })`, `searchKeymap`, Ctrl+F) и пункты «Правка → Найти/Заменить»; панель и объявления локализованы RU/EN через `EditorState.phrases`.
- **Форматирование:** `format_document` → `formatters.rs` (rustfmt/black/prettier); результат применяется одной транзакцией CodeMirror (undo-совместимо), при ошибке/недоступном инструменте буфер не меняется и показывается локализованная ошибка; `formatActive` проверяет, что документ не изменился/вкладка остаётся активной, пока шёл вызов.
- **Ошибки:** `FORMATTER_NOT_FOUND`, `FORMATTER_FAILED`, `FORMATTER_TIMEOUT`, `FORMATTER_CANCELLED`, `FORMATTER_OUTPUT_TOO_LARGE`, `FORMATTER_OUTPUT_INVALID`, `PROCESS_SPAWN_FAILED`, `PROCESS_OUTPUT_LIMIT`, `PROCESS_TIMEOUT`, `PROCESS_CANCELLED`; документные ошибки приходят из Documents.

## 2. Documents и Files

- **Где (фактически, Stage 3):** `crates/cat-core/src/{path,winfs,files}.rs`, `src-tauri/src/commands/files.rs` (+ `asset_protocol_response` в `src-tauri/src/lib.rs`), `src/services/files.ts`, `src/features/files/FileTree.tsx`, `src/stores/documents.tsx`, `src/features/editor/CodeMirrorEditor.tsx`.
- **Ответственность:** workspace-корень (handle); grants, выданные Rust-диалогами; реестр документов (`docId`); дерево и операции; чтение/декодирование/stamp; атомарное сохранение; recycle bin.
- **Границы Stage 3:** один активный документ в редакторе (вкладки, split-panes и языки — Stage 4); реестр документов в памяти (SQLite-персистентность и черновики — Stage 5); `RelPath`/`LeafName` в `path.rs`; `window.rs`/`state.rs` сохраняют функциональность Stage 2. **Stage 5:** реестр восстанавливается из SQLite (`FileService::restore_*`), а `persistence_record`/`saved_marker_matches`/`document_file_missing` используются `SessionService`; `workspace_pick`/`workspace_close` и `document_save*` синхронизируют `workspace_state`/черновики.
- **UI hotfix v0.3.1:** левая боковая панель — `ResizableSidePanel`/`useResizablePanel` (`src/components/SidePanel.tsx`) с разделителем в отдельной grid-колонке (ширина `200–480px`, резерв ≥320px редактору, drag/keyboard/double-click reset; с Stage 5 ширина сохраняется в SQLite `ui_state.sidebar_width` через `DocumentsProvider`); кнопки стандартных действий — `IconButton` + единый `src/components/icons.tsx` (`aria-label`, локализованный `title`/tooltip, focus-visible; обновлено правило для будущих разделов в ARCHITECTURE/DEVELOPER_GUIDE); FileTree открывает файл одним кликом; `src/stores/documents.tsx` хранит сессии открытых документов в памяти (dirty-текст и метаданные сохраняются при переключении, повторное открытие активирует ту же сессию без дублирования; вкладки не добавлялись).
- **UI hotfix v0.3.2:** действия редактора были временно перенесены в `Toolbar` (группы «Видимость панелей» и «Документ»; в заголовке редактора и пустом состоянии кнопок нет); `src/features/editor/documentDisplay.ts` вычисляет только каталог для подсказки пути, поэтому имя документа не дублируется; `FileTree` — единая группа иконок (Open Folder, Close Folder, Refresh, New File, New Folder, Open, Rename, Copy, Move, Delete) с `workspace_close` и предварительным подтверждением discard для dirty workspace-документов (`confirmWorkspaceClose`/`noteWorkspaceReplaced` в documents store); `AnchoredPopup.tsx` — переиспользуемое позиционирование выпадающих меню относительно кнопок-триггеров (flip/shift/clamp, resize).
- **UI hotfix v0.3.3:** `Toolbar` удалён из `AppShell` (файл `Toolbar.tsx` и toolbar-стили/токены/ключи убраны); действия редактора перенесены в `MenuBar` → «Файл» (New File, Open File…, Save, Save As…, Reload, Close document) с прежними обработчиками `documents.*`, видимость панелей — в «Вид» (`menuitemcheckbox` + реальный show/hide), в «Справка» — About и информационная строка версии без кликабельной команды. `src/components/Tooltip.tsx` — единый провайдер/хук подсказок (`TOOLTIP_DELAY_MS=250`, один таймер, портал `role="tooltip"`, anchored-позиционирование, `aria-describedby`); `IconButton`, `Modal` (кнопка закрытия), `Toast` (кнопка закрытия) используют `useTooltip`, fallback на `title` вне провайдера. `CatLogoIcon` добавлен в `icons.tsx` и используется в бренде `MenuBar` и About; `src-tauri/icons/{icon.svg,icon.png,icon.ico}` обновлены на силуэт кота. i18n-ключи toolbar/editor.action удалены, `menu.file.*` получили полные названия действий и `menu.file.reload`; RU/EN паритетны.
- **Hotfix v0.4.1 (пустые вкладки):** `src/stores/documents.tsx` — helper `removeLayoutTabs` удаляет вкладки через `layout.removeTab`, сохраняя выбор соседней вкладки (правый/левый сосед) и сворачивание опустевшей вторичной области; `removeSessions` использует этот helper; `closeTab` для вкладки без live-сессии удаляет её без подтверждения/backend-вызова даже при `busy`, для чистой пустой вкладки не показывает discard-диалог, для dirty сохраняет существующее подтверждение Cancel/Discard. `EditorWorkspace` показывает для вкладки без `documentStates` локализованные `tabs.empty`/`tabs.closeEmpty`. **Hotfix v0.5.1:** исправлены пробелы v0.4.1 — `AppShell.canClose` теперь `activeTab !== null` (File → Close document доступен для вкладки без live-документа); `closeTab` разрешает закрытие чистой Untitled даже при `busy`, не игнорирует нажатие молча (warning toast), сохраняет безопасную последовательность для реальных документов и не удаляет сессию при ошибках `document_close` кроме `DOCUMENT_NOT_FOUND`; тесты `Hotfix v0.5.1 empty tab closing` моделируют no-document bootstrap, busy, dirty Untitled и ошибки backend. **Hotfix v0.5.1 (Проводник):** `src/features/files/explorerToolbarLayout.ts` + `ResizeObserver` в `FileTree.tsx` + CSS Grid (`--explorer-columns/gap/icon-size`, 28px) дают равные интервалы без наложений на ширинах панели. **Hotfix v0.5.1 (Поиск):** `src/features/editor/search.ts` (`SearchQuery`), `FindReplaceModal.tsx` на существующем `Modal`; встроенная панель/`searchKeymap`/`openSearch` удалены, Edit → «Найти и заменить…» и Ctrl/Cmd+F открывают одно окно, замена идёт через CodeMirror транзакции (Undo/Redo), Stage 6 не затронут. **Hotfix v0.5.1 (Split panes):** `SplitNode.ratio` в `layout.ts`/`sessionLayout.ts`/`crates/cat-core/src/session.rs` (default 0.5, валидация 0<ratio<1), `SplitView` в `EditorWorkspace.tsx` + `splitSizing.ts` (min 120/80px, drag/keyboard 2%/5%, double-click reset, commit после drag, сохранение через `session_save`).
- **Интерфейсы:** см. IPC_CONTRACTS.md, группы Workspace/Files/Documents. Ни одна команда не принимает произвольный абсолютный путь от renderer.
- **Дерево:** одна корневая папка; ленивое чтение каталога; reparse points показываются как `reparse` и не раскрываются/не открываются в v1; сортировка: каталоги, затем файлы, natural/case-insensitive (деталь UI).
- **Операции:** create file/folder, rename, copy, move, delete (recycle bin); overwrite запрещён (`ALREADY_EXISTS`); copy/move только внутри workspace через handle-относительные операции; reparse-источники/цели отклоняются.
- **Документ:** `docId` (UUID), вид `workspace | external | untitled`, отображаемый путь, кодировка/EOL, `baseStamp` (fileId, size, mtime, sha256). Кодировки v1: UTF-8, UTF-8 BOM, UTF-16 LE/BE BOM; остальное — `UNSUPPORTED_ENCODING` (открытый вопрос о legacy-кодировках).
- **Ошибки:** `PATH_OUTSIDE_SCOPE`, `INVALID_NAME`, `INVALID_PATH`, `NOT_FOUND`, `ALREADY_EXISTS`, `IS_DIRECTORY`, `NOT_A_DIRECTORY`, `REPARSE_POINT_UNSUPPORTED`, `FILE_TOO_LARGE`, `BINARY_FILE`, `UNSUPPORTED_ENCODING`, `DOCUMENT_CHANGED_ON_DISK`, `DOCUMENT_LOCKED`, `ACCESS_DENIED`, `FS_IO`, `TRASH_FAILED`, `CROSS_VOLUME_UNSUPPORTED`, `DOCUMENT_NOT_FOUND`, `GRANT_NOT_FOUND`.
- **Тесты:** таблица атак (traversal, UNC/устройства, ADS, зарезервированные имена, extended paths), handle-relative TOCTOU, атомарная запись/конфликты, copy/move/rename, кодировки/EOL, большие файлы.

## 3. Git

- **Где:** `cat-core/git`, `src/features/git`.
- **Репозиторий:** определяется от активного workspace через `git rev-parse`; допускается workspace как подкаталог репозитория (repo root может быть выше). `.git`-файл (worktree/submodule) поддерживается. Все операции выполняются для обнаруженного repo root; UI показывает repo-relative пути.
- **Функции Q-14:** статус (branch, ahead/behind, staged/unstaged/untracked/conflicted), stage/unstage, commit (staged), push, pull, список локальных веток и checkout, история с пагинацией, diff working/staged/commit.
- **Семантика pull:** `git -c pull.rebase=false pull --no-edit` — без интерактивного редактора; конфликты возвращаются как `GIT_CONFLICT`, отражаются в статусе; UI разрешения конфликтов не входит (Q-24 исключает merge-инструменты). Push без force; отсутствие upstream → `GIT_NO_UPSTREAM`. Credentials — только системный Git/Credential Manager; приложение их не хранит. `GIT_TERMINAL_PROMPT=0`.
- **Безопасность:** только разрешённые подкоманды; `-C <repoRoot>`, `--no-pager`, `--no-ext-diff`, `--no-textconv`; repo-relative пути валидируются и передаются после `--`; ветка сверяется со списком/`check-ref-format`; сообщение commit — отдельный аргумент `-m`. Хуки/конфигурация Git — остаточный риск (см. SECURITY.md).
- **Ошибки:** `GIT_NOT_AVAILABLE`, `GIT_NOT_REPOSITORY`, `GIT_COMMAND_FAILED`, `GIT_AUTH_REQUIRED`, `GIT_CONFLICT`, `GIT_NO_UPSTREAM`, `GIT_TIMEOUT`, `GIT_CANCELLED`, `GIT_INVALID_PATH`, `GIT_INVALID_REF`.
- **Тесты:** временные репозитории, porcelain v2/форматы, staged/unstaged/untracked/conflict, add/commit/branch/history, repo root выше workspace, ошибки/отмена/таймаут; реальный push/pull — ручной smoke.

## 4. Terminal

- **Где:** `cat-core/terminal`, `src/features/terminal`.
- **Ответственность:** одна PTY-сессия (`portable-pty`/ConPTY); shell `powershell` (`powershell.exe`) или `cmd` (`cmd.exe`) из настроек; cwd = настройка или workspace/домашняя директория; resize; запись ввода; завершение дерева процессов.
- **Поток:** `terminal_open` создаёт сессию и два Tauri `Channel`: raw output (`ArrayBuffer`, байты PTY) и типизированный exit. Вывод батчится ~16 мс; backpressure: ограниченная очередь, при переполнении пауза чтения (не потеря данных). Скрытие панели не завершает процесс; закрытие панели/приложения завершает.
- **Ошибки:** `TERMINAL_ALREADY_OPEN`, `TERMINAL_NOT_FOUND`, `TERMINAL_SPAWN_FAILED`, `INVALID_TERMINAL_SIZE`, `INVALID_WORKING_DIRECTORY`, `TERMINAL_IO`.
- **Тесты:** профили shell, валидация cwd/размера, lifecycle/очистка, Unicode/Ctrl+C/resize — ручной smoke; автоматические — с моками/реальным короткоживущим процессом.

## 5. Search

- **В документе:** CodeMirror search/replace (regex, case, whole word), локализованная панель через `phrases`.
- **По проекту:** активный workspace; параллельный обход `ignore::WalkBuilder` в режиме «без семантических фильтров» (hidden/gitignore не исключаются), но каталог `.git`, reparse points, бинарные (NUL в первых 8 КиБ) и файлы > 4 МиБ пропускаются; фильтр расширений сужает выбор. `regex` crate (линейное время; без lookaround/backrefs). Ошибка regex → `SEARCH_INVALID_REGEX`.
- **Поток/лимиты:** `search_project(req, onEvent: Channel<SearchEvent>) -> searchId`; батчи до 50 совпадений, общий лимит 1000, `truncated` и `skippedFiles` в итоге; отмена через `cancel_search(id)` проверяется в обходе и чтении; результаты содержат `filePath` (workspace-relative), line/column, preview. Файлы > лимита не читаются целиком; файл, выросший после stat, ограничивается при чтении.
- **Ошибки:** `NO_WORKSPACE`, `SEARCH_INVALID_REGEX`, `SEARCH_NOT_FOUND`, `SEARCH_IO`.
- **Тесты:** literal/case/regex/расширения, кириллица, отмена на большом дереве, лимиты и skipped/truncated, отсутствие обхода reparse/`.git`, отсутствие блокировки UI.

## 6. Settings

- **Где:** `cat-core/settings`, `src-tauri/src/commands/settings.rs`, `src/features/settings/SettingsModal.tsx`, `src/stores/settings.tsx`.
- **Ответственность:** `settings.json`, схема/дефолты/валидация, миграции, атомарная запись, импорт/экспорт JSON, backup/restore (с `backup.rs`).
- **Поведение при повреждении:** невалидный JSON/схема — файл не перезаписывается; приложение стартует с дефолтами в памяти, `bootstrap` возвращает `settingsError`/`settingsPath`, UI показывает модальное предупреждение с путём и указанием на лог. `schemaVersion > CURRENT` — режим несовместимости: файл не изменяется, `set_settings`/`import_settings` не сохраняют поверх до решения пользователя. Старая версия/отсутствие `schemaVersion` — миграция в памяти (v0/unversioned → v1 только при точной структуре), запись только после успешной валидации; `import_settings` заменяет модель целиком без слияния и возвращает её для применения в UI; `export_settings` пишет текущую валидную модель через нативный save-диалог. Stage 5 добавил модальные настройки (интерфейс, редактор, completion, автозагрузка, терминал, Git) и пункты меню импорта/экспорта. Hotfix v0.5.2 переработал окно настроек на горизонтальные разделы Language/Appearance/Editor/Session & Recovery/Terminal/Git, перенёс тему и язык из View menu в настройки, удалил UI вертикальных вкладок (legacy `tabs.vertical` в `settings.json` принимается и игнорируется) и добавил кнопку закрытия пустой вкладки в области редактора (`EditorWorkspace.tsx`); визуальный стиль — централизованная синяя палитра `tokens.css`, без `border-radius`.
- **Ошибки:** `SETTINGS_INVALID`, `SETTINGS_SCHEMA_UNSUPPORTED`, `SETTINGS_IO`, `BACKUP_INVALID`, `BACKUP_SCHEMA_UNSUPPORTED`, `RESTORE_PENDING`.
- **Тесты:** миграции, границы значений, повреждённый JSON/неизвестные поля, атомарная запись, импорт/экспорт, zip-slip/манифест backup. Stage 5: `settings.rs` тесты unversioned/v0, future block, import/export roundtrip, explicit overwrite corrupt; `App.test.tsx` — предупреждение о настройках, импорт/экспорт и сохранение из модального окна.

## 7. Themes

- **Где:** `src/features/themes`, `src/styles/tokens.css`.
- **Ответственность:** `light`/`dark`/`system` (Q-12), live-реакция на Windows, токены для всех app-owned элементов и CM/xterm; единая синяя палитра (accent/hover/active/selected) и прямые углы без `border-radius` (hotfix v0.5.2). Пользовательских тем/CSS-плагинов нет.
- **Тесты:** переключение, системная тема, отсутствие hardcoded цветов (ревью/линт).

## 8. Markdown

- **Где:** `src/features/markdown`, `src-tauri/src/protocol.rs`.
- **Ответственность:** `lang-markdown`, preview (GFM, таблицы, code), `rehype-sanitize`, raw HTML отключён; переключение «Редактор/Просмотр»; ссылки — `open_external_url` с whitelist `https`/`http`/`mailto`; локальные растровые изображения — `http://cat-asset.localhost/doc/<docId>/<relative>` (protocol handler в Rust проверяет docId, базовый каталог, относительный путь без traversal/reparse; MIME только png/jpg/jpeg/gif/webp/bmp; SVG и внешние изображения запрещены CSP). Без sync scroll/TOC/диаграмм/экспорта.
- **Тесты:** XSS/raw HTML, `javascript:`/`file:` ссылки, traversal в asset URL, закрытый docId, reparse, MIME, отсутствие изображения у untitled без workspace.

## 9. Diff

- **Где:** `src/features/diff`, `cat-core/documents` (чтение), `cat-core/git` (blob sources).
- **Ответственность:** read-only двухпанельный `@codemirror/merge` (`MergeView`) с подсветкой добавленных/удалённых/изменённых строк и синхронной прокруткой; без применения hunks/merge.
- **Источники:** два выбранных файла (через grants), два открытых буфера, либо Git `DiffPair` для working/staged/commit. Git diff получает old/new текст через `git show`/-handle-чтение; backend не считает diff.
- **Лимиты:** при стороне > 2 МиБ показывается предупреждение с подтверждением; жёсткий предел 32 МиБ на сторону; бинарный файл → `DIFF_BINARY_UNSUPPORTED`; большие diff не запускаются молча.
- **Ошибки:** `DIFF_BINARY_UNSUPPORTED`, `DIFF_TOO_LARGE`, `DIFF_SOURCE_NOT_FOUND`, плюс ошибки Git/документов.
- **Тесты:** read-only, смена источника, лимиты, sync scroll (компонентный), Git-пары.

## 10. Session

- **Где:** `cat-core/session` (`crates/cat-core/src/session.rs`), `cat-core/db.rs`, `cat-core/backup.rs` (Stage 12), `src-tauri/src/commands/session.rs`, `src/features/session/{draftJournal,sessionLayout,useCloseHandshake}.ts`, `src/stores/documents.tsx`.
- **Ответственность:** SQLite-состояние UI (раскладка, panes/вкладки/активная область, видимость панелей, ширина sidebar), дерево panes/вкладки, окно/workspace; журналы черновиков (snapshot+append-only кадры+поколения, CRC32C, `saved`-маркер); восстановление и очистка; автосохранение. Не хранит контент документов в SQLite.
- **Команды:** `bootstrap`, `session_save`, `draft_begin`, `draft_append`, `draft_checkpoint`, `draft_read`, `draft_delete`. Протокол и гарантии — в DATABASE.md; IPC-детали — в IPC_CONTRACTS.md.
- **Реализация Stage 5:** `SessionService::restore` восстанавливает workspace handle и метаданные документов, сверяет `saved`-маркеры, привязывает черновики к вкладкам после сбоя; `SessionService::save_session` валидирует снимок и пишет одной транзакцией; `state()` строит `SessionState` с fallback для повреждённой раскладки и `missing`-статусом файлов. Frontend `DocumentsProvider` вызывает `bootstrap` при старте, восстанавливает сессии/dirty-черновики/панели/workspace, сохраняет сессию с debounce 250 мс и при закрытии, ведёт `DraftJournal` (UTF-16 патчи, idle/threshold checkpoint, discard/saved cleanup) и таймер автосохранения. `useCloseHandshake` перенесён в `DocumentsProvider`, чтобы flush черновиков и сессии выполнялся до `close_ready`.
- **Ошибки:** `SESSION_INVALID`, `SESSION_IO`, `DRAFT_NOT_FOUND`, `DRAFT_GENERATION_STALE`, `DRAFT_SEQUENCE_GAP`, `DRAFT_CORRUPT`, `DRAFT_IO`, `DB_ERROR`, `DB_SCHEMA_UNSUPPORTED`.
- **Тесты:** Rust `session.rs` (9): Unicode/CRC32C roundtrip, обрыв/CRC/seq/garbage журнала, атомарный checkpoint + ошибка записи, fallback при битом meta, save/crash/saved-marker сценарии, roundtrip сессии с 3 панелями/вкладками/draft/панелями/шириной/missing, повреждённый layout + отклонение невалидных снимков; `db.rs` — миграция v1→v2 и запрет будущей версии; `settings.rs` — миграции/импорт/экспорт/future/corrupt; frontend `draftJournal.test.ts` (9), `sessionLayout.test.ts` (4), `App.test.tsx` Stage 5 (4 интеграционных: восстановление, настройки/импорт/экспорт, автосохранение + конфликт, flush при закрытии). WAL backup/restore и diagnostics — Stage 12; zip-slip/backup тесты появятся тогда же.

## 11. Сквозные модули

- **Diagnostics** (`cat-core/diagnostics`): версия, ОС, WebView2, версии схем, integrity БД, git/powershell/cmd/formatters, состояние черновиков/update-конфигурации. Без отправки.
- **Updates** (`cat-core/updates`): HTTPS manifest, semver, `UpdateCheck`; только открытие URL в браузере.
- **ProcessRunner** (`crates/cat-core/src/process.rs`): единая точка запуска `git.exe`, formatters, диагностических `--version`; массив `OsString`-аргументов без shell, фиксированный cwd, `CREATE_NO_WINDOW`, stdin/stdout/stderr через потоки, раздельные лимиты вывода, таймаут/отмена, Windows Job Object (`KILL_ON_JOB_CLOSE` + `TerminateJobObject`) для уничтожения всего дерева процессов. Ошибки: `PROCESS_SPAWN_FAILED`, `PROCESS_OUTPUT_LIMIT`, `PROCESS_TIMEOUT`, `PROCESS_CANCELLED`.
- **Formatters (Stage 4)** (`crates/cat-core/src/formatters.rs`, `src-tauri/src/commands/editor.rs::format_document`): allowlist-профили rustfmt (edition из реестра/`Cargo.toml` workspace, пустой temp-каталог), black (пустой `black.toml`, `--stdin-filename` в temp), prettier (глобальный `node_modules/prettier/bin/prettier.cjs` через `node.exe`, без `.cmd`); только stdin→stdout, вход ≤ 4 МиБ, выход ≤ max(4×вход, вход+1 МиБ) и ≤ 32 МиБ, timeout 15 с, stderr ≤ 64 КиБ; проектные конфиги не читаются, файл пользователя не изменяется. Ошибки: `FORMATTER_*`.
- **i18n / Toast / Error presentation:** frontend; exhaustive mapping `ErrorCode` → RU/EN ключ (проверяется типами).
