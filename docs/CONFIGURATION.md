# cat# — Конфигурация (`settings.json`) и резервное копирование

## 1. Расположение и формат

`%LOCALAPPDATA%\com.catsharp.desktop\settings.json` (через `app_local_data_dir()`), UTF-8 без BOM. Единственный владелец — `crates/cat-core/src/settings.rs`; frontend читает/меняет через `get_settings`/`set_settings`/импорт. Схема v1 реализована в Stage 2 и остаётся **v1** (текущее состояние — Stage 1–10 / v0.10.0; новые поля 0.9.0 и секция `markdown` в 0.10.0 добавлены аддитивно в ту же схему v1, `schemaVersion` не менялся; исправление Split View 0.9.1 новую схему/поля `settings.json` не вводило — версия метаданных была обновлена до `0.9.1`, правило Split View задано в UI/раскладке и не является настройкой; в 0.10.0 добавлена секция `markdown` для Markdown Preview). UI меняет `interface.theme` и `interface.language` в модальном окне «Файл → Настройки…» (с hotfix v0.5.2 — горизонтальные разделы Language, Appearance, Editor, Session & Recovery, Terminal, Git; тема и язык перенесены из меню «Вид» в настройки), а также `editor.*`, `terminal.*`, `git.*`, `diff.*`, `toolViews.*`, `markdown.*`; пункты импорта/экспорта остаются в меню и окне. Новые поля 0.9.0 сгруппированы в существующих разделах окна без новой вкладки: Diff — в Editor, Tool Views — в Session & Recovery, новые поля Terminal и Git — в одноимённых разделах; в 0.10.0 группа «Markdown Preview» добавлена в существующую вкладку Editor (без новой вкладки); подписи, описания и значения по умолчанию локализованы RU/EN. Поле `tabs.vertical` оставлено в схеме только как legacy-совместимость для старых файлов и игнорируется UI (вкладки всегда горизонтальные, hotfix v0.5.2). Остальные поля сохраняются и используются редактором (`editor.fontSize/tabSize/insertSpaces/wordWrap/lineNumbers/activeLine/autoIndent/bracketMatching/completion.enabled/delayMs`); `terminal.*` применяются при открытии терминальной сессии (shell и cwd) и в UI терминала (остальные поля); `git.*` применяются (`GitService` читает `git.executablePath` при probe и каждой Git-операции, `GitTool` — новые настройки поведения); `diff.*` и `toolViews.*` — с 0.9.0 (см. §6); `markdown.*` — с 0.10.0 (Markdown Preview/Outline, см. §6); `keybindings` сохраняется, но его применение не реализовано (см. §2).

Значения по умолчанию ниже — **технические defaults**, если Q явно не устанавливает иное. Q-17 не задаёт значение autosave по умолчанию: временно, до решения пользователя, `autosave.enabled=false` (безопасный режим без неожиданной записи на диск). Это открытый вопрос, а не утверждённое требование.

```json
{
  "schemaVersion": 1,
  "interface": { "language": "system", "theme": "system" },
  "editor": {
    "fontSize": 14,
    "tabSize": 4,
    "insertSpaces": true,
    "wordWrap": false,
    "lineNumbers": true,
    "activeLine": true,
    "autoIndent": true,
    "bracketMatching": true,
    "completion": { "enabled": true, "delayMs": 250 },
    "autosave": { "enabled": false, "intervalSeconds": 30 }
  },
  "tabs": { "vertical": false },
  "terminal": {
    "shell": "powershell",
    "workingDirectory": null,
    "autoResize": true,
    "showShell": true,
    "showCwd": true,
    "confirmStop": true
  },
  "git": {
    "executablePath": null,
    "autoRefresh": true,
    "refreshIntervalSeconds": 10,
    "showUntracked": true,
    "showBranchDetails": true,
    "confirmDestructive": true,
    "autoRefreshAfterOperations": true
  },
  "toolViews": {
    "rememberActiveTool": true,
    "preserveState": true,
    "preservePanelWidth": true
  },
  "diff": {
    "defaultViewMode": "split",
    "ignoreWhitespace": false,
    "syncScroll": true,
    "showLineNumbers": true,
    "showIntraline": true,
    "autoRefresh": true
  },
  "markdown": {
    "autoRefresh": true,
    "syncScroll": true,
    "fullWidth": false,
    "wrapCodeBlocks": false,
    "rawHtml": "escape",
    "openLocalLinksInApp": true
  },
  "keybindings": {}
}
```

Те же значения по умолчанию заданы в `DEFAULT_SETTINGS` (`src/stores/settings.tsx`) и зеркалируют `Settings::default()` в `crates/cat-core/src/settings.rs`; тест `settings.rs` сверяет дефолты с этим документом.

| Поле | Тип/ограничения | Смысл |
|---|---|---|
| `interface.language` | `system \| ru \| en` | Язык интерфейса; `system` определяется по локали Windows (fallback `en`) |
| `interface.theme` | `system \| light \| dark` | Тема (Q-12) |
| `editor.fontSize` | целое 8–48 | Размер шрифта редактора (px) |
| `editor.tabSize` | целое 1–16 | Ширина табуляции |
| `editor.insertSpaces` | bool | Табуляция пробелами |
| `editor.wordWrap` | bool | Перенос строк |
| `editor.lineNumbers` | bool | Номера строк |
| `editor.activeLine` | bool | Подсветка активной строки |
| `editor.autoIndent` | bool | Автоотступы (языковые пакеты) |
| `editor.bracketMatching` | bool | Подсветка парных скобок |
| `editor.completion.enabled` | bool | Автодополнение (Q-09) |
| `editor.completion.delayMs` | целое 0–2000 | Задержка автодополнения |
| `editor.autosave.enabled` | bool | Автосохранение (Q-17); дефолт — открытый вопрос |
| `editor.autosave.intervalSeconds` | целое 5–3600 | Интервал автосохранения |
| `tabs.vertical` | bool | Legacy-поле для совместимости старых `settings.json`; игнорируется, вкладки всегда горизонтальные (Q-21 обновлён hotfix v0.5.2) |
| `terminal.shell` | `powershell \| cmd` | Shell терминала (Q-10); путь не настраивается |
| `terminal.workingDirectory` | непустая строка ≤ 1024 символов \| null | null → workspace или домашний каталог; при открытии терминала (Stage 7) путь должен быть абсолютным, существующим каталогом и не reparse point, иначе `INVALID_WORKING_DIRECTORY` |
| `terminal.autoResize` | bool, default `true` | Автоматическая подгонка xterm/FitAddon и `terminal_resize` при изменении окна/панели. При `false` автоматический fit/resize не выполняется; начальный размер при `terminal_open` всё равно запрашивается |
| `terminal.showShell` | bool, default `true` | Показывать бейдж shell (PowerShell/CMD) в адаптивном заголовке панели терминала |
| `terminal.showCwd` | bool, default `true` | Показывать cwd в заголовке панели терминала (длинный путь обрезается с многоточием) |
| `terminal.confirmStop` | bool, default `true` | При `true` кнопка Stop открывает локализованное модальное подтверждение остановки; при `false` остановка выполняется сразу |
| `git.executablePath` | непустая строка ≤ 1024 символов \| null | null → `git.exe` ищется в `PATH`; при работе с Git (Stage 8–9) значение обязано быть абсолютным путём к существующему файлу `.exe`, иначе `git_probe` возвращает `available=false, reason="invalid_executable"`, а операции — `GIT_NOT_AVAILABLE`. Лексическая проверка `settings.rs` (непустота/длина) не менялась |
| `git.autoRefresh` | bool, default `true` | Периодическое локальное обновление статуса, пока инструмент Git активен и репозиторий готов; список веток обновляется периодически только при открытой вкладке Branches; сетевых запросов никогда не делает |
| `git.refreshIntervalSeconds` | целое 3–3600, default `10` | Интервал периодического локального обновления Git; вне диапазона → `SETTINGS_INVALID` |
| `git.showUntracked` | bool, default `true` | При `false` untracked-файлы скрываются из групп, счётчиков, действий (Stage all/Discard all и т.п.) и выбора файла |
| `git.showBranchDetails` | bool, default `true` | При `false` скрываются текст upstream и индикатор ahead/behind |
| `git.confirmDestructive` | bool, default `true` | При `true` discard и удаление ветки требуют подтверждения; при `false` соответствующая Git-команда выполняется сразу без модального окна (явная обработка ошибок сохраняется) |
| `git.autoRefreshAfterOperations` | bool, default `true` | Управляет дополнительными перезагрузками после commit/переключения ветки/сетевых действий; сетевые операции (`push`/`pull`/`fetch`) никогда не выполняются автоматически |
| `toolViews.rememberActiveTool` | bool, default `true` | При `true` активный инструмент Tool Views восстанавливается из сессии; при `false` восстанавливается `explorer` и в сессию сохраняется `explorer` |
| `toolViews.preserveState` | bool, default `true` | При `true` view-состояние инструментов восстанавливается/сохраняется в существующем envelope; при `false` восстанавливается пустое состояние и сохраняется `"{}"` |
| `toolViews.preservePanelWidth` | bool, default `true` | При `true` ширина панели инструментов восстанавливается/сохраняется; при `false` восстанавливается и сохраняется ширина по умолчанию 260 |
| `diff.defaultViewMode` | `split \| unified`, default `split` | Режим Diff по умолчанию для новых сравнений без восстановленного view-состояния |
| `diff.ignoreWhitespace` | bool, default `false` | «Игнорировать пробелы» по умолчанию для новых сравнений без восстановленного view-состояния |
| `diff.syncScroll` | bool, default `true` | В Side-by-Side две независимые области прокрутки синхронизируются при `true`; при `false` прокручиваются независимо. Применяется к открытому Diff сразу (live) |
| `diff.showLineNumbers` | bool, default `true` | Показывать номера строк в Diff; применяется live |
| `diff.showIntraline` | bool, default `true` | Показывать intraline-подсветку изменений; применяется live |
| `diff.autoRefresh` | bool, default `true` | Разрешает debounced повторный diff (350 мс) для источников buffer/buffer-disk при изменении документов; Git/дисковые источники обновляются при активации/кнопкой/повторным выбором |
| `markdown.autoRefresh` | bool, default `true` | Автообновление Markdown Preview после правок активного буфера (debounce 120 мс); при `false` preview сохраняет последний отрендеренный результат, показывает stale-статус и обновляется только кнопкой Refresh (переключение/открытие документа обновляет preview сразу) |
| `markdown.syncScroll` | bool, default `true` | Приблизительная ratio-синхронизация прокрутки между редактором (`.cm-scroller`) и телом Markdown Preview (editor↔preview) с guard'ом программной прокрутки (~50 мс); ограничение приблизительности задокументировано |
| `markdown.fullWidth` | bool, default `false` | При `true` тело Markdown Preview занимает доступную ширину панели без ограничения максимальной ширины (`.markdown-preview__content--full`) |
| `markdown.wrapCodeBlocks` | bool, default `false` | При `true` строки в блоках кода Markdown Preview переносятся (`.markdown-code-block--wrap`); по умолчанию блоки кода прокручиваются горизонтально |
| `markdown.rawHtml` | `"escape" \| "strip"`, default `"escape"` | Обработка raw HTML-токенов Markdown: `"escape"` показывает их как обычный текст, `"strip"` удаляет токены. HTML никогда не исполняется и не вставляется через `dangerouslySetInnerHTML`; неверное значение отклоняется строгим `deny_unknown_fields`/enum-валидацией (`SETTINGS_INVALID`) |
| `markdown.openLocalLinksInApp` | bool, default `true` | При `true` локальные относительные ссылки Markdown в workspace-документах открываются через существующий `documents.openWorkspaceFile` после нормализации в пределах корня workspace; при `false` локальные файловые ссылки блокируются с локализованным notice. Внешние http/https/mailto-ссылки открываются через `open_external_link` независимо от этой настройки |
| `keybindings` | объект `commandId → chord` | Переопределения основных команд (Q-22) |

Панели, дерево, вкладки, split-дерево, активные вкладки и геометрия окна — не настройки, а состояние сессии в SQLite (Q-41). Ширина левой боковой панели (hotfix v0.3.1) также не входит в `settings.json`; с Stage 5 она персистентно сохраняется в SQLite `ui_state.sidebar_width` вместе с видимостью панелей, активной областью и раскладкой.

## 2. Горячие клавиши (Q-22 — Planned/частично)

- В схеме `settings.json` есть поле `keybindings: { commandId → chord }`; отдельный реестр `commandId` и UI назначения клавиш в Stage 1–5 **не реализованы**.
- Фактическая проверка в `crates/cat-core/src/settings.rs:237-244` ограничивается непустотой строк commandId и chord; парсинг/нормализация chord, проверка известных `commandId`, дубликатов в scope, пересборка keymap CodeMirror и window listener **не реализованы** (описаны здесь как будущее поведение Q-22).
- Отдельный этап реализации keybindings в каноническом `docs/ROADMAP.md` не назначен; текущее состояние — частично реализованное хранение поля. Набор допустимых `commandId` и правила chord должны быть утверждены при реализации Q-22; выдуманные/несуществующие `commandId` в документацию не включаются.
- Импорт/экспорт схем, полное переназначение всех команд и профили не входят (Q-22).

## 3. Валидация, совместимость, повреждение

- Файл > 1 МиБ, невалидный JSON, неизвестные поля, неверные типы/диапазоны/chord'ы → `SETTINGS_INVALID`/`SETTINGS_SCHEMA_UNSUPPORTED`. `schemaVersion` отсутствует → считается v1 только при точном совпадении структуры; иначе ошибка. **Совместимость v1 (0.9.0/0.10.0, аддитивно):** новые верхнеуровневые секции `toolViews`, `diff` (0.9.0) и `markdown` (0.10.0) и новые поля `terminal.{autoResize,showShell,showCwd,confirmStop}` / `git.{autoRefresh,refreshIntervalSeconds,showUntracked,showBranchDetails,confirmDestructive,autoRefreshAfterOperations}` добавлены в схему v1 без изменения `schemaVersion`. Rust-парсер перед строгим serde-разбором заполняет отсутствующие новые секции/поля значениями по умолчанию (`fill_v1_defaults`), поэтому старые v1-файлы загружаются без миграции; запись/чтение JSON остаются строгими (`deny_unknown_fields`), неизвестные поля и неверные типы по-прежнему отклоняются. `git.refreshIntervalSeconds` валидируется в диапазоне 3..=3600; `markdown.rawHtml` принимает только enum `"escape"`/`"strip"` (иное значение → `SETTINGS_INVALID`/ошибка deserialization).
- **Повреждённый `settings.json` при старте:** файл не перезаписывается. Backend загружает дефолты в память, помечает состояние `settingsError`, `bootstrap` возвращает `settingsError` и `settingsPath`; UI показывает модальный диалог с путём к файлу и локализованным сообщением (строка UI ссылается на журнал; файловое логирование появится в Planned — Stage 12). Сохранение настроек из UI (или импорт) в этом состоянии заменяет файл только после явного действия пользователя; оригинал остаётся на диске до этого момента.
- **`schemaVersion > CURRENT`:** файл не изменяется; ограниченный режим с дефолтами, запись настроек запрещена до обновления приложения/решения пользователя (`SETTINGS_SCHEMA_UNSUPPORTED`; `set_settings`/`import_settings` проверяют существующий файл).
- **Старая версия:** миграции `vN→vN+1` в памяти, затем валидация; запись в новом формате атомарна (temp в том же каталоге → replace). Реализация Stage 5: отсутствующий `schemaVersion` или `schemaVersion: 0` принимается как v1 только при совпадении структуры (strict `deny_unknown_fields` + validate), иначе `SETTINGS_INVALID`; миграция выполняется в памяти. С 0.9.0 для любых v1/legacy-v1 файлов перед строгим serde-разбором `fill_v1_defaults` добавляет отсутствующие новые секции/поля (`toolViews`, `diff`, новые поля `terminal`/`git`) со значениями по умолчанию; с 0.10.0 тем же механизмом добавляется отсутствующая секция `markdown`; неизвестные поля по-прежнему вызывают `SETTINGS_INVALID`. При ошибке миграции действует поведение повреждённого файла.
- Запись: уникальный temp-файл в том же каталоге + `FlushFileBuffers` (`sync_all`) + атомарная замена; ошибка → `SETTINGS_IO`, старый файл цел. Размер файла/импорта ограничен 1 МиБ.
- Изменения применяются после Save в окне настроек: состояние обновляется оптимистично до завершения записи файла; `useResolvedTheme`/i18n применяют тему и язык без перезапуска; настройки редактора и автозагрузка/интервал автосохранения перезапускают соответствующие эффекты/таймер. `terminal.shell`/`workingDirectory` применяются при открытии терминальной сессии (Stage 7); уже запущенная сессия сохраняет прежние shell/cwd до завершения/перезапуска. `terminal.showShell`/`showCwd`/`confirmStop` читаются при рендере/действии и применяются к открытой панели; `terminal.autoResize` читается при resize/показе/повторе fit. `git.executablePath` перечитывается из `settings.json` при probe и каждой Git-операции (Stage 8–9), уже открытая панель Git обновляется по кнопке «Обновить»/при следующей активации. Новые `git.*` читаются `GitTool` при рендере/действиях/таймере; `diff.showLineNumbers`/`showIntraline`/`syncScroll` применяются к открытому Diff live, `diff.defaultViewMode`/`ignoreWhitespace` — значения по умолчанию для новых сравнений без восстановленного view-состояния; `diff.autoRefresh` включает/выключает debounced-обновление buffer/disk-источников. `toolViews.*` читаются при bootstrap/сохранении сессии (см. §6). `markdown.*` читаются `MarkdownPreview`/`MarkdownContent` при рендере/обновлении: `autoRefresh`/`syncScroll`/`fullWidth`/`wrapCodeBlocks`/`rawHtml`/`openLocalLinksInApp` применяются к открытому Preview (следующее обновление/рендер); `rawHtml` влияет только на отображение raw HTML-токенов (текст или удаление), но никогда не исполняет HTML. `keybindings` не пересобирают keymap/window listener (не реализовано; см. §2).

## 4. Импорт/экспорт JSON (Q-28)

- `export_settings()`: нативный save-диалог; экспортируется текущая валидная модель `settings.json` (красивый JSON, temp+sync+replace). Возвращает выбранный путь или `None` при отмене; при повреждённом/будущем рабочем файле возвращает ошибку, не подменяя его дефолтами.
- `import_settings()`: нативный open-диалог; файл читается с лимитом 1 МиБ, валидируется/мигрируется как `settings.json`. Успех → атомарная замена рабочих настроек целиком (**без слияния**) и применение в UI; ошибка → настройки не меняются. Профилей нет.
- Экспорт не включает сессии, БД, ключи, черновики, документы.

## 5. Ручное резервное копирование (Q-42) — Planned — Stage 12

> В Stage 1–5 команды `create_backup`/`select_backup`/`apply_backup`, `backup.rs` и пункты меню резервного копирования отсутствуют. Ниже — проектная спецификация Stage 12.

- **Создать копию** (`select_backup` не нужен; команда создания — `create_backup` в `backup.rs`, пункт меню «Создать резервную копию…»): сохраняет `.catbackup` (manifest + `settings.json` + согласованный SQLite snapshot). Формат и алгоритм — DATABASE.md §2.3.
- **Восстановить** (`select_backup` → `apply_backup` → `restart_app`, затем применение при старте): заменяет настройки и служебную БД; staging/предыдущие файлы сохраняются.
- **Явно не входят:** пользовательские документы, несохранённые черновики, логи, проекты. В диалогах и документации это формулируется прямо: «Резервная копия настроек и служебных данных cat# (без документов)». Резервирование документов пользователь выполняет самостоятельно.
- Автоматического/планового копирования, нескольких профилей и ротации backup-файлов нет.

## 6. Взаимодействие с другими разделами

- Сохранение документа и черновики не зависят от `autosave.enabled`: ручное сохранение доступно всегда, журнал черновиков ведётся для dirty-документов всегда (это механизм восстановления Q-18, а не автосохранение в файл).
- Автосохранение (при включении) пишет только документы с путём, только если штамп не изменился; untitled остаётся в черновике; конфликт приостанавливает автосохранение этого документа до решения пользователя. Реализация Stage 5: таймер в `DocumentsProvider` использует `editor.autosave.enabled/intervalSeconds` (минимум 5 с), пропускает untitled/read-only/файлы без штампа и документы с активной конфликтной паузой; при `DOCUMENT_CHANGED_ON_DISK` показывает локализованное предупреждение и не повторяет автосохранение до ручного сохранения/перечитывания. Успешное автосохранение не показывает toast.
- `terminal.shell` и `terminal.workingDirectory` применяются при открытии терминала (Stage 7); уже запущенная сессия сохраняет прежние shell/cwd до завершения/перезапуска. `git.executablePath` применяется в `GitService` (Stage 8–9): при некорректном значении Git недоступен (`git_probe.reason="invalid_executable"` / `GIT_NOT_AVAILABLE`); активная панель Git читает настройку заново при probe/операциях. `keybindings` не применяются (см. §2).
- **Поведение `toolViews.*` (0.9.0):** настройки читаются при bootstrap и при сохранении сессии. `rememberActiveTool=false` → при восстановлении активен `explorer`, и в `activeTool` сессии сохраняется `explorer`; `preserveState=false` → view-состояние инструментов при восстановлении пустое (`{}`) и в `toolStatesJson` сохраняется `"{}"`; `preservePanelWidth=false` → ширина панели при восстановлении 260 и в `sidebarWidth` сохраняется 260. Отдельной второй системы хранения нет: используются существующие поля сессии/`toolStatesJson` в envelope `editor_layout_json` (SQLite schema v2 без миграции).
- **Поведение `diff.*` (0.9.0):** `defaultViewMode` и `ignoreWhitespace` действуют как значения по умолчанию для новых сравнений, если для Diff нет восстановленного view-состояния (после загрузки настроек и до первого действия пользователя); восстановленные `mode`/`ignoreWhitespace` из сессии имеют приоритет. `showLineNumbers`, `showIntraline`, `syncScroll` применяются к уже открытому Diff сразу. `syncScroll=true` синхронизирует две независимые области прокрутки Side-by-Side; `false` оставляет их независимыми. `autoRefresh` разрешает debounced (350 мс) пересчёт только для источников двух буферов и буфер/диск при изменении документов; Git/дисковые источники и файлы через grants обновляются при активации инструмента, кнопкой «Обновить»/повторным выбором. Метки файлов Diff сохраняются в view-состоянии, содержимое файлов не сохраняется — после перезапуска требуется повторный выбор обоих файлов.
- **Поведение `git.*` (0.9.0):** при `autoRefresh=true` и активном инструменте Git с готовым репозиторием выполняется периодическое **локальное** обновление статуса (`git_status`) с интервалом `refreshIntervalSeconds` (3–3600 с); список веток периодически обновляется только если активна вкладка Branches; сетевые операции при этом никогда не выполняются. `showUntracked=false` скрывает untracked-файлы из групп, счётчиков, действий и выбора. `showBranchDetails=false` скрывает upstream-текст и ahead/behind. `confirmDestructive=false` выполняет discard и удаление ветки сразу без модального подтверждения, но через существующие Git-команды с явной обработкой ошибок. `autoRefreshAfterOperations` управляет дополнительными перезагрузками после commit/переключения ветки/сетевых действий; push/pull/fetch всегда запускаются только по явному действию пользователя. `terminal.confirmStop=true` показывает локализованное модальное подтверждение Stop; при `false` Stop завершает сессию сразу. `terminal.autoResize=false` отключает автоматический fit/`terminal_resize` при изменении окна/панели, но начальный размер при `terminal_open` запрашивается.
- **Поведение `markdown.*` (0.10.0):** `autoRefresh=true` обновляет Markdown Preview после изменений активного буфера с debounce 120 мс; при `false` отображается последний отрендеренный результат со stale-статусом, а ручное обновление выполняется кнопкой Refresh (открытие/переключение документа обновляет preview немедленно). `syncScroll=true` включает приблизительную ratio-синхронизацию прокрутки между редактором (`.cm-scroller`) и телом Preview с guard'ом программной прокрутки (~50 мс); `false` оставляет прокрутку независимой. `fullWidth=true` снимает ограничение ширины контента Preview; `wrapCodeBlocks=true` включает перенос строк в блоках кода (по умолчанию горизонтальная прокрутка). `rawHtml="escape"` (по умолчанию) показывает raw HTML-токены как текст, `"strip"` удаляет их; HTML никогда не исполняется. `openLocalLinksInApp=true` разрешает локальные относительные ссылки workspace-документов (нормализация в пределах корня workspace, открытие через существующий `documents.openWorkspaceFile`); `false` блокирует локальные файловые ссылки с notice. Внешние ссылки `http`/`https`/`mailto` всегда идут через `open_external_link` (строгая проверка схем в backend); якоря `#slug` прокручивают Preview; небезопасные/вне-scope/не-workspace ссылки и внешние/небезопасные изображения блокируются. Изображения локальных workspace-документов загружаются через `cat-asset` (`/workspace/<docId>/<encoded path>`, а также нормализованный `/doc/<docId>/<encoded path>`) в пределах корня workspace; SVG и внешние изображения не загружаются, CSP не менялся (`img-src 'self' data: http://cat-asset.localhost`). Подробности — `SECURITY.md` §7 и `MODULES.md` §8.
- **Поведение Split View (0.9.1):** настройками не управляется. Разделение разрешено только в одиночной области редактора при ≥2 подходящих живых вкладках; при уже разделённой раскладке (row/column, >1 pane) Split Right/Down отключены и повторное разделение запрещено (`splitBlockReason`/`canSplitLayout`; подсказка `menu.view.splitAlreadySplit`). Авто-сворачивание до <2 живых вкладок и bootstrap-нормализация split-сессий сохранены; восстановленная одиночная сессия с ≥2 живыми вкладками допускает разделение. Схема `settings.json` v1 и `schemaVersion` не менялись; новых ключей настроек нет (новый i18n-ключ `menu.view.splitAlreadySplit` — строка UI, не настройка). Проверки 0.9.1 выполнены (2026-12-29): typecheck, `check:versions` 0.9.1, `check:bindings`, cargo metadata/fmt, `cargo test -p cat-core` 103/103 (214.80 с), `cargo check -p cat-desktop`, build, Vitest 32 файла/225 тестов passed (`App.test.tsx` 65/65 + остальные 31 файл 160/160, `--pool=threads`; одиночный `npm run test` с дефолтным worker pool не завершился); не выполнялись `cargo test --workspace`/`cat-desktop`, clippy, `tauri build`, ручной GUI/сетевой smoke.
