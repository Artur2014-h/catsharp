# cat# — Ошибки, логи, диагностика

## 1. Единый формат

Все слои используют один тип `AppError` (`cat-core/error.rs`); Tauri-команды возвращают `Result<T, AppError>`; каналы передают `AppError` в полях ошибок; frontend нормализует любые исключения в тот же вид.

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
- Frontend: `errors.<CODE>` в `ru.ts` и `en.ts`; тип `Record<ErrorCode, {ru: string; en: string}>` заставляет компилятор проверять полноту. Неизвестный код (например, из несовместимой сборки) → `errors.UNKNOWN` + код.
- Ошибки не глотаются: `ErrorBoundary`, `window.onerror`, `unhandledrejection` → `log_frontend`; UI-операции показывают toast/диалог по коду.

## 2. Каталог кодов

Полный union находится в `cat-core/error.rs`; ниже — обязательный минимум v1. Тесты проверяют наличие каждого кода в RU/EN.

| Группа | `user` | `system` |
|---|---|---|
| Общие/IPC | `INVALID_ARGUMENT`, `NOT_FOUND`, `ACCESS_DENIED`, `EXTERNAL_URL_NOT_ALLOWED` | `INTERNAL`, `DIALOG_FAILED`, `OPEN_URL_FAILED` |
| Workspace/Files | `NO_WORKSPACE`, `PATH_OUTSIDE_SCOPE`, `INVALID_NAME`, `INVALID_PATH`, `ALREADY_EXISTS`, `IS_DIRECTORY`, `NOT_A_DIRECTORY`, `REPARSE_POINT_UNSUPPORTED`, `FILE_TOO_LARGE`, `BINARY_FILE`, `UNSUPPORTED_ENCODING`, `GRANT_NOT_FOUND`, `CROSS_VOLUME_UNSUPPORTED` | `FS_IO`, `GRANT_CONSUMED` (недопустимое повторное использование grant — трактуется как ошибка протокола), `TRASH_FAILED` |
| Documents | `DOCUMENT_NOT_FOUND`, `DOCUMENT_CHANGED_ON_DISK`, `DOCUMENT_LOCKED` | `DOCUMENT_IO`, `FILE_IDENTITY_CHANGED` |
| Session/Drafts/DB | `SESSION_INVALID`, `DRAFT_NOT_FOUND`, `DRAFT_GENERATION_STALE`, `DRAFT_SEQUENCE_GAP`, `DRAFT_CORRUPT` | `SESSION_IO`, `DRAFT_IO`, `DB_ERROR`, `DB_SCHEMA_UNSUPPORTED`, `DB_CORRUPT` |
| Settings/Backup | `SETTINGS_INVALID`, `SETTINGS_SCHEMA_UNSUPPORTED`, `BACKUP_INVALID`, `BACKUP_SCHEMA_UNSUPPORTED`, `RESTORE_PENDING` | `SETTINGS_IO`, `BACKUP_IO`, `RESTORE_IO` |
| Search | `SEARCH_INVALID_REGEX`, `SEARCH_NOT_FOUND` | `SEARCH_IO` |
| Git | `GIT_NOT_AVAILABLE`, `GIT_NOT_REPOSITORY`, `GIT_AUTH_REQUIRED`, `GIT_CONFLICT`, `GIT_NO_UPSTREAM`, `GIT_INVALID_PATH`, `GIT_INVALID_REF`, `GIT_TIMEOUT`, `GIT_CANCELLED` | `GIT_COMMAND_FAILED`, `GIT_IO` |
| Terminal | `TERMINAL_ALREADY_OPEN`, `TERMINAL_NOT_FOUND`, `INVALID_TERMINAL_SIZE`, `INVALID_WORKING_DIRECTORY` | `TERMINAL_SPAWN_FAILED`, `TERMINAL_IO` |
| Formatters/Process | `FORMATTER_NOT_FOUND`, `FORMATTER_FAILED`, `FORMATTER_TIMEOUT`, `FORMATTER_CANCELLED`, `FORMATTER_OUTPUT_TOO_LARGE`, `FORMATTER_OUTPUT_INVALID` | `PROCESS_SPAWN_FAILED`, `PROCESS_OUTPUT_LIMIT`, `PROCESS_TIMEOUT`, `PROCESS_CANCELLED` |
| Diff | `DIFF_BINARY_UNSUPPORTED`, `DIFF_TOO_LARGE`, `DIFF_SOURCE_NOT_FOUND` | — |
| Updates | — | `UPDATE_CHECK_FAILED`, `UPDATE_INVALID_RESPONSE` |

Примечания:

- `DOCUMENT_CHANGED_ON_DISK` → диалог «Файл изменён другим приложением»: «Перезаписать» (повторный save с `force=true`), «Перечитать» (перечитать файл, черновик удалить после подтверждения), «Отмена». Автоповторов нет.
- `DOCUMENT_LOCKED` → «Файл занят другим приложением»; пользователь повторяет сохранение вручную.
- `GIT_CONFLICT` → статус с conflicted-файлами; UI не выполняет merge/rollback.
- `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP` → frontend выполняет новый checkpoint и продолжает; пользователю показывается предупреждение о сбое журнала.
- `SETTINGS_SCHEMA_UNSUPPORTED`/`DB_SCHEMA_UNSUPPORTED` → данные не перезаписываются; приложение работает в ограниченном режиме или завершается с сообщением и путём к логу.
- **Stage 5:** `DRAFT_NOT_FOUND`/`DRAFT_CORRUPT`/`DRAFT_IO` показываются предупреждением через toast, не прерывая редактирование; `DRAFT_GENERATION_STALE`/`DRAFT_SEQUENCE_GAP` вызывают перечитывание поколения и новый checkpoint (без бесконечных автоповторов); `SESSION_INVALID`/`SESSION_IO`/`DB_*` — локализованные toast/предупреждение, технические детали только в лог. При повреждённом `settings.json` UI показывает модальный диалог с `settingsPath` и локализованным сообщением; future-schema блокирует запись.

## 3. Локализация

- Backend не формирует пользовательских строк; сообщения в лог — технический английский. Ошибки ОС/инструментов переводятся в коды с параметрами.
- Русский и английский шаблоны для каждого кода обязательны; падежи/числа — через простые функции `format.ts` (без внешнего i18n-фреймворка при необходимости).
- Системные диалоги выбора файлов/папок и окна Git Credential Manager используют язык ОС — зафиксированное исключение Q-40 (см. Q_COMPLIANCE.md).
- Технические подробности в пользовательский текст не подставляются; для system-ошибок показывается код и «Подробности в журнале».

## 4. Логирование

- `tracing` + файл `logs/cat.log` в app local data; **append**, без ротации, без настройки уровня (Q-32). Уровни: `info` — запуск/версия/открытие workspace/Git-операции/восстановление; `warn`; `error` — ошибки с source chain. Debug-сборка дополнительно пишет в stderr.
- Никогда не логируются: содержимое документов, черновики, ввод/вывод терминала, буферы, сообщения commit, содержимое settings сверх имён полей, credentials/URL с токенами. Для Git пишутся подкоманда, код возврата и редактированный stderr (без credentials; URL-параметры и userinfo маскируются).
- `log_frontend(entries)` принимает только уровень/сообщение/stack/код (лимит 64 КиБ на запрос, сообщения обрезаются); backend пишет их с префиксом `frontend`.
- `open_log_file()` открывает только известный путь `logs/cat.log` через Rust-API ОС; renderer путь не передаёт.
- Panic hook пишет panic в лог; без crash-report/отправки.

## 5. Диагностика (`run_diagnostics`)

Структурированный отчёт, только чтение, без отправки:

- версия cat# (semver), Tauri/WebView2, Windows build/arch;
- `settings.schemaVersion`, `PRAGMA user_version`, `integrity_check`, размер БД/WAL;
- пути app data/log и их доступность на запись;
- наличие и версии: `git.exe`, `powershell.exe`, `cmd.exe`, `rustfmt`, `black`, `prettier` (глобальный), `node.exe`; для formatters — совместимость флагов;
- состояние update-конфигурации (URL задан/нет), наличие `restore/pending.json`, неопознанных каталогов черновиков, размер `drafts/`;
- список последних ошибок не дублируется — ссылка на лог.

Отчёт показывается в модальном окне с кнопкой «Скопировать». Диагностического центра, истории, отправки и категорий нет.

## 6. Обновления

`check_update()`:

- `UPDATE_MANIFEST_URL` задан compile-time; пусто → `UpdateCheck::NotConfigured` (не ошибка).
- HTTPS-only, таймаут 10 с, ответ ≤ 64 КиБ, только ожидаемые поля; ошибки сети/TLS → `UPDATE_CHECK_FAILED` (не блокируют запуск); невалидный JSON/версия → `UPDATE_INVALID_RESPONSE`.
- Сравнение semver; если новее — `Available { version, downloadUrl, releaseNotesUrl?, sha256? }`. UI показывает версию, заметки (открываются браузером) и «Скачать» → `open_external_url(downloadUrl)` (только https).
- Никаких авто-загрузок, установки, rollback, каналов. Автопроверка — один раз после готовности UI (не на критическом пути) плюс пункт меню «Проверить обновления».

## 7. Запрещённые механизмы

Автоматические повторы операций, автоматический rollback пользовательских файлов/Git-операций, автоматическое восстановление БД из backup, crash-report, настраиваемая детализация логов и ротация не реализуются (Q-32/Q-38/Q-42). Атомарность отдельной записи и транзакции SQLite — не «rollback-инфраструктура», а базовое свойство корректной записи.
