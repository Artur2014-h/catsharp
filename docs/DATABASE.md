# cat# — Данные: SQLite, JSON, черновики, backup/restore

## 1. Разделение ответственности

| Хранилище | Что хранит | Что не хранит |
|---|---|---|
| SQLite `app.db` | UI-состояние окна/панелей, дерево panes/вкладки, workspace, реестр открытых документов (пути — только как доверенные метаданные backend), base-штампы, индекс черновиков | Содержимое документов, тексты черновиков, настройки, секреты |
| JSON `settings.json` | Пользовательские настройки (CONFIGURATION.md) | Документы, сессии |
| Файлы `drafts/<id>/` | Snapshot + журнал патчей (несохранённые изменения), meta | Сохранённые документы |
| Пользовательские файлы | Сами документы | — |
| `.catbackup` (zip) — Planned — Stage 12 | Манифест + `settings.json` + согласованный снимок `app.db` | Документы, черновики, логи |
| `logs/cat.log` — Planned — Stage 12 | Локальный журнал | Тексты документов/черновиков, ввод терминала |

Расположение (через Tauri `app_local_data_dir()`): `%LOCALAPPDATA%\com.catsharp.desktop\` (identifier `com.catsharp.desktop`). В Stage 1–10/0.10.0 используются `app.db` (schema v2), `settings.json` (v1), `drafts/`; `logs/cat.log`, `restore/` (staging), `restore-previous/` — Planned — Stage 12. Portable-сборка использует то же расположение (не пишет рядом с exe).

## 2. SQLite

Параметры соединения: `PRAGMA foreign_keys=ON`, `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`. Одно соединение за `Database` под `Mutex<Connection>`; тяжёлые операции команд выполняются через `spawn_blocking`, поэтому конкурентные записи внутри процесса сериализованы.

### 2.1 Схема (schema v2, `PRAGMA user_version = 2`)

Схема v1 (Stage 2) сохранена как шаг миграции `v1 → v2`; Stage 5 добавляет в `ui_state` сохранение ширины левой панели (`sidebar_width`, Q-26/Q-41) и активной области (`active_pane_id`). **Stage 8–9** не меняет схему (остаётся v2, новых таблиц/колонок нет): `editor_layout_json` хранит envelope `{"layout": LayoutNode, "activeTool": "explorer|search|terminal|git|diff|outline|markdown", "toolStates": {…}}` (`markdown` добавлен в 0.10.0) (≤128 КиБ; только view-состояние инструментов — папки/выбор/фильтры/вкладка/режим/прокрутка/источник Diff, без содержимого документов, черновиков и секретов). Старые записи с голым `LayoutNode` читаются с `activeTool="explorer"`, `toolStates={}`; при повреждённом envelope используется fallback одной панели, `toolStates` сбрасывается в `{}`; `SessionService::save_session` отклоняет `toolStatesJson` не-объект/слишком большой (`SESSION_INVALID`). `terminal_visible` сохранён и равен `sidebar_visible && activeTool == "terminal"`. **0.9.0 (Stage 8–9+) не меняет SQLite schema v2 и контракт envelope** (`layout`/`activeTool`/`toolStates` те же; в `toolStates` Diff для файлового источника сохраняются только метки File A/File B, без содержимого). Единственное изменение хранения — аддитивные секции/поля в JSON `settings.json` v1 (`toolViews`, `diff`, новые поля `terminal`/`git`; см. CONFIGURATION.md); миграция БД не требуется. `settings.toolViews` влияет лишь на то, что frontend восстанавливает/сохраняет в существующих полях сессии: при `preservePanelWidth=false` используется/сохраняется 260, при `preserveState=false` — `{}`/`"{}"`, при `rememberActiveTool=false` — `explorer`; при bootstrap split-раскладка с <2 живыми вкладками нормализуется в одну область без изменения схемы, раскладки с ≥2 живыми вкладками и их `ratio` восстанавливаются как сохранены. **0.9.1 не меняет SQLite schema v2, envelope и формат хранения:** запрет повторного разделения Split View (`splitBlockReason`/`canSplitLayout`, подсказка `menu.view.splitAlreadySplit`) — только frontend-логика/UI; при bootstrap split-раскладка остаётся разделённой только при ≥2 живых вкладках (иначе нормализуется в одну область), восстановленная одиночная сессия с ≥2 живыми вкладками допускает разделение; `settings.json` v1 не расширялся. **0.10.0 (Stage 10 — Markdown Preview) не меняет SQLite schema v2, таблицы и контракт envelope** (`layout`/`activeTool`/`toolStates` те же; `activeTool` теперь допускает значение `markdown`, неизвестные id по-прежнему санитизируются в `explorer`); Markdown Preview/Outline не хранят содержимое документов в сессии/`toolStatesJson` — preview/outline строятся из текущего буфера/исходника. Единственное изменение хранения — аддитивная секция `markdown` в JSON `settings.json` v1 (`autoRefresh`, `syncScroll`, `fullWidth`, `wrapCodeBlocks`, `rawHtml` `"escape"|"strip"`, `openLocalLinksInApp`; `fill_v1_defaults` добавляет отсутствующую секцию, строгий `deny_unknown_fields`/enum сохранены; см. CONFIGURATION.md); миграция БД не требуется. **Проверки 0.10.0 выполнены (2026-12-29):** typecheck — OK; `check:versions` — `versions match: 0.10.0`; `check:bindings` — bindings are up to date (`openExternalLink`, `MarkdownSettings`, `RawHtmlMode`, `Settings.markdown`); cargo metadata — OK (`cat-core`/`cat-desktop` 0.10.0); fmt — OK; `cargo test -p cat-core --offline` — **106/106** (137 с; оговорка о временном сбое существующего environment-sensitive `process::tests::timeout_kills_the_whole_process_tree` в раннем полном прогоне — целевой перезапуск 1/1, повторный полный 106/106); `cargo check -p cat-desktop --offline` — OK; build — OK (только существующие предупреждения; main bundle ~1,393 kB / 421 kB gzip); Vitest — **37 файлов/257 тестов passed** (`App.test.tsx` 68/68 + остальные 36 файлов 189/189; новый markdown-набор 5 файлов 28/28; оговорка: одиночный `npm run test` с дефолтным worker pool не завершён standalone, все файлы покрыты группами `--pool=threads`); не выполнялись `cargo test --workspace`/`cat-desktop`, clippy, `tauri build`, ручной GUI smoke; исторические проверки 0.9.1 выполнены (typecheck, `check:versions` 0.9.1, `check:bindings`, cargo metadata/fmt, `cargo test -p cat-core` 103/103 (214.80 с), `cargo check -p cat-desktop`, build, Vitest 32 файла/225 тестов passed с оговоркой о runner'е).

```sql
CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE ui_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  window_x INTEGER, window_y INTEGER,
  window_width INTEGER NOT NULL, window_height INTEGER NOT NULL,
  window_maximized INTEGER NOT NULL DEFAULT 0,
  sidebar_visible INTEGER NOT NULL DEFAULT 1,
  terminal_visible INTEGER NOT NULL DEFAULT 0,
  editor_layout_json TEXT NOT NULL DEFAULT '{"type":"pane","paneId":"pane-1"}',
  -- v2:
  sidebar_width INTEGER NOT NULL DEFAULT 260,  -- 200..480, UI clamp
  active_pane_id TEXT
  -- LayoutNode: {"type":"pane","paneId":"..."} | {"type":"split","dir":"row"|"column","ratio":0.5,"a":...,"b":...}
  -- ratio добавлен в hotfix v0.5.1; старые layout без ratio читаются с default 0.5 (валидация 0<ratio<1)
);

CREATE TABLE workspace_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  root_path TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE documents (
  doc_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('workspace','external','untitled')),
  workspace_rel_path TEXT,          -- только для kind='workspace'
  file_path TEXT,                   -- доверенный путь, только backend; NULL для untitled
  title TEXT NOT NULL,
  encoding TEXT NOT NULL DEFAULT 'utf8',
  eol TEXT NOT NULL DEFAULT 'crlf',
  base_file_id TEXT,                -- volume serial + file index (hex), NULL для нового/untitled
  base_size INTEGER, base_mtime_ms INTEGER, base_sha256 TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE recovery_drafts (
  draft_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  generation INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE session_tabs (
  tab_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES documents(doc_id) ON DELETE CASCADE,
  pane_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 0,
  language_override TEXT,
  draft_id TEXT REFERENCES recovery_drafts(draft_id) ON DELETE SET NULL,
  UNIQUE (pane_id, position)
);

CREATE INDEX idx_session_tabs_doc ON session_tabs(doc_id);
CREATE INDEX idx_recovery_drafts_doc ON recovery_drafts(doc_id);
```

- Пути в `documents` записывает только backend при открытии/сохранении; renderer присылает лишь `docId`/`tabId`/`paneId`/layout. Startup валидирует `user_version`; более новая версия → `DB_SCHEMA_UNSUPPORTED` без записи.
- **Stage 3:** реестр документов, workspace, grants и `recovery_drafts`/`session_tabs` на этом этапе находились в памяти backend (`FileService`); `document_save*` принимал `draftId`, но не создавал и не удалял черновики.
- **Реализация Stage 5:** `crates/cat-core/src/session.rs` (`SessionService`, `Bootstrap`, `SessionState`/`SessionSnapshot`, `DraftInfo`/`DraftAck`/`DraftRecovery`), `db.rs` (миграция v1→v2), `src-tauri/src/commands/session.rs` (`bootstrap`, `session_save`, `draft_begin/append/checkpoint/read/delete`). `documents` заполняется backend'ом из реестра (`FileService::persistence_record`) при `draft_begin` и `session_save`; renderer передаёт только ID/раскладку/`draftId`. Внешние документы при старте переоткрываются по доверенному `file_path` из БД через `winfs::open_external_parent` (reparse запрещён); workspace — из `workspace_state.root_path`. Недоступные/подменённые файлы помечаются `missing` в `SessionState.documents`, черновик при этом остаётся читаемым. При загрузке повреждённый layout или ссылки вкладок на отсутствующие области/документы безопасно нормализуются в одну область с сохранением валидных вкладок. `draft_append`/`draft_checkpoint` на IPC используют `u32` для `seq`/`nextSeq` (в кадре журнала — `u64`); лимиты: текст черновика 64 МиБ, кадр 64 МиБ, до 10 000 патчей на append. `saved`-маркер и `recovery_drafts` очищаются при старте или после сохранения; неопознанные каталоги не удаляются.
- `recovery_drafts` — индекс для обнаружения и привязки; источник истины по содержимому — каталог `drafts/<draftId>/`. При расхождении каталог не удаляется автоматически (см. 3.6).
- Удаление `documents` допустимо только когда на него нет ссылок в `session_tabs`; закрытие вкладки удаляет строку `session_tabs`, затем при отсутствии ссылок — `documents` и его черновик после явного решения пользователя.

### 2.2 Миграции и целостность

- Миграции — встроенные шаги `vN → vN+1`, каждый в отдельной транзакции с обновлением `PRAGMA user_version`. Этап 5: `v0 → v1` (создание таблиц) и `v1 → v2` (`ALTER TABLE ui_state ADD COLUMN sidebar_width ...`, `active_pane_id`); повторное открытие v2 — no-op. Версия выше поддерживаемой отклоняется `DB_SCHEMA_UNSUPPORTED` до изменения pragma/WAL (файл не перезаписывается). Ошибка миграции откатывает транзакцию SQLite.
- **Фактическое поведение при ошибке открытия БД (Stage 1–5):** `Database::open` возвращает ошибку (включая `DB_SCHEMA_UNSUPPORTED`) без изменения файла; `AppState::initialize` перехватывает любую такую ошибку, пишет её через `tracing` и **запускает приложение с in-memory БД**, чтобы окно открылось с пустой сессией. Сессия в этом режиме не сохраняется на диск; файл на диске не перезаписывается. Локализованного пользовательского уведомления и файлового журнала пока нет — это Planned — Stage 12 (диагностика/логирование).
- `PRAGMA integrity_check` при старте не выполняется каждый раз (дорого); выполняется в диагностике и на снимке при backup/restore.
- WAL/SHM: штатные sidecar-файлы; прямое копирование `app.db` без SQLite Backup API запрещено.

### 2.3 Backup (`create_backup`, `.catbackup`) — Planned — Stage 12

> Формат и алгоритм ниже — проектная спецификация Stage 12; в Stage 1–5 команда, `backup.rs` и архивы `.catbackup` не реализованы.

1. SQLite **Online Backup API** (`rusqlite::backup`) создаёт согласованную копию во временный файл вне `app.db` (WAL учитывается API; итог — один самодостаточный файл, `journal_mode=DELETE`, без `-wal`/`-shm`).
2. К снимку: `PRAGMA integrity_check` = `ok` и `user_version` поддерживается.
3. `settings.json` читается как согласованный файл (текущая валидная модель) и сериализуется в архив.
4. Zip пишется во временный файл: `manifest.json` (`format:"cat-backup"`, `formatVersion:1`, `appVersion`, `createdAt`, `includes:["settings","database"]`, `sha256` каждого вложения), `settings.json`, `app.db`. Затем временный файл атомарно переименовывается в выбранный путь.
5. UI и манифест явно сообщают: **«Резервная копия настроек и служебных данных cat#. Документы пользователя, несохранённые черновики и логи не включаются.»** Резервирование пользовательских файлов — только вручную средствами ОС; приложение не создаёт ложного впечатления, что документы сохранены в архив.

### 2.4 Restore: двухфазный, только при закрытой БД (Planned — Stage 12)

> Описанный ниже `select_backup`/`apply_backup`/restore-маркер и каталоги `restore/`/`restore-previous/` в Stage 1–5 не реализованы.

Во время работы приложения `app.db`, `-wal`, `-shm` не заменяются.

1. `select_backup()`: Rust-диалог; архив читается в память/потоково с ограничениями (размер, число файлов); проверяются только ожидаемые имена (zip-slip невозможен), размеры, checksums, манифест, версия формата; `app.db` извлекается в `restore/staging/app.db`, проверяются `integrity_check` и `user_version`. Возвращается `BackupPreview` и одноразовый `token` (живёт в памяти).
2. `apply_backup(token)`: staged-файл и `settings.json` остаются в `restore/staging/`; атомарно (temp+rename) создаётся `restore/pending.json` (`{formatVersion, stagedAt, backupCreatedAt, appVersion, filesChecksums}`), fsync. Ничего в рабочем `app.db`/настройках ещё не заменено. Frontend после подтверждения вызывает `restart_app()`. Если приложение продолжает работать, working data не изменяются.
3. При следующем старте **до открытия SQLite** backend видит `restore/pending.json`:
   - повторно проверяет checksums и integrity staged-файлов; при ошибке — удаляет/переименовывает маркер в `restore/failed-<ts>/`, работает с текущими данными, показывает ошибку (без автоматических повторов);
   - переносит текущие `app.db`, `app.db-wal`, `app.db-shm` (если есть) и `settings.json` в `restore-previous/`; текущие `drafts/` — в `restore-previous/drafts/` (не удаляются: черновики не входят в backup);
   - удаляет sidecar-файлы у восстанавливаемого `app.db` (их нет), атомарно перемещает staged `app.db` → `app.db`, staged `settings.json` → `settings.json`;
   - открывает БД, проверяет `user_version`, применяет миграции; при успехе удаляет `pending.json`; при ошибке открытия маркер переводится в `failed`, предыдущие файлы остаются в `restore-previous/`, приложение показывает сообщение с путём; автоматического отката нет.
4. После восстановления сессия/документы прежнего состояния в БД отсутствуют (они были заменены снимком); черновики текущего состояния сохранены в `restore-previous/drafts` и не подключаются к восстановленной сессии.

`restore/` и `restore-previous/` не входят в backup и чистятся только вручную/по явному действию; диагностика показывает их наличие.

## 3. Черновики: snapshot + журнал патчей

### 3.1 Каталог

`drafts/<draftId>/` (`draftId` — UUID, выданный backend):

- `meta.json` — `{ formatVersion: 1, draftId, docId, generation, base: {fileId,size,mtimeMs,sha256} | null, createdAt, updatedAt }` (атомарная запись temp+rename+fsync).
- `snapshot.<generation>` — полный текст документа на UTF-8 (внутренние `\n`).
- `journal.<generation>` — append-only кадры: `[magic u32][version u16][seq u64][payloadLen u32][crc32c u32][payload JSON]`; payload — массив `{from,to,insert}` (UTF-16 offsets CodeMirror, как их присылает frontend).
- `saved` — маркер успешного сохранения в пользовательский файл (см. 3.4).

### 3.2 Создание (`draft_begin`)

1. Frontend при первом изменении dirty-документа вызывает `draft_begin(docId, currentText)`.
2. Backend создаёт каталог, пишет `snapshot.0`, пустой `journal.0`, fsync, затем атомарно `meta.json` (generation=0), затем вставляет строку в `recovery_drafts` (SQLite).
3. Возвращает `DraftInfo { draftId, generation:0, nextSeq:1 }`. Только после этого commit черновика считается подтверждённым. До получения ответа frontend держит изменения в очереди и не удаляет их; при ошибке показывает предупреждение. Окно между первым нажатием и подтверждением `draft_begin` не защищено журналом — это явная граница гарантии (авария в этот момент может потерять первые правки).

### 3.3 Обновление (`draft_append`, `draft_checkpoint`)

- Frontend после каждого CodeMirror-транзакции (в пределах animation frame) отправляет `draft_append(draftId, generation, seq, patches)`; запросы идут строго последовательно (очередь). Backend проверяет generation, `seq = lastSeq+1`, размеры, дописывает кадр в `journal.<generation>` и выполняет `write` (без `fsync` на каждый патч — иначе ввод бы тормозил). После `write` данные находятся в кэше ОС и переживают сбой процесса, но не гарантированно отключение питания.
- **Checkpoint** вызывается frontend при: размере журнала > 1 МиБ, > 500 патчей, простое > 2 с, закрытии вкладки/приложения и перед сохранением. Frontend приостанавливает отправку патчей, отправляет `draft_checkpoint(draftId, generation, currentText)`. Backend пишет `snapshot.<g+1>`, fsync, пустой `journal.<g+1>`, fsync, атомарно заменяет `meta.json` (generation+1), обновляет `recovery_drafts.generation`, затем удаляет старые файлы поколения `g`. Возвращает новый `generation`; очередь продолжается с `seq=1`.
- Патчи с устаревшей generation → `DRAFT_GENERATION_STALE` (frontend обязан выполнить checkpoint заново); нарушение seq → `DRAFT_SEQUENCE_GAP`. Автоматических повторов нет.

### 3.4 Сохранение и удаление

- `document_save` / `document_save_as` при наличии `draftId`: после успешной атомарной замены пользовательского файла backend перечитывает/проверяет его штамп, пишет в каталог черновика `saved` (`{ sha256, fileId, size, mtimeMs }`, fsync), затем удаляет каталог (сначала meta/индекс, затем файлы; при ошибке удаления каталог остаётся с маркером).
- При старте/восстановлении: если `saved` существует и текущий файл на диске имеет указанный sha256/fileId — черновик считается устаревшим и удаляется без пометки dirty. Если файл изменён/отсутствует — черновик показывается как восстановимый (возможен лишний запрос сохранить, но не потеря данных).
- «Не сохранять» при закрытии вкладки/приложения → `draft_delete(draftId)`: удаление `recovery_drafts` и каталога. Это единственный путь удаления по инициативе frontend.

### 3.5 Чтение и восстановление (`draft_read`)

Backend читает `meta.json` (при повреждении — ищет наибольшее поколение с валидным snapshot), загружает `snapshot.<g>`, затем последовательно читает кадры `journal.<g>`: проверяет длину, magic/version, CRC32C и непрерывность seq; на первом неполном/повреждённом кадре останавливается. Возвращает `DraftRecovery { generation, snapshot, patches, validThroughSeq, truncated }`. Frontend создаёт `EditorState` из snapshot и применяет патчи по порядку; если патч не применяется (повреждение/рассинхрон) — останавливается и показывает предупреждение о восстановлении до последнего корректного места. После восстановления документ помечается dirty, история undo пуста. Если исходный файл имеет другой stamp, чем `base`, конфликт обнаруживается при сохранении/фоновой проверке.

### 3.6 Согласование при старте и крайние случаи

- Авария после `draft_begin` диска, но до вставки в `recovery_drafts`: каталог без строки индекса. Backend **не удаляет** неопознанные каталоги; они остаются в `drafts/`, диагностика выводит их список; автоматическое подключение к вкладкам невозможно (нет связи с документом), но данные не теряются.
- Авария при checkpoint: `meta.json` указывает либо на старое поколение (файлы старого поколения ещё не удалены), либо на новое (snapshot/journal нового уже fsync). Удаление старых файлов идёт после успешной замены meta.
- Авария при сохранении: (a) до замены пользовательского файла — черновик цел; (b) после замены до записи `saved` — черновик остаётся и может привести к повторному предложению сохранить; данные не теряются; (c) после `saved` до удаления — удаляется при старте.
- Переполнение диска/ошибка записи журнала → `draft_append` возвращает `DRAFT_IO`; frontend показывает постоянное предупреждение и пытается выполнить checkpoint при следующем изменении; сохранение в пользовательский файл остаётся доступным.
- Отключение питания: последние кадры/journal без `fsync`, а также файлы snapshot до завершения checkpoint могут отсутствовать; восстановление ограничивается последним завершённым snapshot + целыми кадрами. Абсолютная сохранность не обещается.
- Содержимое черновиков не попадает в SQLite, backup, логи и диагностический отчёт.
- **Реализация Stage 5:** кадр журнала — little-endian `[magic u32=0x43415444][version u16=1][seq u64][payloadLen u32][crc32c u32][payload JSON]`, CRC32C Castagnoli реализован в `session.rs` и проверен тестом. `draft_read` при повреждённом `meta.json` выбирает наибольшее поколение с валидным UTF-8 snapshot и помечает восстановление `truncated=true`; журнал читается до первого неполного/битого кадра или разрыва seq. `draft_append` не делает `fsync` (данные в кэше ОС), `draft_checkpoint` пишет новые snapshot/journal с `sync_all`, затем атомарно заменяет meta и только после этого удаляет старые файлы. `mark_draft_saved` пишет маркер `{sha256,fileId,size,mtimeMs}`, удаляет индекс/meta/файлы; при сбое каталог остаётся с маркером, а старт сверяет его с текущим файлом. Frontend (`src/features/session/draftJournal.ts`) сериализует begin/append/checkpoint/delete по документу, держит правки до ответа `draft_begin`, отправляет UTF-16 патчи (без разрыва суррогатных пар), делает checkpoint по простою 2 с, >500 патчей или >1 МиБ, перед сохранением и при закрытии вкладки/окна; при `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP` перечитывает поколение и делает новый checkpoint. При восстановлении неполного/обрезанного журнала следующий append заменяется checkpoint полного текста.

## 4. JSON: настройки, манифесты, превью

- `settings.json` — схема и дефолты в CONFIGURATION.md; валидация/миграции в `cat-core/settings`; при повреждении файл не перезаписывается (см. MODULES.md). Схема остаётся v1; в 0.9.0 добавлены аддитивные секции `toolViews`/`diff` и новые поля `terminal`/`git` (старые v1-файлы загружаются через `fill_v1_defaults` перед строгим `deny_unknown_fields`-разбором; запись включает все поля); 0.9.1 схему настроек и БД не меняет. В 0.10.0 в схему `settings.json` v1 аддитивно добавлена секция `markdown` (`MarkdownSettings`, `RawHtmlMode` `"escape"|"strip"`, `fill_v1_defaults`, строгий `deny_unknown_fields`); SQLite schema v2, таблицы и envelope не менялись. Исторические проверки 0.9.1 выполнены (2026-12-29): typecheck, `check:versions` 0.9.1, `check:bindings`, cargo metadata/fmt, `cargo test -p cat-core` 103/103 (214.80 с), `cargo check -p cat-desktop`, build, Vitest 32 файла/225 тестов passed (`App.test.tsx` 65/65 + остальные 31 файл 160/160, `--pool=threads`; одиночный `npm run test` с дефолтным worker pool не завершился); не выполнялись `cargo test --workspace`/`cat-desktop`, clippy, `tauri build`, ручной GUI/сетевой smoke. **Проверки 0.10.0 выполнены (2026-12-29):** typecheck/`check:versions` 0.10.0/`check:bindings`/cargo metadata/fmt/`cargo test -p cat-core --offline` 106/106 (137 с)/`cargo check -p cat-desktop --offline`/build — OK; Vitest — 37 файлов/257 тестов passed (`App.test.tsx` 68/68 + остальные 36 файлов 189/189; оговорка о временном сбое существующего environment-sensitive Rust-теста `process::tests::timeout_kills_the_whole_process_tree` в раннем полном прогоне — целевой перезапуск 1/1, повторный полный 106/106; одиночный `npm run test` с дефолтным worker pool не завершён standalone); не выполнялись `cargo test --workspace`/`cat-desktop`, clippy, `tauri build`, ручной GUI smoke (см. `TESTING.md`/`PROGRESS.md`).
- `manifest.json` backup и update manifest (Planned — Stage 12) версионируются (`schemaVersion`/`formatVersion`); неизвестная/более новая версия отклоняется с `*_SCHEMA_UNSUPPORTED`/`UPDATE_INVALID_RESPONSE`.
- Update manifest и backup не содержат пользовательских данных.

## 5. Восстановление окна

`ui_state.window_*` обновляется backend'ом по событиям окна с debounce ~500 мс (move/resize/maximize) и немедленно при закрытии. `x/y` и `width/height` хранятся в физических пикселях экрана (согласовано с Win32/Tauri monitor rect); `window_maximized` хранится отдельно, а `x/y/width/height` при этом сохраняют нормальные (неразвёрнутые) границы. При старте окно создаётся скрытым; размеры ограничиваются диапазоном 720–7680 × 480–4320, координаты вне ±1 000 000 сбрасываются; сохранённые координаты проверяются на видимое пересечение с доступными мониторами (минимум 64×32 px), иначе окно центрируется. Слишком большой размер обрезается по наибольшему доступному монитору с запасом под рамку/заголовок. После показа frontend получает настройки/сессию.
