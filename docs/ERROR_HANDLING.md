# cat# — Ошибки, логи, диагностика

## 1. Единый формат

Все слои используют один тип `AppError` (`crates/cat-core/src/error.rs`); Tauri-команды возвращают `Result<T, AppError>`; в потоковых контрактах Stage 6 (`SearchEvent::Error { error }`) и Stage 7 (`TerminalExit.error`) и будущих потоковых контрактах каналы передают `AppError` в полях ошибок; frontend нормализует любые исключения в тот же вид.

```ts
type AppError = {
  code: ErrorCode;                 // стабильный SCREAMING_SNAKE, union из Rust
  kind: "user" | "system";
  params: Record<string, string>;  // безопасные значения для шаблона локализации
};
```

- `user` — ожидаемые ситуации (конфликт, нет файла, неверный ввод, недоступный инструмент). Показывается конкретное локализованное сообщение.
- `system` — IO/БД/процессы/внутренние сбои. Показывается общий локализованный текст, код и предложение открыть журнал; технические подробности — только в логе.
- `params` не содержат содержимое документов/черновиков, ввод терминала, stderr целиком, токены. Допустимы имена, номера, размеры, отображаемые пути, названия инструментов. Renderer не показывает `params` без шаблона.
- В `AppError` **не** сериализуются `source`/stderr/`Backtrace`; они пишутся в лог при создании ошибки (с контекстом операции).
- Frontend: `errors.<CODE>` в `ru.ts` и `en.ts`; фактически используются два каталога `enErrors`/`ruErrors` типа `Record<ErrorCode, string>` (`src/i18n/en.ts:243`, `ru.ts:242`), что заставляет компилятор проверять полноту. Неизвестный код (например, из несовместимой сборки) → `errors.unknown` + код.
- **Фактически в Stage 1–9 (и 0.10.0):** UI-операции показывают toast/модальное окно или inline-alert (панель терминала, Tool Views Git/Diff, состояния/notice Markdown Preview и Outline) по коду или локализованное предупреждение (включая окно поиска по проекту — с Stage 8–9 это Tool View и модальная обёртка); Git-ошибки показываются в `GitTool` inline-alert (`role="alert"`), Diff-ошибки — в `DiffTool` (включая `DIFF_TOO_LARGE`/`DIFF_BINARY_UNSUPPORTED`/`DIFF_SOURCE_NOT_FOUND` и ошибки Git-источников); `ErrorBoundary`, `window.onerror`, `unhandledrejection` и `log_frontend` **не реализованы** и запланированы на Stage 12 вместе с логированием. Сообщения некоторых системных ошибок в i18n отсылают пользователя к журналу (`errors.detailsInLog`, `settings.error.logHint`), хотя файловый журнал появится только в Stage 12.

## 2. Каталог кодов

Текущий union `ErrorCode` находится в `crates/cat-core/src/error.rs` и содержит 72 кода Stage 1–10 (сгенерирован в `src/bindings.ts`): 58 кодов Stage 1–7 + 11 Git-кодов + 3 Diff-кода (Stage 8–9); Stage 10/0.10.0 новых кодов не добавлял (invalid внешний URL → `INVALID_ARGUMENT`, сбой открытия → `INTERNAL`). Коды будущих подсистем ниже перечислены как **Planned** и в текущий enum ещё не входят; при реализации соответствующего этапа они добавляются в `ErrorCode` и оба каталога RU/EN.

### 2.1. Реализованные коды (Stage 1–10; 0.10.0 новых кодов не добавлял)

| Группа | `user` | `system` |
|---|---|---|
| Общие/IPC | `INVALID_ARGUMENT`, `NOT_FOUND`, `ACCESS_DENIED`, `NO_WORKSPACE`, `DIALOG_FAILED` | `INTERNAL` |
| Workspace/Files | `PATH_OUTSIDE_SCOPE`, `INVALID_NAME`, `INVALID_PATH`, `ALREADY_EXISTS`, `IS_DIRECTORY`, `NOT_A_DIRECTORY`, `REPARSE_POINT_UNSUPPORTED`, `FILE_TOO_LARGE`, `BINARY_FILE`, `UNSUPPORTED_ENCODING`, `GRANT_NOT_FOUND`, `CROSS_VOLUME_UNSUPPORTED` | `FS_IO`, `GRANT_CONSUMED` (недопустимое повторное использование grant), `TRASH_FAILED`, `FILE_IDENTITY_CHANGED`, `DOCUMENT_IO` |
| Documents | `DOCUMENT_NOT_FOUND`, `DOCUMENT_CHANGED_ON_DISK`, `DOCUMENT_LOCKED` | — (коды `DOCUMENT_IO`/`FILE_IDENTITY_CHANGED` учтены выше) |
| Session/Drafts/DB | `SESSION_INVALID`, `DRAFT_NOT_FOUND`, `DRAFT_GENERATION_STALE`, `DRAFT_SEQUENCE_GAP`, `DRAFT_CORRUPT` | `SESSION_IO`, `DRAFT_IO`, `DB_ERROR`, `DB_SCHEMA_UNSUPPORTED`, `DB_CORRUPT` |
| Settings | `SETTINGS_INVALID`, `SETTINGS_SCHEMA_UNSUPPORTED` | `SETTINGS_IO` |
| Search (Stage 6) | `SEARCH_INVALID_REGEX`, `SEARCH_NOT_FOUND` | `SEARCH_IO` |
| Terminal (Stage 7) | `TERMINAL_ALREADY_OPEN`, `TERMINAL_NOT_FOUND`, `INVALID_TERMINAL_SIZE`, `INVALID_WORKING_DIRECTORY` | `TERMINAL_SPAWN_FAILED`, `TERMINAL_IO` |
| Formatters/Process | `FORMATTER_NOT_FOUND`, `FORMATTER_FAILED`, `FORMATTER_TIMEOUT`, `FORMATTER_CANCELLED`, `FORMATTER_OUTPUT_TOO_LARGE`, `FORMATTER_OUTPUT_INVALID` | `PROCESS_SPAWN_FAILED`, `PROCESS_OUTPUT_LIMIT`, `PROCESS_TIMEOUT`, `PROCESS_CANCELLED` |
| Git (Stage 8–9) | `GIT_NOT_AVAILABLE`, `GIT_NOT_REPOSITORY`, `GIT_AUTH_REQUIRED`, `GIT_CONFLICT`, `GIT_NO_UPSTREAM`, `GIT_INVALID_PATH`, `GIT_INVALID_REF`, `GIT_TIMEOUT`, `GIT_CANCELLED` | `GIT_COMMAND_FAILED`, `GIT_IO` |
| Diff (Stage 8–9) | `DIFF_BINARY_UNSUPPORTED`, `DIFF_TOO_LARGE`, `DIFF_SOURCE_NOT_FOUND` | — |

### 2.2. Планируемые коды (не входят в текущий `ErrorCode`)

| Группа | `user` | `system` | Этап |
|---|---|---|---|
| Общие/URL | `EXTERNAL_URL_NOT_ALLOWED` (не введён; в 0.10.0 невалидный URL → `INVALID_ARGUMENT`) | `OPEN_URL_FAILED` (не введён; в 0.10.0 сбой открытия → `INTERNAL`) | Stage 10/12 (плановые коды не добавлены; Stage 10 использует существующие коды) |
| Settings/Backup | `BACKUP_INVALID`, `BACKUP_SCHEMA_UNSUPPORTED`, `RESTORE_PENDING` | `BACKUP_IO`, `RESTORE_IO` | Stage 12 |
| Updates | — | `UPDATE_CHECK_FAILED`, `UPDATE_INVALID_RESPONSE` | Stage 12 |

Примечания:

- `DOCUMENT_CHANGED_ON_DISK` → диалог «Файл изменён другим приложением»: «Перезаписать» (повторный save с `force=true`), «Перечитать» (перечитать файл, черновик удалить после подтверждения), «Отмена». Автоповторов нет.
- `DOCUMENT_LOCKED` → «Файл занят другим приложением»; пользователь повторяет сохранение вручную.
- `GIT_CONFLICT` (реализовано в Stage 8–9) → возвращается для конфликтов merge/pull, при попытке commit/discard с conflicted-файлами, при switch/delete текущей/занятой ветки и при checkout с незакоммиченными изменениями; `GitTool` после ошибки обновляет статус, показывает conflicted-файлы в группе «Conflicts» и inline-alert; UI не выполняет merge/rollback/resolution, merge-инструменты исключены (Q-24).
- **Stage 8–9 (реализовано):** `GIT_NOT_AVAILABLE` (нет `git.exe`/неверный `git.executablePath`), `GIT_NOT_REPOSITORY`, `GIT_AUTH_REQUIRED` (классификация stderr по auth-паттернам без передачи credentials), `GIT_NO_UPSTREAM` (push/pull без upstream-ветки и классификация stderr), `GIT_TIMEOUT`/`GIT_CANCELLED` (локальные команды 30 с, сетевые 180 с, отмена через `git_cancel`), `GIT_INVALID_PATH` (валидация repo-relative путей), `GIT_INVALID_REF` (хэши/ветки/`check-ref-format`), `GIT_COMMAND_FAILED`/`GIT_IO` (system, без сырого stderr в пользовательском тексте). Diff: `DIFF_BINARY_UNSUPPORTED` (NUL/не-UTF-8/binary blob), `DIFF_TOO_LARGE` (>32 МиБ на сторону или >50 000 строк результата), `DIFF_SOURCE_NOT_FOUND` (нет документа/источника/обе стороны Git diff пусты); при стороне >2 МиБ frontend показывает предупреждение с подтверждением до вычисления. Повторов (retry) автоматически нет; пользователь может нажать «Повторить»/«Обновить» вручную.
- `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP` → frontend выполняет новый checkpoint и продолжает; пользователю показывается предупреждение о сбое журнала (реализовано в Stage 5).
- `SETTINGS_SCHEMA_UNSUPPORTED`/`DB_SCHEMA_UNSUPPORTED` → файлы не перезаписываются. Фактическое поведение при ошибке `Database::open` (включая future schema) описано в `DATABASE.md` §2.2: `AppState::initialize` переходит на in-memory БД и открывает UI; локализованное сообщение и файловый журнал — Planned — Stage 12.
- **Stage 5 (реализовано):** `DRAFT_NOT_FOUND`/`DRAFT_CORRUPT`/`DRAFT_IO` показываются предупреждением через toast, не прерывая редактирование; `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP` вызывают перечитывание поколения и новый checkpoint (без бесконечных автоповторов); `SESSION_INVALID`/`SESSION_IO`/`DB_*` — локализованные toast/предупреждение. При повреждённом `settings.json` UI показывает модальный диалог с `settingsPath` и локализованным сообщением; future-schema блокирует запись. Файловый журнал, на который ссылаются некоторые строки UI, появится в Stage 12.
- **Stage 7 (реализовано):** ошибки запуска/ввода/остановки терминала показываются локализованным inline-alert внутри панели терминала (`formatError`: `TERMINAL_SPAWN_FAILED`, `INVALID_WORKING_DIRECTORY`, `TERMINAL_IO`, `TERMINAL_ALREADY_OPEN` и др.); ошибка ожидания процесса приходит в `TerminalExit.error` и также отображается в панели. `TERMINAL_NOT_FOUND` при гонке остановки/выхода обрабатывается как завершённая сессия; автоматических повторов нет.

## 3. Локализация

- Backend не формирует пользовательских строк; сообщения в лог — технический английский. Ошибки ОС/инструментов переводятся в коды с параметрами.
- Русский и английский шаблоны для каждого кода обязательны; падежи/числа — через простые функции `format.ts` (без внешнего i18n-фреймворка при необходимости).
- Системные диалоги выбора файлов/папок и окна Git Credential Manager используют язык ОС — зафиксированное исключение Q-40 (см. Q_COMPLIANCE.md).
- Технические подробности в пользовательский текст не подставляются; для system-ошибок показывается код и «Подробности в журнале».

## 4. Логирование (Planned — Stage 12)

**В Stage 1–10 (включая 0.10.0) не реализовано:** в коде есть зависимость `tracing` и вызовы `tracing::warn/error`, но нет subscriber/файлового appender, файла `logs/cat.log`, команд `log_frontend`/`open_log_file`, panic hook и `ErrorBoundary`. Ниже — проектная спецификация Stage 12.

- `tracing` + файл `logs/cat.log` в app local data; **append**, без ротации, без настройки уровня (Q-32). Уровни: `info` — запуск/версия/открытие workspace/Git-операции/восстановление; `warn`; `error` — ошибки с source chain. Debug-сборка дополнительно пишет в stderr.
- Никогда не логируются: содержимое документов, черновики, ввод/вывод терминала, буферы, сообщения commit, содержимое settings сверх имён полей, credentials/URL с токенами. В фактической реализации Git (Stage 8–9) stderr и аргументы команд не логируются и не возвращаются в `AppError`: фиксируются только факт ошибки/неуспешного завершения и код ошибки; URL удалённых репозиториев маскируются (`userinfo` → `***@`) до возврата в UI, а `GIT_TERMINAL_PROMPT=0` запрещает терминальный ввод пароля.
- `log_frontend(entries)` (Planned — Stage 12) принимает только уровень/сообщение/stack/код (лимит 64 КиБ на запрос, сообщения обрезаются); backend пишет их с префиксом `frontend`.
- `open_log_file()` (Planned — Stage 12) открывает только известный путь `logs/cat.log` через Rust-API ОС; renderer путь не передаёт.
- Panic hook (Planned — Stage 12) пишет panic в лог; без crash-report/отправки.

## 5. Диагностика (`run_diagnostics`) — Planned — Stage 12

Команда `run_diagnostics` в Stage 1–10 (включая 0.10.0) отсутствует. Проектная спецификация:

Структурированный отчёт, только чтение, без отправки:

- версия cat# (semver), Tauri/WebView2, Windows build/arch;
- `settings.schemaVersion`, `PRAGMA user_version`, `integrity_check`, размер БД/WAL;
- пути app data/log и их доступность на запись;
- наличие и версии: `git.exe`, `powershell.exe`, `cmd.exe`, `rustfmt`, `black`, `prettier` (глобальный), `node.exe`; для formatters — совместимость флагов;
- состояние update-конфигурации (URL задан/нет), наличие `restore/pending.json`, неопознанных каталогов черновиков, размер `drafts/`;
- список последних ошибок не дублируется — ссылка на лог.

Отчёт показывается в модальном окне с кнопкой «Скопировать». Диагностического центра, истории, отправки и категорий нет.

## 6. Обновления (`check_update`) — Planned — Stage 12

В Stage 1–9 команды `check_update` и проверка обновлений в UI отсутствуют; в 0.10.0 (Stage 10) реализована только команда `open_external_link(url)` для явно кликнутых внешних ссылок Markdown (строгая проверка http/https/mailto; невалидный URL → `INVALID_ARGUMENT`, сбой `ShellExecuteW` → `INTERNAL` (system), без новых кодов). Плановое имя `open_external_url` не используется. Проектная спецификация обновлений:

- `UPDATE_MANIFEST_URL` задан compile-time; пусто → `UpdateCheck::NotConfigured` (не ошибка).
- HTTPS-only, таймаут 10 с, ответ ≤ 64 КиБ, только ожидаемые поля; ошибки сети/TLS → `UPDATE_CHECK_FAILED` (не блокируют запуск); невалидный JSON/версия → `UPDATE_INVALID_RESPONSE`.
- Сравнение semver; если новее — `Available { version, downloadUrl, releaseNotesUrl?, sha256? }`. UI показывает версию, заметки (открываются браузером) и «Скачать» → `open_external_url(downloadUrl)` (только https).
- Никаких авто-загрузок, установки, rollback, каналов. Автопроверка — один раз после готовности UI (не на критическом пути) плюс пункт меню «Проверить обновления».

## 7. Запрещённые механизмы

Автоматические повторы операций, автоматический rollback пользовательских файлов/Git-операций, автоматическое восстановление БД из backup, crash-report, настраиваемая детализация логов и ротация не реализуются (Q-32/Q-38/Q-42). Атомарность отдельной записи и транзакции SQLite — не «rollback-инфраструктура», а базовое свойство корректной записи.

## 8. Фактическое состояние Stage 1–10 (0.10.0)

- `AppError { code, kind, params }`, 72 кода `ErrorCode` (включая `SEARCH_*` Stage 6, `TERMINAL_*`/`INVALID_TERMINAL_SIZE`/`INVALID_WORKING_DIRECTORY` Stage 7, 11 `GIT_*` и 3 `DIFF_*` Stage 8–9), локализованные каталоги `enErrors`/`ruErrors` (полнота проверяется типами) и маппинг в UI (включая inline-alert Git/Diff) работают.
- Технические детали ошибок пишутся вызовами `tracing::*`, но файловый журнал/subscriber не настроены (Planned — Stage 12); `log_frontend`, `run_diagnostics`, `check_update` и `ErrorBoundary` отсутствуют.
- При ошибке открытия `app.db` `AppState::initialize` переходит на in-memory БД (см. `DATABASE.md` §2.2), а не завершает запуск с сообщением.
- **0.9.0:** новых кодов ошибок не добавлено (`ErrorCode` остаётся 72 кода). Команда `documents_pick_single_file` использует существующие ошибки picker/grant-потока (`DIALOG_FAILED`, `FS_IO`, `GRANT_*` и др.); предупреждение Diff о совпадении одного и того же файла и состояние загрузки — локализованные UI-сообщения, не `AppError`.
- **0.9.1:** новых кодов ошибок не добавлено (`ErrorCode` остаётся 72 кода). Блокировки Split View (`splitBlockReason`: `needsTabs`/`alreadySplit`) — UI-состояние раскладки и локализованные подсказки (`menu.view.splitNeedsTabs`, новый `menu.view.splitAlreadySplit` в RU/EN), не `AppError`. Проверки 0.9.1 выполнены (2026-12-29): typecheck, `check:versions` 0.9.1, `check:bindings`, cargo metadata/fmt, `cargo test -p cat-core` 103/103 (214.80 с), `cargo check -p cat-desktop`, build, Vitest 32 файла/225 тестов passed (`App.test.tsx` 65/65 + остальные 31 файл 160/160, `--pool=threads`; одиночный `npm run test` с дефолтным worker pool не завершился); не выполнялись `cargo test --workspace`/`cat-desktop`, clippy, `tauri build`, ручной GUI/сетевой smoke.
- **0.10.0 (Stage 10 — Markdown Preview):** новых кодов ошибок не добавлено (`ErrorCode` остаётся 72 кода). Команда `open_external_link(url)` возвращает `INVALID_ARGUMENT` (`params.field="url"`) для невалидного/запрещённого URL (не http/https/mailto, пустой/длиннее 2048, пробелы/control, пустой host/mailbox и т.п.) и `INTERNAL` (system, с техническим сообщением только в лог) при сбое `ShellExecuteW`. Ошибки `cat-asset` (`/workspace/` и нормализованный `/doc/`) используют существующие HTTP-статусы 403/404/413/500 и `PATH_OUTSIDE_SCOPE`/валидацию путей. UI Markdown Preview/Outline использует локализованные строки состояний и блокировок (`markdownPreview.*`, `markdownOutline.*`, включая причины блокировки ссылок/изображений, `paused`, `headingNotFound`, `taskDone`/`taskTodo`), а не `AppError`: пустой документ/нет документа/неподдерживаемый файл, заблокированные ссылки/изображения, stale-статус, отсутствующее изображение, notice при отключённых локальных ссылках; ошибки открытия внешней ссылки показываются локализованным notice через `formatError`/i18n. Проверки 0.10.0 выполнены (2026-12-29): typecheck — OK; `check:versions` — `versions match: 0.10.0`; `check:bindings` — bindings are up to date (`openExternalLink`, `MarkdownSettings`, `RawHtmlMode`, `Settings.markdown`); cargo metadata — OK (`cat-core`/`cat-desktop` 0.10.0); fmt — OK; `cargo test -p cat-core --offline` — **106/106** (137 с; оговорка: ранний полный прогон дал 105/106 из-за временного сбоя существующего environment-sensitive `process::tests::timeout_kills_the_whole_process_tree`, целевой перезапуск 1/1, повторный полный 106/106); `cargo check -p cat-desktop --offline` — OK; build — OK (только существующие предупреждения); Vitest — **37 файлов/257 тестов passed** (`App.test.tsx` 68/68 + остальные 36 файлов 189/189; `i18n.test.ts` 6/6; оговорка: одиночный `npm run test` с дефолтным worker pool не завершён standalone, все файлы покрыты группами `--pool=threads`); не выполнялись `cargo test --workspace`/`cat-desktop`, clippy, `tauri build`, ручной GUI smoke (см. `TESTING.md`/`PROGRESS.md`).
