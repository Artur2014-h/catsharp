# cat# — Стратегия тестирования

Объём соответствует Q-35: Rust unit, React component tests, integration tests основных функций, IPC/контрактные проверки, Build Verification. Без обязательных E2E/performance/load/security automation; перечисленные ниже проверки рисков входят в обычные unit/integration/component тесты.

## 1. Уровни

| Уровень | Инструменты | Что покрывает |
|---|---|---|
| Rust unit | `cargo test`, `tempfile` | path-валидация, WinFs на временных каталогах, декодирование/штампы, черновики, настройки/миграции, SQLite-миграции, парсеры Git, ProcessRunner, formatters (fake executables), updates (mock fetcher), diagnostics |
| Rust integration | `cargo test` (сейчас inline-модули `#[cfg(test)]` в `crates/*/src`; отдельного каталога `tests/` нет), временные каталоги/репозитории | сценарии «workspace → документ → dirty → save/conflict», backup/restore с перезапуском-симуляцией (Planned — Stage 12), журнал черновиков с обрывом, поиск/отмена (Planned — Stage 6), Git staging/commit/history/diff (Planned — Stage 8), restore marker (Planned — Stage 12) |
| Tauri IPC | `tauri::test` (mock runtime) + сервисные тесты | сериализация `AppError`, allowlist команд/capability, отсутствие абсолютных путей в аргументах, reject неизвестной команды, размеры payload |
| Frontend unit/component | Vitest + jsdom + React Testing Library | stores, panes/tabs, file tree, settings, errors mapping RU/EN, session/draft queue; keybindings/DiffView/Markdown sanitize/terminal channel mock — Planned — Stage 6–10 |
| Contract checks | `npm run check:bindings`, typecheck | Rust↔TS DTO, exhaustive `ErrorCode`→i18n, отсутствие ручных дублей |
| Build Verification | скрипты | typecheck, eslint/rustfmt/clippy (если приняты), unit/component, `vite build`, MSI/portable, self-test, PE-версия, SHA-256 |

## 2. Обязательные сценарии по рискам

### Файлы и пути
- `RelPath`/`LeafName`: `..`, абсолютные/UNC/`\\?\`/device/drive-relative, ADS `file:stream`, `:` в имени, зарезервированные DOS-имена (включая `CON.txt`, `COM1`), завершающие точка/пробел, управляющие символы, пустые компоненты, длинные имена/пути (> MAX_PATH) — валидные длинные пути работают, невалидные отклоняются.
- Handle-relative обход: junction/symlink внутри workspace (создаются в тесте, если права позволяют, иначе mock WinFs) не раскрывается и не позволяет выйти наружу; подмена каталога между проверкой и операцией моделируется на уровне WinFs-адаптера (проверка, что нет path-based fallback).
- Чужие grants: повторное использование `grantId`, `grantId` другой сессии, доступ к файлу вне workspace без диалога → отказ.
- Сохранение: конкурентная блокировка (`DOCUMENT_LOCKED`), внешнее изменение (mtime/размер/хэш), force-save, ошибка записи temp (оригинал цел), ошибка rename (оригинал цел), сохранение BOM/UTF-16/CRLF/LF, файл только для чтения, отсутствие родителя, target стал reparse.
- Удаление: recycle bin вызывается только для проверенной цели; reparse отклоняется; ошибка корзины не приводит к безвозвратному удалению.
- `cat-asset`: корректный docId/картинка; traversal/encoded traversal/ADS; закрытый docId; SVG/HTML/не-картинка; отсутствие workspace у untitled; reparse.

### Черновики и сессия
- `draft_begin` → серия `draft_append` → `draft_read`: snapshot+patches дают исходный текст; Unicode (суррогатные пары/эмодзи, UTF-16 offsets), вставки/удаления/замены, пустой документ.
- Обрыв журнала: неполный кадр, битый CRC, пропуск seq, лишний мусор в хвосте → восстановление до последнего валидного кадра, `truncated=true`.
- Checkpoint: старые файлы не удаляются до переключения meta; при ошибке записи нового snapshot meta остаётся на старом поколении; патчи со старой generation → `DRAFT_GENERATION_STALE`.
- Сохранение vs авария: моделировать сбои в точках (a) до замены файла, (b) после замены до `saved`, (c) после `saved` до удаления каталога; во всех случаях нет потери данных; `saved`+совпадающий файл → черновик удаляется при старте.
- «Не сохранять» удаляет черновик; закрытие окна flush/checkpoint + `close_ready`; принудительное закрытие по таймауту восстанавливается из журнала.
- Сессия: произвольное дерево panes (3+ области, вложенные split), порядок/активные вкладки (всегда горизонтальные; legacy `tabs.vertical=true` игнорируется), язык вкладки, восстановление после рестарта; повреждённый layout → fallback без падения; несуществующий документ/файл → missing, черновик доступен.
- Автосохранение: включено/выключено, интервал, конфликт останавливает автосохранение; untitled не пишется в файл.

### SQLite и backup/restore (SQLite — Stage 2/5; backup/restore — Planned — Stage 12)
- Миграции с v1-фикстурами, повторный запуск, будущая версия → отказ без записи.
- Backup при активных записях (WAL): снимок открывается отдельно, `integrity_check=ok`; в архиве нет документов/черновиков/логов; манифест и excludes корректны; zip-slip/подменённые checksums/слишком большой файл отклоняются.
- Restore: staged не меняет рабочую БД до рестарта; при рестарте старые `app.db`, `-wal`, `-shm`, настройки и черновики переносятся в `restore-previous/`; восстановленная БД открывается; черновики не удаляются; повреждённый staging → текущие данные не тронуты; ошибка после swap → фиксируется, предыдущие файлы доступны.
- Повреждённый `settings.json`, `schemaVersion > CURRENT`, неизвестные поля, невалидные chord'ы, ошибка записи temp.

### Поиск (поиск в документе — Stage 4/v0.5.1; поиск по проекту — Planned — Stage 6)
- Корректность literal/regex/case/extensions, кириллица, несколько совпадений в строке/файле; `.git`/reparse/бинарные/>4 МиБ пропускаются и учитываются в `skippedFiles`; лимит 1000 → `truncated`.
- Отмена на большом дереве (10k+ файлов генерируется в temp) — быстрое завершение, события не приходят после `done`; UI-поток не блокируется (тест очереди канала).
- Ошибка regex до запуска; файл изменился/исчез во время поиска — не падение.

### Git (Planned — Stage 8)
- Временные репозитории: `status --porcelain=v2` (branch/ahead/behind, staged/unstaged/untracked/conflict/rename), repo root выше workspace; submodule/worktree `.git`-файл.
- stage/unstage/commit (включая сообщение с ведущим `-`, Unicode), checkout, history-пагинация, diff working/staged/commit (added/deleted/renamed/binary/limit).
- Отказ: не репозиторий, git отсутствует, invalid path/ref, no upstream, конфликт pull; таймаут/отмена убивает дерево процессов; вывод ограничен.
- Аргументы: пути только после `--`, без shell-строк; попытка path traversal/абсолютного пути отклоняется до запуска.

### Форматтеры и процессы
- **Реализация Stage 4:** `crates/cat-core/src/process.rs` (6 тестов: аргументы/stdin/потоки без shell, ненулевой exit, лимиты stdout/stderr, timeout/отмена, kill дерева процессов, отсутствующий exe), `crates/cat-core/src/formatters.rs` (7 тестов с fake executable: точные аргументы rustfmt для edition 2015/2018/2021/2024 и temp `--config-path`; black `--quiet --no-cache --config <temp>/black.toml --stdin-filename <temp>/draft.py -`; prettier через `node` + `prettier.cjs` с `--no-config --no-editorconfig --log-level silent --parser ...` для babel/typescript/json/css/html/markdown; отсутствующий инструмент/неподдерживаемый язык/лимит входа; non-zero exit, невалидный UTF-8, output limit, timeout/cancel; бюджет выхода), `files.rs` (edition из `Cargo.toml` workspace, `edition.workspace=true`, fallback 2024). Frontend: `layout.test.ts`, `languages.test.ts` (19 ID/расширения/.c-.h-.hpp/override/loaders), `completion.test.ts` (ключевые слова, идентификаторы, member-access, explicit, лимит), `EditorViewPool.test.ts` (независимые буферы/undo между вкладками, revision reset, completion on/off, поиск/замена через SearchQuery и транзакции — обновлено в hotfix v0.5.1 вместо встроенной панели), `App.test.tsx` (интеграционные сценарии Stage 4: вкладки/dirty/закрытие; split 3+ панелей/перенос/активная область/закрытие dirty-pane; языки/подсветка/override; find/replace и форматирование с undo/ошибкой; hotfix v0.5.2: горизонтальные разделы настроек, перенос темы/языка, удаление вертикальных вкладок с legacy-совместимостью, кнопка закрытия пустой вкладки в редакторе, включая вложенные Split; `styleTokens.test.ts` — синяя палитра, отсутствие `border-radius`, horizontal settings tabs).
- Fake-исполняемые файлы (или реальные при наличии) проверяют точные аргументы: rustfmt edition 2015/2018/2021/2024 и путь к пустому `rustfmt.toml` в temp-каталоге (реальный rustfmt не принимает каталог как `--config-path`); black `--config`, `-`, `--no-cache`; prettier `--no-config --no-editorconfig --log-level silent --parser <...>` через `node`+`prettier.cjs`.
- Ненулевой exit, stderr > лимита, stdout > лимита, таймаут, отмена, не-UTF-8 stdout → ошибка, буфер не меняется; проектный конфиг не читается; `.cmd` не запускается.
- ProcessRunner: одновременное чтение stdout/stderr без deadlock; kill дерева (дочерний процесс, порождённый инструментом) при отмене/таймауте.

### Сессия, черновики и настройки (Stage 5)
- **Реализация Stage 5:** Rust `crates/cat-core/src/session.rs` — **8 тестов** (включая `split_ratio`, добавленный в v0.5.1): CRC32C + Unicode/суррогатные UTF-16 патчи и roundtrip snapshot+patches (плюс проверка отсутствия текста черновика в SQLite), обрыв журнала (неполный кадр, битый CRC, пропуск seq, мусор в хвосте) с восстановлением до последнего валидного кадра, атомарный checkpoint с ошибкой записи нового snapshot (старое meta поколение и файлы целы, затем успешный перевод и удаление старых файлов, `DRAFT_GENERATION_STALE`), fallback при повреждённом `meta.json` на наибольший валидный snapshot, `draft_delete`/`saved`-маркер (совпавший файл удаляет черновик при старте; изменённый файл сохраняет черновик), roundtrip сессии с 3 панелями/вложенным split/порядком и активными вкладками/языком/`draftId`/`sidebarWidth`/видимостью панелей/активной областью/workspace/`missing`-файлом, fallback повреждённого layout и отклонение невалидных снимков (`SESSION_INVALID`) без изменения БД. `db.rs` — миграция v1-фикстуры в v2 с сохранением окна/новых колонок и повторный запуск, отказ будущей версии без записи; `settings.rs` — unversioned/v0 миграция, future-schema блокировка сохранения/импорта, import/export roundtrip, явное перезаписывание повреждённого файла. Frontend `draftJournal.test.ts` (9): UTF-16 патчи/суррогатные пары/невалидные offsets, очередь при pending `draft_begin` и строгая последовательность seq, idle/threshold checkpoint, восстановление обрезанного журнала с обязательным checkpoint перед append, discard с `DRAFT_NOT_FOUND`, protect при сбое begin. `sessionLayout.test.ts` (5): каноническая сериализация/восстановление split-дерева, панелей, вкладок, draftId, fallback активной области и `ratio`. `App.test.tsx` (текущий файл — 55 тестов, включая Stage 5/v0.5.1/v0.5.2): восстановление сессии/workspace/dirty-черновика/панелей/ширины и сохранение снимка; предупреждение о `settings.json`, импорт/экспорт и модальные настройки; автосохранение только файлов с путём, пауза после конфликта; flush checkpoint+session перед `close_ready`; горизонтальные разделы настроек, перенос темы/языка, legacy `tabs.vertical`, кнопка закрытия пустой вкладки.
- **Текущее состояние тестов (статический подсчёт по рабочему дереву v0.5.2):** Rust — **77** `#[test]` (`cat-core` 74: 8 в `session.rs` + остальные; `cat-desktop` 3). Frontend — **22 тестовых файла, 155 тест‑кейсов** (`it(`/`test(`). **Это количество обнаруженных тестов, а не количество успешно пройденных в v0.5.2.** Последний полный прогон Stage 5 (v0.5.0): Rust 76/76 (`cat-core` 73, `cat-desktop` 3), frontend 18 файлов/130 тестов. В v0.5.1 полный frontend‑прогон не завершился (таймауты worker'ов), `cargo test --workspace` не завершился (таймаут сборки `cat-desktop`), в v0.5.2 выполнены только целевые прогоны: `App.test.tsx` + `styleTokens.test.ts` — 58/58 и `i18n.test.ts` + `Modal.test.tsx` — 10/10, typecheck, build, `check:versions`; `cargo test -p cat-core` — 74/74 (v0.5.1). Полный прогон v0.5.2 **не выполнялся** — см. `PROGRESS.md:59-78,100-109`. Отдельного каталога `tests/` в репозитории нет.

### Терминал (Planned — Stage 7)
- Моки PTY: байты доходят по каналу в порядке, exit-канал закрывается; resize/write/close валидируют ID; повторное открытие → `TERMINAL_ALREADY_OPEN`; cwd не существует → ошибка.
- Ручной smoke: PowerShell и CMD, Unicode, Ctrl+C, длинный вывод, закрытие окна без осиротевших процессов.

### Frontend
- IPC/security: компоненты не импортируют `invoke` (lint), нет `eval`/`dangerouslySetInnerHTML`/remote URL; CSP-заголовок проверяется в собранном приложении.
- Ошибки: каждый `ErrorCode` имеет RU/EN; system-ошибка не показывает технические детали; toast/диалоги локализованы.
- Editor: выбор языка по расширению (включая `.c`/`.h`→`c`, `.hpp`→`cpp`, ручной override), completion вкл/выкл/задержка, lightweight-профиль > порога, undo/redo без лимита шагов (проверка на большом числе операций), split/merge panes.
- Markdown: sanitize, ссылки whitelist, asset URL (Planned — Stage 10); DiffView read-only/лимиты (Planned — Stage 9); темы/системная тема; keybinding-конфликты (Q-22, реализация не назначена).

### Build Verification (финальная — Planned — Stage 15)
В текущем `package.json` есть `npm run verify:stage1` (typecheck + `npm run test` + build + `check:bindings` + `check:versions` + `check:rust` + `test:rust` + `fmt:rust`); команды `npm run verify` и `verify-build` пока отсутствуют (`verify-build`, MSI/portable и `--self-test` — Planned — Stage 15, см. BUILD_AND_RELEASE.md §5). Ручная проверка MSI на чистой Windows 10/11 и WebView2 отсутствующей/устаревшей — перед релизом.

## 3. Приоритеты и минимальные требования

- **Блокирующие для merge:** тесты path-безопасности, черновиков/сессии, backup/restore, миграций, ошибок/локализации, сборка.
- **Обязательные ручные smoke:** реальные Git push/pull, терминал, formatters (при установленных инструментах), MSI/portable, CSP в release.
- **Не входят:** Selenium/WebDriver E2E, нагрузочные/бенчмарк-сьюты, фаззинг как обязательный gate, security-сканеры, тесты на всех версиях Windows. Отдельные property/fuzz-тесты для RelPath и журнала приветствуются, но не обязательны.
