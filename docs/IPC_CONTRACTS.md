# cat# — IPC-контракты

## 1. Общие правила

- Frontend вызывает только `invoke` через `src/services/*`; DTO и имена команд генерируются из Rust (`specta` + `tauri-specta`) в `src/bindings.ts`. `npm run check:bindings` падает при расхождении. Stage 4 добавляет `src/services/editor.ts::formatDocument` (команда `format_document`); остальные команды не менялись.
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
- `capabilities/main.json`: `windows: ["main"]`, permissions: `allow-<каждая команда из списка ниже>` + `core:event:allow-listen`, `core:event:allow-unlisten`. Без `core:default`, без `core:window:*`, без plugin permissions (`dialog`, `opener`, `fs`, `shell`, `http`). Диалоги/opener вызываются только из Rust.
- `tauri.conf.json`:
  - `app.withGlobalTauri: false`, `app.security.assetProtocol.enable: false`, `app.security.capabilities: ["main-capability"]`.
  - CSP (production): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http://cat-asset.localhost; font-src 'self'; connect-src ipc: http://ipc.localhost; object-src 'none'; frame-src 'none'; media-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
  - `app.security.dangerousDisableAssetCspModification: ["style-src"]` — иначе Tauri добавит nonce/hash к `style-src`, и `'unsafe-inline'` перестанет действовать для runtime-`<style>` CodeMirror/xterm. `script-src` остаётся под nonce/hash Tauri, без `'unsafe-inline'`/`'unsafe-eval'`.
  - Custom protocol URL на Windows: `http://cat-asset.localhost/...` (не `cat-asset://...`); при `useHttpsScheme=true` был бы `https://...` — значение фиксируется `false`. Dev CSP проверяется отдельно, release CSP — на собранном приложении.
- `cat-asset` регистрируется через `Builder::register_uri_scheme_protocol`; только GET; ответы с `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Content-Security-Policy: default-src 'none'`.

## 4. Команды

### App / Diagnostics

| Команда | Возврат | Назначение |
|---|---|---|
| `bootstrap()` | `Bootstrap { app, settings, session, workspace, systemLocale }` | Стартовые данные; контент документов загружается отдельно `document_load` |
| `app_info()` | `AppInfo` | Версия, identifier, схема БД/настроек |
| `run_diagnostics()` | `DiagnosticsReport` | Проверка модулей/инструментов |
| `open_log_file()` | `()` | Открыть `logs/cat.log` |
| `log_frontend(entries)` | `()` | Запись frontend-ошибок/событий (лимит размера) |
| `open_external_url(url)` | `()` | Whitelist `https`, `http`, `mailto` |
| `check_update()` | `UpdateCheck` | `UpToDate | Available(info) | NotConfigured`; сетевые ошибки — `UPDATE_CHECK_FAILED` |
| `close_ready()` | `()` | Frontend завершил flush; backend закрывает окно |
| `restart_app()` | `()` | Перезапуск после `apply_backup` |
| `create_backup()` | `Option<String>` | Rust save-диалог; создаёт `.catbackup` настроек и служебной БД (без документов/черновиков/логов) |

### Workspace / Files / Documents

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
| `documents_pick_for_compare()` | → `Option<[GrantRef; 2]>` |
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
- `documents_pick_for_compare` требует ровно два выбранных файла; иное количество → `INVALID_ARGUMENT`; отмена → `null`.
- `document_save_as`: `suggestedName` используется только как начальное имя в нативном диалоге (невалидное имя заменяется заголовком документа); перезапись подтверждается самим системным save-диалогом. При отмене — `null`.
- `workspace_stat`: `binary` — эвристика по первым 8 КиБ (наличие NUL), `null` для каталогов/reparse. `workspace_list` сортирует: каталоги, затем reparse-элементы, затем файлы (case-insensitive).
- `document_create_untitled` создаёт документ с пустым текстом, `encoding="utf8"`, `eol="crlf"`, `stamp=null`; `document_save` для untitled возвращает `INVALID_ARGUMENT` (используется `document_save_as`).
- `cat-asset`: `GET http://cat-asset.localhost/doc/<docId>/<percent-encoded relative path>`; не-GET → 405; ошибки → 404/403/413/500 с теми же security-заголовками. Dev-совместимость: `GET /stage1/pixel.png` возвращает статический 1×1 PNG для `?stage1Probe=1`.
- Tauri: `tauri-plugin-dialog` инициализируется в Rust, но его команды не входят в `capabilities/main.json`; frontend вызывает только перечисленные выше app-команды. `build.rs` и capability дополнены `allow-*` для всех 21 новых команд.

**Уточнения реализации Stage 4 (`format_document`).**
- `FormatRequest { docId, text, languageId }` (camelCase в TS, `FormatRequest_Deserialize` в bindings) → `FormatResult { text, formatter }`; command `format_document` добавлена в `AppManifest::commands`, `generate_handler!`, Specta bindings и `allow-format-document` в `capabilities/main.json`.
- Backend проверяет `docId` по реестру документов (`DOCUMENT_NOT_FOUND` для неизвестного/закрытого) и берёт edition для Rust из ближайшего `Cargo.toml` в workspace (package/workspace.package, `edition.workspace = true` → корневой манифест; иначе `2024`) через handle-relative чтение; renderer не передаёт путь/edition/флаги. Остальные поддерживаемые языки: `python`, `javascript`, `typescript`, `json`, `css`, `html`, `markdown`; неподдерживаемый `languageId` → `INVALID_ARGUMENT`.
- Вход > 4 МиБ → `INVALID_ARGUMENT`; внешние ошибки: `FORMATTER_NOT_FOUND`, `FORMATTER_FAILED`, `FORMATTER_TIMEOUT`, `FORMATTER_CANCELLED`, `FORMATTER_OUTPUT_TOO_LARGE`, `FORMATTER_OUTPUT_INVALID`; общие ошибки ProcessRunner: `PROCESS_SPAWN_FAILED`, `PROCESS_OUTPUT_LIMIT`, `PROCESS_TIMEOUT`, `PROCESS_CANCELLED`. Процесс запускается только через `ProcessRunner` (Job Object, без shell); запись в пользовательский файл не выполняется — результат применяется frontend одной транзакцией CodeMirror.
- Frontend-сервис — `src/services/editor.ts::formatDocument`; пункт «Правка → Форматировать документ» доступен только для активной не-readOnly вкладки с поддерживаемым языком; при устаревании буфера/смене вкладки во время вызова результат не применяется (`documents.formatStale`).

### Session / Drafts

| Команда | Аргументы → возврат |
|---|---|
| `session_save(snapshot)` | `{ layout: LayoutNode, panes: PaneSnapshot[], tabs: TabSnapshot[], sidebarVisible, terminalVisible }` → `()`; backend валидирует дерево/ID/документы |
| `draft_begin(docId, text)` | → `DraftInfo { draftId, generation: 0, nextSeq: 1 }` |
| `draft_append(draftId, generation, seq, patches)` | `patches: Vec<TextPatch { from, to, insert }>` (UTF-16 offsets CM) → `DraftAck`; seq строго следующий |
| `draft_checkpoint(draftId, generation, text)` | → `DraftInfo` с `generation+1` (атомарный новый snapshot/journal/meta) |
| `draft_read(draftId)` | → `DraftRecovery { base, generation, snapshot, patches, validThroughSeq, truncated }` |
| `draft_delete(draftId)` | → `()` (только по явному «Не сохранять»/после save) |

`session_save` не принимает пути/контент. Backend сохраняет записи `documents` из собственного реестра. `TabSnapshot { tabId, docId, paneId, position, active, languageOverride?, draftId? }`.

### Search

| Команда | Аргументы → возврат |
|---|---|
| `search_project(req, onEvent)` | `req = { query, regex, caseSensitive, extensions }`; `onEvent: Channel<SearchEvent>` → `SearchId` (сразу; worker шлёт `batch*`, затем `done`) |
| `search_cancel(searchId)` | → `()` |

`SearchEvent = { type:"batch", matches: SearchMatch[] } | { type:"done", status:"completed"|"cancelled"|"failed", reason?: SearchDoneReason, totalMatches, filesScanned, skippedFiles, truncated, elapsedMs } | { type:"error", error: AppError }`. `SearchDoneReason`: `resultLimit | cancelled | io`. Ошибка regex возвращается сразу из `search_project` (`SEARCH_INVALID_REGEX`), не через канал.

### Git

| Команда | Аргументы → возврат |
|---|---|
| `git_probe()` | → `GitProbe { available, version?, repoRoot?, branch?, reason? }` |
| `git_status()` | → `GitStatus { branch?, detached, ahead, behind, files: GitFileStatus[] }` |
| `git_branches()` | → `GitBranches { current?, local: BranchInfo[] }` |
| `git_stage(paths)` / `git_unstage(paths)` | `Vec<RepoRelPath>` → `GitStatus` |
| `git_commit(message)` | → `GitCommitResult { commitHash, status }` |
| `git_checkout(branch)` | → `GitStatus` |
| `git_pull()` | → `GitOperationResult { status, summary }` |
| `git_push()` | → `GitOperationResult { status, summary }` |
| `git_history(limit, beforeHash?)` | → `HistoryPage { commits: GitCommit[], nextBeforeHash? }` |
| `git_worktree_diff(path, scope)` | `scope: "working"|"staged"` → `DiffPair` |
| `git_commit_files(hash)` | → `Vec<GitChangedFile>` |
| `git_commit_diff(hash, path)` | → `DiffPair` |

`DiffPair { left: TextBlob|null, right: TextBlob|null }`; лимиты — Diff; `RepoRelPath` валидируется. 

### Terminal

| Команда/канал | Контракт |
|---|---|
| `terminal_open(req, output, exit)` | `req = { cols, rows }`; `output: Channel<raw bytes>` (приходит как `ArrayBuffer`); `exit: Channel<TerminalExit { exitCode?: number, error?: AppError }>`; → `TerminalInfo { terminalId, shell, cwd }` |
| `terminal_write(terminalId, dataBase64)` | → `()` |
| `terminal_resize(terminalId, cols, rows)` | → `()` |
| `terminal_close(terminalId)` | → `()` |

### Editor / Documents (Stage 4)

- `format_document(req)` — `FormatRequest { docId, text, languageId }` → `FormatResult { text, formatter }`; Rust-профили rustfmt/black/prettier; детали и ошибки — выше и `SECURITY.md` §6.2.
- Вкладки, области (panes), язык вкладки и активная вкладка — состояние frontend-сессии в памяти (`src/features/editor/layout.ts`, `src/stores/documents.tsx`); отдельные IPC-команды для layout не вводятся (SQLite-сессия/`session_save` — Stage 5). Документы по-прежнему адресуются непрозрачным `docId`; `format_document` использует только `docId` (плюс текст/язык).

### Settings / Backup / Editor

| Команда | Аргументы → возврат |
|---|---|
| `get_settings()` | → `Settings` (при повреждённом/будущем файле — defaults в памяти без перезаписи файла) |
| `set_settings(settings)` | полная модель → `Settings` (канонизированная); валидация и атомарная запись |
| `import_settings()` | Rust-диалог → `Option<Settings>` |
| `export_settings()` | Rust save-диалог → `Option<String>` (отображаемый путь) |
| `select_backup()` | Rust-диалог, проверка архива → `Option<BackupPreview { token, appVersion, createdAt, includes }>` |
| `apply_backup(token)` | staged restore + marker; применяется при следующем старте → `()` |
| `format_document(req)` | `{ docId, text, languageId }` → `FormatResult { text, formatter }`; форматер выбирается по languageId, путь для edition берётся backend'ом из реестра docId |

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

Каждая команда из разделов выше (кроме `close_ready`/`restart_app` — они тоже команды и включаются) должна присутствовать в `AppManifest::commands` и в `permissions` capability как `allow-<command>`. Команда, забытая в manifest/capability, не должна быть вызываемой; тест этапа 1 проверяет, что вызов каждой команды из bindings разрешён, а незарегистрированная — отклонена.
