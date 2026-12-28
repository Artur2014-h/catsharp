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
- **Фактически в Stage 1–7:** UI-операции показывают toast/модальное окно или inline-alert (панель терминала) по коду или локализованное предупреждение (включая модальное окно поиска по проекту); `ErrorBoundary`, `window.onerror`, `unhandledrejection` и `log_frontend` **не реализованы** и запланированы на Stage 12 вместе с логированием. Сообщения некоторых системных ошибок в i18n отсылают пользователя к журналу (`errors.detailsInLog`, `settings.error.logHint`), хотя файловый журнал появится только в Stage 12.

## 2. Каталог кодов

Текущий union `ErrorCode` находится в `crates/cat-core/src/error.rs` и содержит 58 кодов Stage 1–7 (сгенерирован в `src/bindings.ts`). Коды будущих подсистем ниже перечислены как **Planned** и в текущий enum ещё не входят; при реализации соответствующего этапа они добавляются в `ErrorCode` и оба каталога RU/EN.

### 2.1. Реализованные коды (Stage 1–7)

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

### 2.2. Планируемые коды (не входят в текущий `ErrorCode`)

| Группа | `user` | `system` | Этап |
|---|---|---|---|
| Общие/URL | `EXTERNAL_URL_NOT_ALLOWED` | `OPEN_URL_FAILED` | Stage 10/12 |
| Settings/Backup | `BACKUP_INVALID`, `BACKUP_SCHEMA_UNSUPPORTED`, `RESTORE_PENDING` | `BACKUP_IO`, `RESTORE_IO` | Stage 12 |
| Git | `GIT_NOT_AVAILABLE`, `GIT_NOT_REPOSITORY`, `GIT_AUTH_REQUIRED`, `GIT_CONFLICT`, `GIT_NO_UPSTREAM`, `GIT_INVALID_PATH`, `GIT_INVALID_REF`, `GIT_TIMEOUT`, `GIT_CANCELLED` | `GIT_COMMAND_FAILED`, `GIT_IO` | Stage 8–9 (Tool Views + Git + Diff) |
| Diff | `DIFF_BINARY_UNSUPPORTED`, `DIFF_TOO_LARGE`, `DIFF_SOURCE_NOT_FOUND` | — | Stage 8–9 (Tool Views + Git + Diff) |
| Updates | — | `UPDATE_CHECK_FAILED`, `UPDATE_INVALID_RESPONSE` | Stage 12 |

Примечания:

- `DOCUMENT_CHANGED_ON_DISK` → диалог «Файл изменён другим приложением»: «Перезаписать» (повторный save с `force=true`), «Перечитать» (перечитать файл, черновик удалить после подтверждения), «Отмена». Автоповторов нет.
- `DOCUMENT_LOCKED` → «Файл занят другим приложением»; пользователь повторяет сохранение вручную.
- `GIT_CONFLICT` (Planned — Stage 8–9 «Tool Views + Git + Diff») → статус с conflicted-файлами; UI не выполняет merge/rollback.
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

**В Stage 1–7 не реализовано:** в коде есть зависимость `tracing` и вызовы `tracing::warn/error`, но нет subscriber/файлового appender, файла `logs/cat.log`, команд `log_frontend`/`open_log_file`, panic hook и `ErrorBoundary`. Ниже — проектная спецификация Stage 12.

- `tracing` + файл `logs/cat.log` в app local data; **append**, без ротации, без настройки уровня (Q-32). Уровни: `info` — запуск/версия/открытие workspace/Git-операции/восстановление; `warn`; `error` — ошибки с source chain. Debug-сборка дополнительно пишет в stderr.
- Никогда не логируются: содержимое документов, черновики, ввод/вывод терминала, буферы, сообщения commit, содержимое settings сверх имён полей, credentials/URL с токенами. Для Git пишутся подкоманда, код возврата и редактированный stderr (без credentials; URL-параметры и userinfo маскируются).
- `log_frontend(entries)` (Planned — Stage 12) принимает только уровень/сообщение/stack/код (лимит 64 КиБ на запрос, сообщения обрезаются); backend пишет их с префиксом `frontend`.
- `open_log_file()` (Planned — Stage 12) открывает только известный путь `logs/cat.log` через Rust-API ОС; renderer путь не передаёт.
- Panic hook (Planned — Stage 12) пишет panic в лог; без crash-report/отправки.

## 5. Диагностика (`run_diagnostics`) — Planned — Stage 12

Команда `run_diagnostics` в Stage 1–7 отсутствует. Проектная спецификация:

Структурированный отчёт, только чтение, без отправки:

- версия cat# (semver), Tauri/WebView2, Windows build/arch;
- `settings.schemaVersion`, `PRAGMA user_version`, `integrity_check`, размер БД/WAL;
- пути app data/log и их доступность на запись;
- наличие и версии: `git.exe`, `powershell.exe`, `cmd.exe`, `rustfmt`, `black`, `prettier` (глобальный), `node.exe`; для formatters — совместимость флагов;
- состояние update-конфигурации (URL задан/нет), наличие `restore/pending.json`, неопознанных каталогов черновиков, размер `drafts/`;
- список последних ошибок не дублируется — ссылка на лог.

Отчёт показывается в модальном окне с кнопкой «Скопировать». Диагностического центра, истории, отправки и категорий нет.

## 6. Обновления (`check_update`) — Planned — Stage 12

В Stage 1–7 команды `check_update`/`open_external_url` и проверка обновлений в UI отсутствуют. Проектная спецификация:

- `UPDATE_MANIFEST_URL` задан compile-time; пусто → `UpdateCheck::NotConfigured` (не ошибка).
- HTTPS-only, таймаут 10 с, ответ ≤ 64 КиБ, только ожидаемые поля; ошибки сети/TLS → `UPDATE_CHECK_FAILED` (не блокируют запуск); невалидный JSON/версия → `UPDATE_INVALID_RESPONSE`.
- Сравнение semver; если новее — `Available { version, downloadUrl, releaseNotesUrl?, sha256? }`. UI показывает версию, заметки (открываются браузером) и «Скачать» → `open_external_url(downloadUrl)` (только https).
- Никаких авто-загрузок, установки, rollback, каналов. Автопроверка — один раз после готовности UI (не на критическом пути) плюс пункт меню «Проверить обновления».

## 7. Запрещённые механизмы

Автоматические повторы операций, автоматический rollback пользовательских файлов/Git-операций, автоматическое восстановление БД из backup, crash-report, настраиваемая детализация логов и ротация не реализуются (Q-32/Q-38/Q-42). Атомарность отдельной записи и транзакции SQLite — не «rollback-инфраструктура», а базовое свойство корректной записи.

## 8. Фактическое состояние Stage 1–7

- `AppError { code, kind, params }`, 58 кодов `ErrorCode` (включая `SEARCH_*` Stage 6 и `TERMINAL_*`/`INVALID_TERMINAL_SIZE`/`INVALID_WORKING_DIRECTORY` Stage 7), локализованные каталоги `enErrors`/`ruErrors` и маппинг в UI работают.
- Технические детали ошибок пишутся вызовами `tracing::*`, но файловый журнал/subscriber не настроены (Planned — Stage 12); `log_frontend`, `run_diagnostics`, `check_update` и `ErrorBoundary` отсутствуют.
- При ошибке открытия `app.db` `AppState::initialize` переходит на in-memory БД (см. `DATABASE.md` §2.2), а не завершает запуск с сообщением.
