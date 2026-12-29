# cat# — IPC-контракты

## 1. Общие правила

- Frontend вызывает только `invoke` через `src/services/*`; DTO и имена команд генерируются из Rust (`specta` + `tauri-specta`) в `src/bindings.ts`. `npm run check:bindings` падает при расхождении. Stage 4 добавил `src/services/editor.ts::formatDocument`; Stage 5 добавил `src/services/session.ts` (`bootstrap`, `sessionSave`, `draftBegin/Append/Checkpoint/Read/Delete`) и `importSettings`/`exportSettings` в `src/services/settings.ts`; Stage 6 добавил `src/services/search.ts` (`startProjectSearch`, `cancelProjectSearch`) и команды `search_project`/`search_cancel`; Stage 7 добавил `src/services/terminal.ts` (`openTerminal`, `writeTerminal`, `resizeTerminal`, `closeTerminal`) и команды `terminal_open`/`terminal_write`/`terminal_resize`/`terminal_close`; Stage 8–9 добавил `src/services/{git,diff}.ts` и команды Git/Diff (см. ниже); 0.9.0 (Stage 8–9+) добавил `documents_pick_single_file` (`src/services/files.ts::pickSingleFileForCompare`) и обновил `src/bindings.ts` (`documentsPickSingleFile`, `DiffViewMode`, `DiffSettings`, `ToolViewsSettings`, новые поля `TerminalSettings`/`GitSettings`/`Settings`); 0.10.0 (Stage 10) добавил `src/services/external.ts` (`openExternalLink`) и команду `open_external_link` (`allow-open-external-link`), а также поля `MarkdownSettings`/`RawHtmlMode` в bindings. **Команды последующих этапов помечены `Planned — Stage N`; в текущих `src-tauri/src/lib.rs`/`src/bindings.ts` их нет.**
- Если генерация несовместима с выбранной версией Tauri (проверка на этапе 1), fallback: ручные типы в `src/services/contracts.ts` + Rust-test snapshot-сериализации каждого DTO и exhaustive-проверка. Дублирование контрактов без такого fallback запрещено.
- Все команды `async` (тяжёлая работа — `spawn_blocking`/рабочие потоки; синхронные команды Tauri выполняются на main thread и запрещены для I/O). Возврат — `Result<T, AppError>`; ошибки не передаются строками.
- Имена команд — `snake_case`; аргументы/поля DTO — `camelCase` в TS (specta). Версионирование IPC не требуется: frontend и backend в одном бинарнике; версионируются JSON-схемы, БД и update manifest.
- **Пути.** Файловые команды не принимают абсолютные пути от renderer. Используются: `relPath` (workspace-relative), `docId`, `grantId`, `draftId`, `paneId`, `tabId`, `searchId`, `terminalId`. Исключение — поля настроек `terminal.workingDirectory` и `git.executablePath` (валидируются backend; см. CONFIGURATION.md).
- **Потоки.** Tauri `events` не предназначены для высокой пропускной способности и не контролируются capability-правами; поэтому terminal output и поиск идут через `Channel<T>` (в Tauri 2 каналы упорядочены; raw `InvokeResponseBody` даёт `ArrayBuffer` без JSON-оверхеда). Event используется только для `app:close-requested`.
- **Версионирование DTO:** только в составе приложения; несовместимые изменения допустимы между версиями cat#, т.к. стороны обновляются вместе.

## 2. Ошибка

```ts
type AppError = {
  code: ErrorCode;                 // стабильный union, генерируется из Rust
  kind: "user" | "system";
  params: Record<string, string>;  // значения для локализованного шаблона
};
```

Технические детали (source chain, stderr, io::Error) в `AppError` не сериализуются — только в лог. Frontend имеет `errors.<CODE>` в `ru.ts`/`en.ts`; исчерпывающее покрытие проверяется типом `Record<ErrorCode, string>`. Полный каталог — ERROR_HANDLING.md.

## 3. Capabilities и CSP (Tauri 2)

- `build.rs`: `tauri_build::Attributes::app_manifest(AppManifest::commands(&[...]))` — генерируются `allow-<command>`/`deny-<command>`; без этого все app-команды доступны webview по умолчанию.
- `capabilities/main.json`: `windows: ["main"]`, permissions: `allow-<каждая команда из списка ниже>` + `core:event:allow-listen`, `core:event:allow-unlisten`. Без `core:default`, без `core:window:*`, без plugin permissions (`dialog`, `opener`, `fs`, `shell`, `http`). Диалоги/opener вызываются только из Rust. В 0.9.0 добавлена `allow-documents-pick-single-file`; в 0.10.0 — `allow-open-external-link` (новая команда `open_external_link`, открытие внешних ссылок Markdown через `ShellExecuteW` в Rust).
- `tauri.conf.json`:
  - `app.withGlobalTauri: false`, `app.security.assetProtocol.enable: false`, `app.security.capabilities: ["main-capability"]`.
  - CSP (production): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http://cat-asset.localhost; font-src 'self'; connect-src ipc: http://ipc.localhost; object-src 'none'; frame-src 'none'; media-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
  - `app.security.dangerousDisableAssetCspModification: ["style-src"]` — иначе Tauri добавит nonce/hash к `style-src`, и `'unsafe-inline'` перестанет действовать для runtime-`<style>` CodeMirror/xterm. `script-src` остаётся под nonce/hash Tauri, без `'unsafe-inline'`/`'unsafe-eval'`.
  - Custom protocol URL на Windows: `http://cat-asset.localhost/...` (не `cat-asset://...`); при `useHttpsScheme=true` был бы `https://...` — значение фиксируется `false`. Dev CSP проверяется отдельно, release CSP — на собранном приложении.
- `cat-asset` регистрируется через `Builder::register_uri_scheme_protocol`; только GET; ответы с `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Content-Security-Policy: default-src 'none'`.

## 4. Команды

### App / Diagnostics

| Команда | Возврат | Назначение | Статус |
|---|---|---|---|
| `bootstrap()` | `Bootstrap { app, settings, session, workspace, systemLocale, settingsError, settingsPath }` | Стартовые данные; `session` содержит `SessionState { layout, panes, tabs, sidebarVisible, terminalVisible, sidebarWidth, activePaneId, activeTool, toolStatesJson, documents: RestoredDocument[] }` (с Stage 8–9; `activeTool` — активный инструмент Tool Views, `toolStatesJson` — JSON-объект view-состояния инструментов); `RestoredDocument` содержит доверенные метаданные и `missing`; контент clean-документов загружается отдельно `document_load`, dirty — через `draft_read`; `settingsError`/`settingsPath` — предупреждение о повреждённом/будущем `settings.json` | Реализовано (Stage 5) |
| `app_info()` | `AppInfo` | Версия, identifier, схема БД/настроек | Реализовано (Stage 1/2) |
| `run_diagnostics()` | `DiagnosticsReport` | Проверка модулей/инструментов | **Planned — Stage 12** |
| `open_log_file()` | `()` | Открыть `logs/cat.log` | **Planned — Stage 12** |
| `log_frontend(entries)` | `()` | Запись frontend-ошибок/событий (лимит размера) | **Planned — Stage 12** |
| `open_external_link(url)` | `()` | Открывает явно кликнутую внешнюю ссылку Markdown через системный обработчик; backend (`cat-core/src/external.rs`) принимает только `http`/`https`/`mailto` (длина ≤2048, без пробелов/control-символов, непустой host/mailbox), открытие — `ShellExecuteW("open", url)` без shell. Ошибки: невалидный/неразрешённый URL → `INVALID_ARGUMENT` (`params.field="url"`), сбой открытия → `INTERNAL` (system). Реализовано в 0.10.0; плановое имя `open_external_url` из ранних документов не используется | Реализовано (Stage 10/0.10.0) |
| `check_update()` | `UpdateCheck` | `UpToDate | Available(info) | NotConfigured`; сетевые ошибки — `UPDATE_CHECK_FAILED` | **Planned — Stage 12** |
| `close_ready()` | `()` | Frontend завершил flush; backend закрывает окно | Реализовано (Stage 2/5) |
| `restart_app()` | `()` | Перезапуск после `apply_backup` | **Planned — Stage 12** |
| `create_backup()` | `Option<String>` | Rust save-диалог; создаёт `.catbackup` настроек и служебной БД (без документов/черновиков/логов) | **Planned — Stage 12** |

### Workspace / Files / Documents

Статус: реализовано в Stage 3 (уточнения Stage 5 — восстановление/сессия).

| Команда | Аргументы → возврат |
|---|---|
| `workspace_pick()` | → `Option<WorkspaceInfo>` (нативный выбор каталога; создаёт root handle) |
| `workspace_close()` | → `()` |
| `workspace_list(relDir)` | → `DirListing { entries: Vec<FsEntry { name, relPath, kind: "file"|"dir"|"reparse" }> }` |
| `workspace_stat(relPath)` | → `FileStat { size, isDirectory, isReparse, binary? }` (без чтения содержимого; для предупреждения >4 МиБ) |
| `workspace_create(parentRel, name, kind)` | → `FsEntry` |
| `workspace_rename(relPath, newName)` | → `FsEntry` |
| `workspace_copy(srcRel, destDirRel)` | → `FsEntry` |
| `workspace_move(srcRel, destDirRel)` | → `FsEntry` |
| `workspace_delete(relPath)` | → `()` (recycle bin; reparse запрещён) |
| `documents_pick_files()` | → `Vec<GrantRef { grantId, displayName }>` (Rust-диалог; без чтения) |
| `documents_pick_single_file()` | → `Option<GrantRef { grantId, displayName }>` (0.9.0; нативный single-file диалог из Rust, существующий blocking picker; возвращает один одноразовый grant или `null` при отмене; содержимое не читается; используется независимыми File A/File B в Diff) |
| `documents_pick_for_compare()` | → `Option<[GrantRef; 2]>` (без изменений; требует ровно два файла) |
| `grant_stat(grantId)` | → `FileStat` (размер/бинарность до открытия; grant расходуется только чтением/открытием) |
| `document_open_workspace(relPath)` | → `LoadedDocument` |
| `document_open_grant(grantId)` | → `LoadedDocument` |
| `document_create_untitled()` | → `DocSummary` |
| `document_load(docId)` | → `LoadedDocument` (восстановление сессии/ленивое чтение) |
| `document_save(req)` | → `SavedDocument` (существующий файл/workspace; `req = { docId, text, encoding, eol, expectedStamp, force, draftId? }`) |
| `document_save_as(req)` | → `Option<SavedDocument>` (`{ docId, text, encoding, eol, draftId?, suggestedName }`; нативный save-диалог; `None` = отмена) |
| `document_check_stamp(docId)` | → `"unchanged" | "changed" | "missing"` |
| `document_close(docId)` | → `()` |
| `grant_read_text(grantId)` | → `TextBlob { label, text }` (для сравнения файлов; лимит Diff) |

`LoadedDocument { docId, title, displayPath, kind, text, encoding, eol, stamp, readOnly }`. Для файлов > 4 МиБ frontend сначала получает `FileStat` (`workspace_stat`/`grant_stat`) и запрашивает подтверждение; жёсткий предел 32 МиБ проверяется до чтения, превышение → `FILE_TOO_LARGE`.

`document_save` при конфликте возвращает `DOCUMENT_CHANGED_ON_DISK` (без записи); `force=true` разрешён только после явного выбора пользователя. После успешной замены backend сам удаляет/помечает соответствующий черновик (см. DATABASE.md).

**Уточнения реализации Stage 3.**
- `LoadedDocument.stamp`/`DocSummary.stamp` — `null` только у untitled-документа, ещё не сохранённого на диск; у workspace/external всегда объект `FileStamp`. `SaveRequest.expectedStamp` передаётся как эхо, но сверка всегда идёт с base-штампом реестра backend.
- `grantId`: TTL 15 минут, одноразовый; `grant_stat` не расходует, `document_open_grant`/`grant_read_text` расходуют (в том числе при последующей ошибке чтения). Повторное использование → системная `GRANT_CONSUMED`, неизвестный/истёкший → `GRANT_NOT_FOUND`.
- `documents_pick_for_compare` требует ровно два выбранных файла; иное количество → `INVALID_ARGUMENT`; отмена → `null`. Команда сохранена без изменений (0.9.0). `documents_pick_single_file` (0.9.0, `src-tauri/src/commands/files.rs`) использует тот же blocking picker для одного файла и возвращает `GrantRef | null`; grant одноразовый/с TTL, как у остальных picker-команд; чтение — через `grant_read_text`. Выбор File A и File B независим: каждый picker создаёт отдельный grant; содержимое файлов не сохраняется в сессии, после перезапуска требуется повторный выбор.
- `document_save_as`: `suggestedName` используется только как начальное имя в нативном диалоге (невалидное имя заменяется заголовком документа); перезапись подтверждается самим системным save-диалогом. При отмене — `null`.
- `workspace_stat`: `binary` — эвристика по первым 8 КиБ (наличие NUL), `null` для каталогов/reparse. `workspace_list` сортирует: каталоги, затем reparse-элементы, затем файлы (case-insensitive).
- `document_create_untitled` создаёт документ с пустым текстом, `encoding="utf8"`, `eol="crlf"`, `stamp=null`; `document_save` для untitled возвращает `INVALID_ARGUMENT` (используется `document_save_as`).
- `cat-asset`: `GET http://cat-asset.localhost/doc/<docId>/<percent-encoded relative path>` и (0.10.0, для Markdown Preview) `GET http://cat-asset.localhost/workspace/<docId>/<percent-encoded workspace-relative path>`; не-GET → 405; ошибки → 404/403/413/500 с теми же security-заголовками. Маршрут `/workspace/` (`FileService::read_workspace_asset`) адресует путь от корня workspace (так workspace-документ может ссылаться на `../`-изображение без dot-сегментов в URL): docId должен быть зарегистрированным workspace-документом, путь валидируется как `RelPath` и читается handle-относительно. Существующий `/doc/` (0.10.0: `FileService::read_asset_by_path`) для workspace-документов допускает лексическую нормализацию `.`/`..` в пределах корня workspace (выход → `PATH_OUTSIDE_SCOPE`), для external/untitled — строгий `RelPath` без traversal; абсолютные/с обратным слешем/невалидные имена отклоняются. Оба маршрута сохраняют raster-whitelist (`png/jpg/jpeg/gif/webp/bmp`; SVG никогда), лимит 16 МиБ и scope реестра документов. Dev-совместимость: `GET /stage1/pixel.png` возвращает статический 1×1 PNG для `?stage1Probe=1`.
- Tauri: `tauri-plugin-dialog` инициализируется в Rust, но его команды не входят в `capabilities/main.json`; frontend вызывает только перечисленные выше app-команды. `build.rs` и capability дополнены `allow-*` для всех 21 новых команд.

**Уточнения реализации Stage 4 (`format_document`).**
- `FormatRequest { docId, text, languageId }` (camelCase в TS, `FormatRequest_Deserialize` в bindings) → `FormatResult { text, formatter }`; command `format_document` добавлена в `AppManifest::commands`, `generate_handler!`, Specta bindings и `allow-format-document` в `capabilities/main.json`.
- Backend проверяет `docId` по реестру документов (`DOCUMENT_NOT_FOUND` для неизвестного/закрытого) и берёт edition для Rust из ближайшего `Cargo.toml` в workspace (package/workspace.package, `edition.workspace = true` → корневой манифест; иначе `2024`) через handle-relative чтение; renderer не передаёт путь/edition/флаги. Остальные поддерживаемые языки: `python`, `javascript`, `typescript`, `json`, `css`, `html`, `markdown`; неподдерживаемый `languageId` → `INVALID_ARGUMENT`.
- Вход > 4 МиБ → `INVALID_ARGUMENT`; внешние ошибки: `FORMATTER_NOT_FOUND`, `FORMATTER_FAILED`, `FORMATTER_TIMEOUT`, `FORMATTER_CANCELLED`, `FORMATTER_OUTPUT_TOO_LARGE`, `FORMATTER_OUTPUT_INVALID`; общие ошибки ProcessRunner: `PROCESS_SPAWN_FAILED`, `PROCESS_OUTPUT_LIMIT`, `PROCESS_TIMEOUT`, `PROCESS_CANCELLED`. Процесс запускается только через `ProcessRunner` (Job Object, без shell); запись в пользовательский файл не выполняется — результат применяется frontend одной транзакцией CodeMirror.
- Frontend-сервис — `src/services/editor.ts::formatDocument`; пункт «Правка → Форматировать документ» доступен только для активной не-readOnly вкладки с поддерживаемым языком; при устаревании буфера/смене вкладки во время вызова результат не применяется (`documents.formatStale`).

### Session / Drafts

| Команда | Аргументы → возврат |
|---|---|
| `session_save(snapshot)` | `{ layout: LayoutNode, panes: PaneSnapshot[], tabs: TabSnapshot[], sidebarVisible, terminalVisible, sidebarWidth?, activePaneId?, activeTool?, toolStatesJson? }` → `()`; backend валидирует дерево/ID/документы, санитизирует `activeTool`, проверяет `toolStatesJson` как JSON-объект ≤128 КиБ (`SESSION_INVALID` при нарушении) |
| `draft_begin(docId, text)` | → `DraftInfo { draftId, generation: 0, nextSeq: 1 }` |
| `draft_append(draftId, generation, seq, patches)` | `patches: Vec<TextPatch { from, to, insert }>` (UTF-16 offsets CM) → `DraftAck { generation, lastSeq, nextSeq }`; seq строго следующий |
| `draft_checkpoint(draftId, generation, text)` | → `DraftInfo` с `generation+1` (атомарный новый snapshot/journal/meta) |
| `draft_read(draftId)` | → `DraftRecovery { base, generation, snapshot, patches, validThroughSeq, truncated }` |
| `draft_delete(draftId)` | → `()` (только по явному «Не сохранять»/после save) |

`session_save` не принимает пути/контент. Backend сохраняет записи `documents` из собственного реестра. `LayoutNode = { type:"pane", paneId } | { type:"split", dir:"row"|"column", ratio: number, a, b }`; `ratio` добавлен в hotfix v0.5.1 (default 0.5, валидация конечного `0 < ratio < 1`); `PaneSnapshot { paneId }`; `TabSnapshot { tabId, docId, paneId, position, active, languageOverride?, draftId? }`.

**Уточнения реализации Stage 5.**
- `session_save` валидирует: дерево без дублирующихся/пустых panes (лимит 64 панели, глубина 32), соответствие `panes` листьям дерева, уникальность `tabId`/`docId`, одну активную вкладку на непустую область, валидные `languageOverride` (19 ID), существование `docId` в реестре backend и принадлежность `draftId` тому же документу; нарушения → `SESSION_INVALID`. `sidebarWidth` нормализуется в 200–480; `activePaneId` по умолчанию — первая область. Сохранение выполняется одной SQLite-транзакцией; записи `documents` без вкладок и без черновиков удаляются.
- `draft_begin` требует существующий `docId`, пишет `snapshot.0`/`journal.0`/`meta.json` (fsync+atomic) и индекс `recovery_drafts`; `draft_append` возвращает `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP`/`DRAFT_CORRUPT` (битый хвост) без автоповторов; `draft_checkpoint` при ошибке записи оставляет старое поколение; `draft_read` не требует валидного `meta.json` (ищет максимальный валидный snapshot) и останавливается на первом неполном/битом кадре/разрыве seq; `draft_delete` удаляет индекс и каталог; неизвестный/невалидный UUID → `DRAFT_NOT_FOUND`.
- IPC-поля `seq`/`nextSeq`/`validThroughSeq` используют `u32` (Specta не экспортирует BigInt-типы); формат кадра журнала на диске хранит `seq` как `u64`. Падение после `draft_begin` до строки индекса оставляет каталог-сироту (не удаляется автоматически).
- `document_save`/`document_save_as` с `draftId` после успешной записи пользовательского файла вызывают `mark_draft_saved`: пишут `saved`-маркер `{sha256,fileId,size,mtimeMs}`, затем удаляют индекс/meta/файлы; ошибка очистки не отменяет сохранение. При старте совпавший с диском `saved`-маркер удаляет черновик, изменённый/отсутствующий файл оставляет черновик восстановимым.
- `workspace_pick`/`workspace_close` дополнительно обновляют `workspace_state.root_path` в SQLite (путь только из Rust-диалога; renderer его не передаёт). `bootstrap.session.documents[].missing` выставляется при недоступном/подменённом (fileId) файле; сам черновик остаётся доступным через `draft_read`.

### Search (Stage 6 — реализовано)

Поиск по проекту реализован в `crates/cat-core/src/search.rs` и `src-tauri/src/commands/search.rs`; frontend — `src/services/search.ts`, `src/features/search/ProjectSearchModal.tsx` (с Stage 8–9 `ProjectSearchPanel` встроен в Tool Views как инструмент Search; `ProjectSearchModal` оставлена совместимой модальной обёрткой). Поиск в документе (модальное окно `FindReplaceModal`) остаётся функцией редактора (Q-19) и отдельных IPC-команд не вводит.

| Команда | Аргументы → возврат |
|---|---|
| `search_project(req, onEvent)` | `req = { query, regex, caseSensitive, extensions }`; `onEvent: Channel<SearchEvent>` → `SearchId` (сразу; worker шлёт `batch*`, затем `done`). Запуск поиска по проекту — существующее имя `search_project` |
| `search_cancel(searchId)` | → `()` — отмена конкретного поиска; неизвестный/уже завершённый `SearchId` → `SEARCH_NOT_FOUND` |

`SearchRequest`: `query: string` (непустая), `regex: boolean`, `caseSensitive: boolean`, `extensions: string[]` (расширения без ведущей точки, нормализуются backend'ом в lower-case; пустой массив — все файлы). Ошибка пустого query/некорректного расширения → `INVALID_ARGUMENT`; ошибка компиляции regex возвращается сразу из `search_project` (`SEARCH_INVALID_REGEX`), не через канал; отсутствие workspace → `NO_WORKSPACE`.

**`SearchId`:** отдельный Rust-тип — newtype-обёртка над `Uuid` (`struct SearchId(Uuid)`), уникальный идентификатор конкретной операции поиска; на IPC/в TypeScript передаётся как строка UUID (ручная реализация `specta::Type` → `String`).

**`SearchMatch` (Rust-поля; в TS-биндингах Specta — camelCase):**

| Rust-поле | TS-поле | Назначение |
|---|---|---|
| `relative_path` | `relativePath` | относительный путь файла (workspace-relative, `/`-разделители) |
| `line_number` | `lineNumber` | номер строки (с 1) |
| `line_text` | `lineText` | текст строки без завершающего перевода строки |
| `match_ranges` | `matchRanges` | массив `SearchRange` — по одному диапазону на каждое совпадение в строке |

**`SearchRange`:** `{ start: u32, end: u32 }` (в TS — `number`); `start`/`end` — беззнаковые смещения UTF-16 code units, нумерация с нуля относительно `line_text`, полуоткрытый диапазон `[start, end)`. Каждый найденный фрагмент представлен отдельным элементом `match_ranges`; для русского текста и символов за пределами BMP (суррогатные пары) смещения считаются именно в UTF-16, не в UTF-8 байтах и не в UTF-32 code points.

`SearchEvent = { type:"batch", matches: SearchMatch[] } | { type:"done", status:"completed"|"cancelled"|"failed", reason?: SearchDoneReason | null, totalMatches, filesScanned, skippedFiles, truncated, elapsedMs } | { type:"error", error: AppError }`. `SearchDoneReason`: `resultLimit | cancelled | io`. `status: "completed"` с `reason: "resultLimit"` означает достижение лимита 1000 диапазонов (`truncated: true`); `status: "cancelled"` — отмену; `status: "failed"` — ошибку worker (перед `done` может прийти `error`). Батч содержит до 50 `SearchMatch`-записей; `filesScanned` — успешно прочитанные и обработанные файлы; `skippedFiles` — пропущенные binary/неподдерживаемые/слишком большие (>4 МиБ)/reparse/нечитаемые файлы; `elapsedMs` — длительность. Обход файлов — через `ignore::WalkBuilder::build_parallel` без семантических фильтров (`standard_filters(false)`: hidden-файлы и файлы из `.gitignore` также ищутся; зависимость `ignore = 0.4.33`; `walkdir` как прямая зависимость не используется), с исключением `.git` и reparse points.

### Git + Diff (Stage 8–9 — реализовано 2026-12-29)

Все команды зарегистрированы в `AppManifest::commands` (`src-tauri/build.rs`), `specta_builder`/`generate_handler` (`src-tauri/src/lib.rs`), `capabilities/main.json` (`allow-*`) и сгенерированы в `src/bindings.ts`. Сервисы frontend: `src/services/git.ts`, `src/services/diff.ts`. Строковый тип `RepoRelPath` валидируется как `RelPath` (без абсолютных путей, traversal, ADS, `..`); ошибка → `GIT_INVALID_PATH`. Хэши — hex 4..64 (`GIT_INVALID_REF`), ветки проверяются `check-ref-format --branch` и списком локальных веток (`GIT_INVALID_REF`).

| Команда | Аргументы → возврат |
|---|---|
| `git_probe()` | → `GitProbe { available, version, repoRoot, branch, reason }`; `reason: "no_workspace"\|"not_found"\|"invalid_executable"\|"not_repository"\|null`; не бросает ошибок |
| `git_status()` | → `GitStatus { branch, upstream, detached, ahead, behind, files: GitFileStatus[] }`; `GitFileStatus { path, origPath, indexStatus, worktreeStatus, staged, unstaged, untracked, conflicted }` (porcelain v2 `-z -uall`) | |
| `git_branches()` | → `GitBranches { current, local: BranchInfo[], remote: BranchInfo[] }`; `BranchInfo { name, isCurrent, upstream }` |
| `git_stage(paths)` / `git_unstage(paths)` / `git_discard(paths)` | `paths: string[]` (≤512) → `GitStatus`; discard: tracked `restore --worktree`, untracked `clean -f -q`, конфликтные/staged-only пропускаются, конфликт → `GIT_CONFLICT` |
| `git_commit(message)` | `message: string` (непустое после trim, ≤64 КиБ, без NUL) → `GitCommitResult { commitHash, status }`; пустое сообщение/некорректный ввод → `INVALID_ARGUMENT`, нет staged изменений → `GIT_COMMAND_FAILED`, конфликты → `GIT_CONFLICT` |
| `git_branch_create(name)` / `git_branch_delete(name)` | `name: string` → `GitBranches`; create проверяет `check-ref-format --branch` и отсутствие дубликата; delete только локальную не-текущую ветку (`branch -d --`), текущая → `GIT_CONFLICT` |
| `git_checkout(branch)` | `branch: string` → `GitStatus`; только существующая локальная ветка; при staged/unstaged/conflicted изменениях → `GIT_CONFLICT` |
| `git_remotes()` | → `GitRemote[] { name, fetchUrl, pushUrl }`; userinfo в URL маскируется (`***@`) |
| `git_fetch()` / `git_pull()` / `git_push()` | → `GitOperationResult { status: "ok"\|"conflict", summary }`; pull — фиксированный `-c pull.rebase=false pull --no-edit`, push без force; без upstream (`branch.upstream == null`) → `GIT_NO_UPSTREAM` до сети; ошибки классифицируются в `GIT_AUTH_REQUIRED`/`GIT_NO_UPSTREAM`/`GIT_CONFLICT`/`GIT_COMMAND_FAILED`; summary санитизирован (URL-credentials маскируются) |
| `git_cancel()` | → `()` — кооперативная отмена активной команды (`GIT_CANCELLED`) |
| `git_history(limit, beforeHash?)` | `limit: 1..=200`, `beforeHash: string\|null` → `HistoryPage { commits: GitCommit[], nextBeforeHash }`; `GitCommit { hash, shortHash, authorName, authorEmail, date, subject, body }` |
| `git_commit_files(hash)` | → `GitChangedFile[] { path, origPath, status }` (`show --name-status -z`) |
| `git_worktree_diff(path, scope)` | `scope: "working"\|"staged"\|"head"` → `DiffPair`; working: index→worktree, staged: HEAD→index, head: HEAD→worktree; отсутствующая сторона → `null`; обе пусты → `DIFF_SOURCE_NOT_FOUND` |
| `git_commit_diff(hash, path)` | → `DiffPair` (первый родитель→коммит; root-коммит → левая сторона `null`) |
| `git_compare_commits(leftHash, rightHash, path)` | → `DiffPair` (произвольные два коммита) |
| `diff_texts(req)` | `req = DiffTextRequest { leftLabel, rightLabel, leftText, rightText }` → `DiffResult { leftLabel, rightLabel, rows: DiffRow[], stats, large }`; `DiffRow { kind: "equal"\|"add"\|"delete"\|"change", oldLine, newLine, oldText, newText }`; `DiffStats { additions, deletions, changes, unchanged }`; лимиты 32 МиБ/сторона и 50 000 строк (`DIFF_TOO_LARGE`), NUL → `DIFF_BINARY_UNSUPPORTED`; LF/CRLF/CR нормализуются |
| `document_read_disk_text(docId)` | → `TextBlob { label, text }` — текущий текст открытого документа с диска без изменения baseline-метаданных; untitled → пустой текст; используется Diff «буфер и диск» |

`DiffPair { left: TextBlob|null, right: TextBlob|null }`; binary/не-UTF-8 blob или worktree-файл → `DIFF_BINARY_UNSUPPORTED`; >32 МиБ → `DIFF_TOO_LARGE`. Сессия (`session_save`/`bootstrap`): в `SessionSnapshot`/`SessionState` добавлены `activeTool` (`explorer|search|terminal|git|diff|outline|markdown` — `markdown` добавлен в 0.10.0; по умолчанию `explorer`, неизвестное значение санитизируется в `explorer`) и `toolStatesJson` (JSON-объект ≤128 КиБ; хранится в envelope внутри существующего `ui_state.editor_layout_json`, схема SQLite не менялась); `terminalVisible` сохранён и равен `sidebarVisible && activeTool === "terminal"`. Команды Git/`diff_texts`/`document_read_disk_text` добавлены в manifest/capabilities/Specta-bindings; фронтенд вызывает только их через `src/services/{git,diff,files}.ts`.

**Дополнения 0.9.0 (Stage 8–9+; историческая запись):** контракт сессии и SQLite-схема v2 не менялись (envelope `{layout, activeTool, toolStates}` прежний). Новых команд Diff-сравнения нет; для независимого выбора File A/File B добавлена `documents_pick_single_file` (см. таблицу Workspace/Files/Documents; зарегистрирована в `src-tauri/src/lib.rs`, `build.rs`, `capabilities/main.json`; в bindings — `documentsPickSingleFile`). `documents_pick_for_compare` остаётся без изменений. Настройки Diff/терминала/Git/Tool Views передаются существующими `get_settings`/`set_settings` как новые поля JSON `settings.json` v1 (`DiffViewMode`, `DiffSettings`, `ToolViewsSettings`, расширенные `TerminalSettings`/`GitSettings`; см. CONFIGURATION.md); схема v1 остаётся аддитивной, Rust-парсер заполняет отсутствующие новые поля дефолтами (`fill_v1_defaults`) перед строгим `deny_unknown_fields`-разбором. Diff File A/File B: две независимые карточки с Choose/Change и Clear, Swap A/B, Reset comparison, авто-сравнение при выборе обоих файлов; предупреждение о совпадении одного и того же файла (нормализованные пути case-insensitive) блокирует сравнение; метки файлов сохраняются в `toolStatesJson` (diff), содержимое — нет (после рестарта нужен повторный выбор обоих файлов).

**Дополнения 0.10.0 (Stage 10 — Markdown Preview):** новая команда `open_external_link(url)` (`src-tauri/src/commands/external.rs` → `cat-core/src/external.rs::open_external_url`) зарегистрирована в `AppManifest::commands` (`src-tauri/build.rs`), `lib.rs`/`generate_handler!`, `capabilities/main.json` (`allow-open-external-link`) и в `src/bindings.ts` (`openExternalLink`); frontend-обёртка — `src/services/external.ts`. Вход — `url: string`; backend принимает только `http://`, `https://`, `mailto:` (длина ≤2048, без пробелов/control-символов, непустой host для http/https, непустые local/domain для mailto), отклоняет `javascript:`, `data:`, `file:`, `vbscript:`, `ftp:`, `ms-msdt:` и др.; ошибка валидации → `INVALID_ARGUMENT` (`params.field="url"`), сбой `ShellExecuteW` → `INTERNAL` (system). Сеть/навигация webview не используются. Изменения существующих команд: `cat-asset` (см. Workspace/Files/Documents) получил маршрут `/workspace/<docId>/<encoded path>` и нормализацию `/doc/` в пределах workspace; `open_external_url` из ранних планов не реализована (используется имя `open_external_link`). `Settings` дополнен секцией `markdown` (`MarkdownSettings`: `autoRefresh`, `syncScroll`, `fullWidth`, `wrapCodeBlocks`, `rawHtml: RawHtmlMode` `"escape"|"strip"`, `openLocalLinksInApp`); схема v1 остаётся аддитивной (`fill_v1_defaults`), `RawHtmlMode`/`MarkdownSettings` сгенерированы в bindings. Список допустимых `activeTool` расширен значением `markdown` (`explorer|search|terminal|git|diff|outline|markdown`); envelope `editor_layout_json` и SQLite schema v2 не изменялись. Никаких других новых команд/DTO/IPC-полей Stage 10 не вводит (Markdown парсится и рендерится только во frontend).

**Дополнения 0.9.1 (исправление Split View):** IPC-контракты, команды, DTO, capabilities и `src/bindings.ts` не менялись; версия метаданных обновлена до `0.9.1`. Новое правило Split View (`splitBlockReason`/`canSplitLayout`, запрет повторного разделения уже разделённого редактора, подсказки `menu.view.splitAlreadySplit`/`menu.view.splitNeedsTabs`) — только frontend-логика/UI (`layout.ts`, `documents.tsx`, `AppShell`, `MenuBar`, i18n); контракт сессии (`editor_layout_json` envelope) и SQLite schema v2 прежние. **Проверки 0.9.1 выполнены (2026-12-29):** typecheck, `check:versions` (`0.9.1`), `check:bindings`, cargo metadata/fmt, `cargo test -p cat-core --offline` 103/103 (214.80 с), `cargo check -p cat-desktop --offline`, `npm run build` — OK; Vitest 32 файла/225 тестов passed (`App.test.tsx` 65/65 + остальные 31 файл 160/160, `--pool=threads`; одиночный `npm run test` с дефолтным worker pool не завершился, ранний прогон App дал временные worker/load-флаки 5 timeout-type ошибок, чистый перезапуск 65/65); не выполнялись `cargo test --workspace`/`cat-desktop` (3 существующих теста), clippy, `tauri build`, ручной GUI/сетевой smoke.

### Terminal (Stage 7 — реализовано)

| Команда/канал | Контракт |
|---|---|
| `terminal_open(req, output, exit)` | `req = TerminalOpenRequest { cols, rows }` (`1..=1000`); `output: Channel<InvokeResponseBody>` — raw-байты PTY приходят в JS как `ArrayBuffer`-чанки (до ~64 КиБ, батчинг ~16 мс, ограниченная очередь/backpressure); `exit: Channel<TerminalExit>`; → `TerminalInfo { terminalId, shell, cwd }` (UUID-строка, `"powershell"｜"cmd"`, начальный каталог). Ошибки: `INVALID_TERMINAL_SIZE`, `INVALID_WORKING_DIRECTORY`, `TERMINAL_ALREADY_OPEN`, `TERMINAL_SPAWN_FAILED`, `TERMINAL_IO` |
| `terminal_write(terminalId, dataBase64)` | base64-декодирование (≤ 1 МиБ) и запись в PTY; `TERMINAL_NOT_FOUND`, `INVALID_ARGUMENT`, `TERMINAL_IO` | → `()` |
| `terminal_resize(terminalId, cols, rows)` | валидация размера и `ResizePseudoConsole`; `INVALID_TERMINAL_SIZE`, `TERMINAL_NOT_FOUND`, `TERMINAL_IO` | → `()` |
| `terminal_close(terminalId)` | завершение дерева процессов (Job Object), закрытие PTY, удаление сессии; повторный/неизвестный id → `TERMINAL_NOT_FOUND` | → `()` |

`TerminalExit = { exitCode: number | null, error: AppError | null }` (в Rust `Option<u32>`/`Option<AppError>`): при естественном завершении `exitCode` содержит код выхода, при ошибке ожидания процесса — `error`; после `terminal_close` exit-событие не отправляется, канал закрывается. `terminal_open` использует raw `Channel<InvokeResponseBody>`, поэтому не входит в типизированную таблицу Specta-команд: frontend вызывает его через `src/services/terminal.ts` (`invoke("terminal_open", { req, output, exit })`), а DTO `TerminalOpenRequest`/`TerminalInfo`/`TerminalExit` и команды `terminal_write`/`terminal_resize`/`terminal_close` генерируются в `src/bindings.ts`.

### Editor / Documents (Stage 4)

- `format_document(req)` — `FormatRequest { docId, text, languageId }` → `FormatResult { text, formatter }`; Rust-профили rustfmt/black/prettier; детали и ошибки — выше и `SECURITY.md` §6.2.
- Вкладки, области (panes), язык вкладки и активная вкладка — состояние frontend-сессии (`src/features/editor/layout.ts`, `src/stores/documents.tsx`); отдельные IPC-команды для layout не вводятся, персистентность идёт через `session_save`/`bootstrap` (Stage 5). Документы по-прежнему адресуются непрозрачным `docId`; `format_document` использует только `docId` (плюс текст/язык).

### Settings / Backup / Editor

| Команда | Аргументы → возврат | Статус |
|---|---|---|
| `get_settings()` | → `Settings` (при повреждённом/будущем файле — defaults в памяти без перезаписи файла); с 0.9.0 `Settings` включает `toolViews`/`diff` и новые поля `terminal`/`git`, с 0.10.0 — секцию `markdown` (`MarkdownSettings`, `RawHtmlMode`) (схема v1) | Реализовано (Stage 2/5; поля 0.9.0/0.10.0) |
| `set_settings(settings)` | полная модель → `Settings` (канонизированная); валидация (включая `git.refreshIntervalSeconds` 3..=3600, enum `markdown.rawHtml` `"escape"|"strip"`) и атомарная запись; строгий `deny_unknown_fields` | Реализовано (Stage 2/5; поля 0.9.0/0.10.0) |
| `import_settings()` | Rust-диалог → `Option<Settings>` (валидация/миграция и атомарная замена целиком; отмена → `None`) | Реализовано (Stage 5) |
| `export_settings()` | Rust save-диалог → `Option<String>` (отображаемый путь; текущая валидная модель pretty JSON) | Реализовано (Stage 5) |
| `select_backup()` | Rust-диалог, проверка архива → `Option<BackupPreview { token, appVersion, createdAt, includes }>` | **Planned — Stage 12** |
| `apply_backup(token)` | staged restore + marker; применяется при следующем старте → `()` | **Planned — Stage 12** |
| `format_document(req)` | `{ docId, text, languageId }` → `FormatResult { text, formatter }`; форматер выбирается по languageId, путь для edition берётся backend'ом из реестра docId | Реализовано (Stage 4) |

## 5. События

- `app:close-requested` (backend → frontend, один раз на запрос закрытия; payload пустой). Причина: перехват `CloseRequested` в Rust, чтобы frontend успел выполнить checkpoint/flush. Frontend отвечает `close_ready()`. Через 10 с backend закрывает окно принудительно; журнал уже на диске. Повторные запросы закрытия во время ожидания игнорируются (новый таймер и повторное событие не создаются); `close_ready` и таймер идемпотентны, побеждает первый сработавший.
- Других backend→frontend событий нет; настройки/тема применяются по ответу команд, внешние изменения файлов не отслеживаются фоновым watcher'ом (проверка штампа — на фокусе/сохранении).

## 6. Границы валидации

| Уровень | Что проверяет |
|---|---|
| Tauri/deserializer | типы, размер JSON-сообщения (лимит Tauri/собственный), enum-значения |
| Команда | принадлежность ID реестру, размеры текста (≤ 32 МиБ; format ≤ 4 МиБ), диапазоны, `search`-запрос, `draft` generation/seq/offsets, URL whitelist |
| `cat-core` | лексическая валидность RelPath/имён, handle-relative доступ, reparse/ADS, размеры файлов, состояния Git/сессий |
| `PathPolicy`/WinFs | выдача и использование grants, root handle, file identity, share modes |

## 7. Матрица «команда → capability»

Каждая команда из разделов выше (кроме `close_ready`/`restart_app` — они тоже команды и включаются) должна присутствовать в `AppManifest::commands` и в `permissions` capability как `allow-<command>`. Команда, забытая в manifest/capability, не должна быть вызываемой; тест этапа 1 проверяет, что вызов каждой команды из bindings разрешён, а незарегистрированная — отклонена. Stage 5 добавил в manifest/capability: `bootstrap`, `session_save`, `draft_begin`, `draft_append`, `draft_checkpoint`, `draft_read`, `draft_delete`, `import_settings`, `export_settings`. Stage 6 добавил `search_project`, `search_cancel` в `AppManifest::commands`, `generate_handler!`, Specta bindings и `src-tauri/capabilities/main.json` (`allow-search-project`, `allow-search-cancel`). Stage 7 добавил `terminal_open`, `terminal_write`, `terminal_resize`, `terminal_close` в `AppManifest::commands`, `generate_handler!` и `src-tauri/capabilities/main.json` (`allow-terminal-open`, `allow-terminal-write`, `allow-terminal-resize`, `allow-terminal-close`); `terminal_write`/`terminal_resize`/`terminal_close` и DTO терминала входят в Specta bindings, `terminal_open` вызывается через raw-канал. Stage 8–9 добавил команды Git (20), `diff_texts`, `document_read_disk_text` во все три места; 0.9.0 добавил `documents_pick_single_file` в `AppManifest::commands`, `generate_handler!`, Specta bindings и `src-tauri/capabilities/main.json` (`allow-documents-pick-single-file`); `documents_pick_for_compare` остался без изменений. 0.10.0 добавил `open_external_link` в `AppManifest::commands`, `lib.rs`/`generate_handler!`, Specta bindings (`openExternalLink`) и `src-tauri/capabilities/main.json` (`allow-open-external-link`); остальные команды Stage 10 не добавляет, `build.rs` использует существующий `AppManifest::commands`-механизм.
