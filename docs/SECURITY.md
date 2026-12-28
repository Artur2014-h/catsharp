# cat# — Безопасность (Windows)

## 1. Модель угроз и границы доверия

- **Доверяем:** код приложения (Rust, frontend bundle), Windows, установленные пользователем Git/formatters, файлы в workspace.
- **Не доверяем:** содержимое открытых файлов/проектов, пути и аргументы, приходящие из renderer, ответы сети (update manifest), содержимое Markdown.
- **Renderer считается доверенным, но не всесильным:** CSP исключает загрузку remote-кода и XSS; при этом renderer по определению может вызывать разрешённые команды, включая терминал (запуск shell; реализовано в Stage 7) и настройку Git executable (Planned — Stage 8–9 «Tool Views + Git + Diff»). Поэтому компрометация renderer = выполнение кода с правами пользователя; основная защита — отсутствие remote-контента, строгий CSP, allowlist команд и валидация входов. Это документированный предел, а не песочница.
- Без отдельной тяжёлой песочницы, антивирусной инфраструктуры, сетевого контроля и шифрования данных приложения.

## 2. Файловая система: PathPolicy и WinFs

### 2.1 Что принимает renderer

- Только `relPath` (workspace-relative), `LeafName` (новое имя), непрозрачные `docId`/`grantId`/`draftId`. Абсолютные пути, UNC, `\\?\`, device paths, drive-relative (`C:foo`) от renderer **не принимаются**.
- Корни (workspace, выбранный файл) выдаются только нативными диалогами из Rust. Список разрешённых путей — не строки, а capability-объекты: handle корневого/родительского каталога + имя листа.

### 2.2 Лексическая валидация имён (`RelPath`, `LeafName`)

- Отклоняются: пустые компоненты, `.`/`..`, абсолютные/rooted/prefix-компоненты, NUL, управляющие символы, `:` (ADS и streams), `"`, `<`, `>`, `|`, `?`, `*`, завершающие точку/пробел, зарезервированные имена DOS (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`, включая варианты с расширением и superscript-цифрами) в любом регистре.
- Имя проверяется как один компонент; `RelPath` собирается из проверенных компонентов. Длина не ограничивается `MAX_PATH`: Win32-вызовы получают handle/NT-пути, поддерживающие длинные имена; ограничения файловой системы возвращаются как `INVALID_NAME`/`FS_IO`.
- `workspace_root` нормализуется через handle (`GetFinalPathNameByHandleW`), показывается пользователю в удобном виде; UNC-корень, выбранный пользователем, и длинные пути поддерживаются. Device-пути и тома без файловой системы отклоняются при открытии корня.

### 2.3 TOCTOU и reparse points

**Запрещён паттерн** «canonicalize/строковый prefix-check, затем `std::fs::*` по строке». Все операции в workspace идут через `WinFs`:

1. Корневой каталог открывается при выборе workspace и удерживается как handle (`FILE_FLAG_BACKUP_SEMANTICS`).
2. `RelPath` обходится **покомпонентно относительно handle**: для каждого промежуточного каталога открывается handle с `FILE_FLAG_OPEN_REPARSE_POINT` / проверкой `FILE_ATTRIBUTE_REPARSE_POINT`; reparse point (symlink, junction, mount point, app-exec link) → `REPARSE_POINT_UNSUPPORTED`, обход не выполняется.
3. Создание/чтение/запись/rename/delete/copy/move выполняются относительно handle родительского каталога с проверенным leaf-именем (NT relative операции / `SetFileInformationByHandle`), поэтому подмена промежуточного каталога на junction после проверки невозможна: проверка и операция относятся к одному handle.
4. Права не определяются сравнением строк: принадлежность гарантируется самим способом открытия (relative to root handle). Для диагностики/отображения `GetFinalPathNameByHandleW` может возвращать итоговый путь, но он не используется для авторизации.
5. Для файлов вне workspace: Rust-диалог даёт путь; backend открывает **родительский каталог** и запоминает handle + leaf. Документ/операция работают относительно этого handle; подмена пути в файловой системе после выбора не даёт доступа к другому файлу. При сессионном восстановлении handle открывается заново из доверенного пути в БД, reparse-компоненты не допускаются; при расхождении file identity документ помечается missing/changed, а не открывается вслепую.

**Уточнения реализации Stage 3.** Корень workspace и родительский каталог выбранного файла открываются `CreateFileW` с `FILE_FLAG_OPEN_REPARSE_POINT`: выбор junction/symlink в качестве корня или родителя отклоняется (`REPARSE_POINT_UNSUPPORTED`). Каталоги открываются с доступом `DIR_ACCESS` (list/add file/add subdir/traverse/read attributes/synchronize), без `DELETE`/`WRITE_DAC`/`READ_CONTROL`/`FILE_DELETE_CHILD`: ядро при rename относительно `RootDirectory` открывает целевой каталог с ограниченным share mode, и «удаляющие» биты на уже открытом handle давали бы sharing violation. Все промежуточные компоненты `RelPath` по-прежнему проверяются на reparse при обходе; rename/создание/удаление используют только handle родителя и проверенный leaf. `FILE_OPEN_REPARSE_POINT` также запрещает следование reparse при rename источника/цели.

### 2.4 Идентичность и штамп файла

`FileStamp = { fileId (volume serial + file index), size, mtimeMs, sha256 }`. `fileId` читается из handle; хэш — из прочитанного содержимого. Штамп хранится в реестре документов backend, не принимается от renderer.

## 3. Чтение и атомарное сохранение

- **Открытие:** handle открывается без follow reparse, проверяются тип (обычный файл, не каталог/устройство), размер до чтения (≤ 32 МиБ; > 4 МиБ — подтверждение пользователя), содержимое читается из того же handle; бинарные (NUL) и неподдерживаемые кодировки отклоняются.
- **Сохранение существующего файла:**
  1. Цель открывается относительно handle родителя с разделяемым доступом `FILE_SHARE_READ | FILE_SHARE_DELETE` (без `FILE_SHARE_WRITE`): другие писатели не могут открыть файл, пока идёт проверка/запись; если писатель уже открыт — `DOCUMENT_LOCKED`.
  2. Проверяются `fileId` и SHA-256 текущего содержимого против `baseStamp`; несовпадение → `DOCUMENT_CHANGED_ON_DISK` (без записи). `force=true` — только после явного выбора; при этом всё равно проверяется, что цель — обычный файл (не reparse).
  3. В том же родительском каталоге через handle создаётся временный файл с случайным именем; на него копируется security descriptor исходного файла (DACL), пишется содержимое, `FlushFileBuffers`.
  4. Временный файл атомарно переименовывается поверх цели relative-операцией с replace (`FileRenameInformationEx` с `FILE_RENAME_REPLACE_IF_EXISTS | FILE_RENAME_POSIX_SEMANTICS`, что позволяет заменить цель, пока удерживается проверяющий handle); исходный handle ещё удерживается. При ошибке цель не изменяется, временный файл удаляется.
  5. После успеха backend переоткрывает цель, проверяет/вычисляет новый `FileStamp`, закрывает старые handle, обновляет реестр и черновик.
- **Новый файл/Save As:** save-диалог Rust подтверждает overwrite; создание идёт без replace (`FILE_CREATE`) либо, после подтверждения, тем же алгоритмом замены для существующей цели (без base-штампа, но с проверкой, что цель не reparse).
- **Гарантии и пределы:** при ошибке ввода-вывода/замены оригинальный файл сохраняется; частично записанный файл не становится целевым. Это не абсолютная защита от отключения питания: без `fsync` каталога/ФС возможна потеря последнего rename или содержимого; `FlushFileBuffers` вызывается, но поведение определяется ФС/диском. Не-кооперирующиеся процессы и сетевые ФС могут обходить share-режимы; финальная замена — атомарна в пределах ФС, но не является транзакцией с внешними читателями.
- **Удаление:** реализовано через Shell/Recycle Bin — `SHFileOperationW(FOF_ALLOWUNDO)` (`crates/cat-core/src/winfs.rs:1013-1022`). Recycle API принимает путь, поэтому перед вызовом цель проверяется handle-относительно (не reparse, идентичность), а сразу после — передаётся уникальный путь; остаётся небольшое TOCTOU-окно между проверкой и shell-вызовом. Это принятый остаточный риск (уровень Low/Medium, см. RISK_REGISTER). Для операций, где корзина недоступна, приложение не удаляет файл безвозвратно автоматически.
- **Copy/move:** источники и цели открываются handle-относительно; reparse не допускаются; существующая цель → `ALREADY_EXISTS`; move в пределах тома — атомарный rename relative-handle; на разных томах (если разрешить) — копирование в temp + rename + удаление источника; в v1 copy/move ограничены workspace/одним томом, ошибка `CROSS_VOLUME_UNSUPPORTED`.

## 4. Grants, документы и custom protocol

- `grantId` — одноразовый/краткоживущий идентификатор, выдаваемый `documents_pick_files`/`documents_pick_for_compare`; `document_open_grant`/`grant_read_text` потребляют его (повторно не используется). `docId` живёт, пока документ в реестре/сессии.
- `cat-asset` handler: URL `http://cat-asset.localhost/doc/<docId>/<percent-encoded relative path>`. Только GET. Backend: docId должен быть в реестре (не закрыт); базовый каталог — родительский каталог документа (external) или корень workspace + каталог документа (workspace); для untitled без workspace — 404. Относительный путь декодируется один раз, проверяется как `RelPath` (без `..`/ADS/префиксов), обходится handle-относительно с запретом reparse; MIME определяется по расширению из whitelist растровых изображений (`png`, `jpg/jpeg`, `gif`, `webp`, `bmp`); SVG не отдаётся. Ответ: `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Content-Security-Policy: default-src 'none'`. Никаких листингов, произвольных расширений, HTML/JS.
- `assetProtocol` Tauri отключён; frontend не получает файловых путей для самостоятельной загрузки.
- **Реализация Stage 3:** `grantId` живёт 15 минут (TTL) и потребляется при `document_open_grant`/`grant_read_text` (повторное использование → `GRANT_CONSUMED`, неизвестный id → `GRANT_NOT_FOUND`); `grant_stat` не потребляет grant. `document_save` сверяет штамп из реестра backend, а `expectedStamp` из запроса не является доверенным. `cat-asset` обслуживает только GET `/doc/<docId>/<encoded path>`: путь декодируется ровно один раз, валидируется как `RelPath`, проверяется расширение из whitelist (`png/jpg/jpeg/gif/webp/bmp`); закрытый/неизвестный `docId`, untitled без workspace, SVG и reparse → 404; ответы всегда содержат `nosniff`, `no-store`, `Content-Security-Policy: default-src 'none'`. Статический `/stage1/pixel.png` сохранён только для dev-зонда `?stage1Probe=1` и не читает ФС.
- **Реализация Stage 5 (сессия/черновики):** `session_save` не принимает пути/контент — backend берёт метаданные документов из `FileService::persistence_record`; `draftId` проверяется на UUID-формат и принадлежность документу; pane/tab/doc ID валидируются по длине/контрольным символам, дерево ограничено 64 панелями/глубиной 32 (защита от повреждённых данных, не продуктовый лимит). Каталоги черновиков адресуются только UUID, созданным backend; `meta.json`/`snapshot`/`journal` содержимое не попадает в SQLite/логи/бэкап; CRC32C/seq/generation проверяются при чтении. При старте workspace/external пути читаются только из доверенной SQLite (`workspace_state.root_path`, `documents.file_path`), внешний родитель переоткрывается `winfs::open_external_parent` (reparse запрещён); при подмене fileId/отсутствии файл помечается `missing`, dirty-документ не открывается вслепую и сохраняет базовый штамп для конфликта. Renderer не может вызвать удаление чужого/неиндексированного черновика (`DRAFT_NOT_FOUND`).
- **Реализация Stage 6 (поиск по проекту):** `search_project` принимает только `query`/`regex`/`caseSensitive`/`extensions` (без путей); валидация и компиляция regex выполняются до spawn (`SEARCH_INVALID_REGEX`/`INVALID_ARGUMENT`), пустой workspace → `NO_WORKSPACE`. Обход идёт от снимка корня workspace (`SearchWorkspaceSnapshot` с дублированным root-handle), а не от путей frontend; `ignore::WalkBuilder::build_parallel` исключает `.git` и reparse points, `follow_links(false)`, без выхода за workspace; каждый файл читается handle-относительно через `winfs::read_text_limited` со строгим лимитом 4 МиБ (файлы больше лимита не читаются), проверкой reparse/типа/кодировки и без вычисления SHA; симлинки/бинарные/нечитаемые файлы учитываются в `skippedFiles`. `search_cancel` отменяет только конкретный активный `SearchId` (`SEARCH_NOT_FOUND` для неизвестного/завершённого); после отмены не отправляется успешный `Done`; закрытый канал останавливает worker. Строки/совпадения не логируются; capability разрешает только `search_project`/`search_cancel`, `Channel<SearchEvent>` не содержит путей вне workspace.

## 5. Tauri: capabilities, CSP, custom protocol

- **Capabilities:** только окно `main`; разрешения только на `core:event:allow-listen`, `core:event:allow-unlisten` и `allow-<command>` для каждой app-команды, зарегистрированной через `AppManifest::commands` (не «все app-команды по умолчанию»). Нет `core:default`, `fs`, `shell`, `http`, `dialog`, `opener`, `process`. Нативные диалоги и открытие URL — только Rust API.
- **CSP (production):**
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http://cat-asset.localhost; font-src 'self'; connect-src ipc: http://ipc.localhost; object-src 'none'; frame-src 'none'; media-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
  `dangerousDisableAssetCspModification: ["style-src"]` — необходимо, чтобы Tauri не добавлял nonce/hash к `style-src` (иначе `'unsafe-inline'` игнорируется и runtime-стили CodeMirror/xterm блокируются). `script-src` не содержит `'unsafe-inline'`/`'unsafe-eval'`, nonce/hash Tauri добавляет автоматически. Remote-скрипты, iframe, формы, workers запрещены.
- **Custom protocol:** регистрируется `register_uri_scheme_protocol`; на Windows URL — `http://cat-asset.localhost`, а не `cat-asset://`. CSP `img-src` включает именно этот origin. `useHttpsScheme` остаётся `false`.
- **Окно:** одно; навигация по ссылкам внутри webview запрещена (все внешние ссылки — через команду с whitelist схем), новые окна запрещены. Devtools только в debug; в release отключены.
- **Проверка:** CSP и capabilities должны проверяться на release-сборке (Planned — Stage 15; dev-режим Vite имеет отличия). В Stage 1–3 проверялись на debug-сборке с production CSP; тест этапа 1 проверяет, что все bindings-команды разрешены, а незарегистрированные отклонены.

## 6. Внешние процессы

`ProcessRunner` — единственная точка запуска разовых внешних процессов (интерактивный терминал Stage 7 запускает PTY через `portable-pty`/ConPTY, но использует тот же `JobHandle` и те же правила изоляции):

- Аргументы — только `Vec<OsString>`, без shell-строк; `CREATE_NO_WINDOW`; окружение наследуется с точечными добавлениями (`GIT_TERMINAL_PROMPT=0` и др.); cwd фиксирован.
- stdout/stderr читаются одновременно (исключение deadlock), с раздельными лимитами; превышение → процесс завершается, ошибка `PROCESS_OUTPUT_LIMIT`.
- Таймаут/отмена: пользовательская отмена или истёкший срок (для formatters — 15 с в `formatters.rs`; для будущего network Git — минуты, Planned — Stage 8–9) убивает всё дерево процессов через Windows Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), не только прямой процесс.
- Коды возврата и stderr преобразуются в `AppError`; stderr не показывается пользователю сырым.

### 6.1 Git (Planned — Stage 8–9 «Tool Views + Git + Diff»)

> В Stage 1–7 Git-подсистема, `git_*` команды и проверка `git.executablePath` не реализованы; в `settings.json` хранится только поле настройки.

- Используется системный `git.exe` (PATH или `git.executablePath` из настроек, должен быть существующим `.exe`; пользователь осознанно выбирает инструмент). Версия проверяется `--version`; отсутствие → `GIT_NOT_AVAILABLE`.
- Только фиксированные подкоманды: `rev-parse`, `status --porcelain=v2 --branch -z`, `branch`, `add --`, `restore --staged --`/`reset`, `commit -m`, `push`, `pull`, `log`, `show`, `check-ref-format`, `switch`/`checkout`. `--no-pager`, `--no-ext-diff`, `--no-textconv`; никаких `--exec`, `-c` из пользовательского ввода, произвольных URL/refspec.
- Пути — `RepoRelPath` (валидация как `RelPath`) после `--`; ветка — из списка локальных веток либо прошедшая `check-ref-format --branch`.
- Pull: `-c pull.rebase=false pull --no-edit`; push без force; никаких credential-хранилищ приложения — только системный Git/Credential Manager. GUI-приглашения GCM могут появляться как отдельные окна ОС; пароли не проходят через IPC/логи.
- **Остаточные риски:** Git выполняет хуки (`.git/hooks`), clean/smudge filters, fsmonitor, credential helpers, merge drivers и читает конфигурацию пользователя/репозитория — это исполнение кода с правами пользователя. Приложение не отключает хуки (иначе ломает ожидаемое поведение Git) и не вводит trust-диалог; trust-модель: открывать только доверенные репозитории. `--no-ext-diff --no-textconv` исключают внешние diff-инструменты для отображаемых diff-ов. Не использовать приложение для недоверенных репозиториев с чужими hooks/config — документируется пользователю.

### 6.2 Formatters (реализовано — Stage 4)

Только три семейства (Q-23), отдельные allowlist-профили без универсальных флагов:

| Язык | Инструмент | Аргументы (stdin → stdout) | Изоляция конфигурации |
|---|---|---|---|
| Rust | `rustfmt.exe` (PATH) | `--emit stdout --edition <2015|2018|2021|2024> --quiet --config-path <пустой rustfmt.toml в temp-каталоге>`; текст в stdin | cwd = отдельный temp-каталог; проектный `rustfmt.toml` не читается. Edition: из ближайшего `Cargo.toml` в workspace (package/workspace.package; при `edition.workspace=true` — корневой манифест), иначе 2024 |
| Python | `black.exe`/`black` (PATH) | `--quiet --no-cache --config <пустой temp.toml> --stdin-filename <temp>/draft.py -`; текст в stdin | явный пустой конфиг + cwd temp; `pyproject.toml`/`~/.black` не читаются |
| JS/TS/JSON/CSS/HTML/Markdown | `node.exe <prettier>/bin/prettier.cjs` | `--no-config --no-editorconfig --log-level silent --parser <babel|typescript|json|css|html|markdown>`; текст в stdin | только глобально установленный Prettier: `prettier.cjs` ищется в `%APPDATA%\npm\node_modules\prettier\bin\prettier.cjs` (и системных аналогах), `node.exe` — в PATH; `.cmd`-шим не запускается, проектный `node_modules` игнорируется |

- Фактические флаги проверены в Stage 4: для `rustfmt` — runtime smoke и fake-executable тесты, для `black`/`prettier` — fake-executable тесты (`PROGRESS.md:294,312`); при несовместимости версии инструмент помечается недоступным, а не запускается с догадками.
- Вход ≤ 4 МиБ, выход ограничен (≤ max(4×вход, вход+1 МиБ) и ≤ 32 МиБ); превышение → `FORMATTER_OUTPUT_TOO_LARGE`, буфер не меняется. Таймаут 15 с, отмена; stderr ограничен; stdin закрывается; stdout должен быть валидным UTF-8.
- Formatters не пишут в пользовательский файл (только stdin/stdout); проектное форматирование не запускается; сетевые плагины Prettier не поддерживаются.
- Остаточный риск: запущенный пользователем инструмент сам по себе является кодом с его правами; PATH/глобальные пакеты должны быть доверенными. Кода приложения, загружающего произвольные конфиги проекта, нет.
- **Реализация Stage 4:** `crates/cat-core/src/process.rs` — `ProcessSpec` с `OsString`-аргументами, фиксированным cwd, `CREATE_NO_WINDOW`, stdin/stdout/stderr через отдельные потоки, лимитами stdout/stderr и общим таймаутом/`AtomicBool`-отменой; процесс сразу помещается в Windows Job Object с `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, при timeout/cancel/overflow вызывается `TerminateJobObject`, закрытие job-handle добивает оставшихся потомков (тест с дочерним процессом). `crates/cat-core/src/formatters.rs` — `FormatterEnvironment::discover` ищет `rustfmt.exe`, `black.exe`/`black`, `node.exe` в PATH и `prettier.cjs` только в глобальных `%APPDATA%`/`%LOCALAPPDATA%`/`ProgramFiles` (`node_modules/prettier/bin`), `.cmd` не запускается; для rustup-прокси `rustfmt.exe` реальный toolchain-бинарник разрешается из `RUSTUP_HOME` (приоритет: `RUSTUP_TOOLCHAIN`, `rust-toolchain.toml` текущего проекта, `default_toolchain` из `settings.toml`, иначе первый найденный `toolchains/*/bin/rustfmt.exe`) без запуска прокси (прокси/дефолтный toolchain могут зависать при stdin как anonymous pipe — выявлено runtime smoke), при отсутствии rustup используется `rustfmt.exe` из PATH; профили создают уникальный временный каталог (`catsharp-format-<uuid>`) и удаляют его, передают пустой `rustfmt.toml`/`black.toml` (реальный rustfmt принимает только файл конфигурации, не каталог — выявлено при runtime smoke), `draft.py`, `--no-config --no-editorconfig` для Prettier; лимит входа 4 МиБ и выхода `min(32 МиБ, max(4×вход, вход+1 МиБ))`, timeout 15 с, stderr 64 КиБ, stdout обязан быть UTF-8. `format_document` валидирует `docId` по реестру и берёт edition Rust из `Cargo.toml` workspace через handle-relative WinFs-чтение; renderer не передаёт пути/флаги/edition. Fake-executable тесты проверяют точные аргументы, stdin, edition, ошибки/лимиты/timeout/невалидный UTF-8 и kill дерева процессов.

### 6.3 Terminal (реализовано — Stage 7)

- **Shell и аргументы:** только фиксированный enum `terminal.shell` → `powershell.exe` или `cmd.exe` (без пользовательских путей/аргументов и без shell-конкатенации); интерактивный ввод/вывод идёт через PTY (ConPTY, `portable-pty 0.9.0`), а не через строку команды.
- **Рабочий каталог:** `terminal.workingDirectory` (если задан) обязан быть абсолютным существующим каталогом и не reparse point; относительные пути/файлы/ссылки/отсутствующие каталоги отклоняются `INVALID_WORKING_DIRECTORY`. При `null` используется корень открытого workspace (если каталог ещё существует), иначе домашний каталог пользователя. Backend берёт workspace из `FileService`, renderer пути не передаёт.
- **Изоляция процессов:** процесс shell сразу после spawn помещается в Windows Job Object с `KILL_ON_JOB_CLOSE` (общий `process.rs::JobHandle`, назначение по raw handle); `terminal_close`, закрытие канала вывода, unmount панели или завершение приложения вызывают `TerminateJobObject`/`kill` + закрытие PTY master/writer. Дерево дочерних процессов не остаётся после закрытия (проверяется тестами закрытия/повторного открытия; ручной smoke — `TESTING.md`). Скрытие панели через «Вид → Терминал» не завершает сессию.
- **Поток и лимиты:** одна активная сессия (`TERMINAL_ALREADY_OPEN`), `TerminalOpenRequest.cols/rows` в диапазоне 1..=1000 (`INVALID_TERMINAL_SIZE`), `terminal_write` принимает base64 ≤ 1 МиБ (иначе `INVALID_ARGUMENT`), raw-вывод идёт через `Channel<InvokeResponseBody>` (ArrayBuffer) с ограниченной очередью 32×8 КиБ (backpressure без потерь) и батчингом ~16 мс; `Channel<TerminalExit>` передаёт код выхода или `AppError`.
- **Остаточный риск:** запущенный shell — намеренное выполнение кода с правами пользователя; компрометация renderer равнозначна выполнению команд (снижается CSP/отсутствием remote-контента, allowlist команд и отсутствием плагинов). Содержимое терминала не логируется.

## 7. Сеть, обновления, конфигурация, приватность

- **Обновления (Planned — Stage 12):** единственный планируемый исходящий запрос — HTTPS GET update manifest (rustls, проверка TLS, таймаут, лимит ответа 64 КиБ, только HTTPS, редиректы не более 2 и только HTTPS). URL задаётся compile-time; если не задан — `NotConfigured`. Никакой телеметрии, авто-загрузки/установки. Подпись manifest не проверяется (Q-34 не требует signing); пользователь скачивает установщик вручную через браузер и может сверить SHA-256. В Stage 1–7 сетевых запросов и `check_update` нет.
- **Markdown (preview — Planned — Stage 10):** raw HTML не рендерится, sanitize; ссылки только `https/http/mailto` через Rust; внешние изображения запрещены CSP; локальные — через `cat-asset` (обработчик уже реализован в Stage 3).
- **Настройки (фактически Stage 1–7):** строгая JSON-схема, лимит размера (1 МиБ), shell только enum `powershell|cmd`; `settings.rs` проверяет `git.executablePath`/`terminal.workingDirectory` на непустоту и длину ≤ 1024 символов; существование/тип каталога и запрет reparse для `terminal.workingDirectory` дополнительно проверяются при открытии терминала (Stage 7), проверка абсолютного `.exe` для Git — Planned — Stage 8–9 (см. CONFIGURATION.md). Импорт — замена целиком после валидации (лимит 1 МиБ, temp+sync+replace); файл с будущей `schemaVersion` не перезаписывается, повреждённый — только явным сохранением/импортом. Backup/restore — Planned — Stage 12 (см. DATABASE.md); архив не содержит документов/черновиков.
- Черновики содержат текст документов в `%LOCALAPPDATA%`; права наследуются от каталога пользователя; исключены из backup/логов/диагностики.

## 8. Остаточные риски (кратко)

Полный список — RISK_REGISTER.md. Ключевые: XSS→RCE через легитимные terminal/settings-команды (снижается CSP/отсутствием remote-контента); Git hooks/config; recycle-bin TOCTOU; отключение питания при записи; системные диалоги на языке ОС; неподписанный update manifest; отсутствие полноценной песочницы процессов.
