# cat# — Конфигурация (`settings.json`) и резервное копирование

## 1. Расположение и формат

`%LOCALAPPDATA%\com.catsharp.desktop\settings.json` (через `app_local_data_dir()`), UTF-8 без BOM. Единственный владелец — `cat-core/settings`; frontend читает/меняет через `get_settings`/`set_settings`/импорт. На этапе 2 реализована полная схема v1 ниже; UI меняет `interface.theme` и `interface.language` в модальном окне «Файл → Настройки…» (с hotfix v0.5.2 — горизонтальные разделы Language, Appearance, Editor, Session & Recovery, Terminal, Git; тема и язык перенесены из меню «Вид» в настройки), а также `editor.*`, `terminal.*`, `git.*`; пункты импорта/экспорта остаются в меню и окне. Поле `tabs.vertical` оставлено в схеме только как legacy-совместимость для старых файлов и игнорируется UI (вкладки всегда горизонтальные, hotfix v0.5.2). Остальные поля сохраняются и используются редактором (`editor.fontSize/tabSize/insertSpaces/wordWrap/lineNumbers/activeLine/autoIndent/bracketMatching/completion.enabled/delayMs`). Схема настроек v1 не менялась.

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
  "terminal": { "shell": "powershell", "workingDirectory": null },
  "git": { "executablePath": null },
  "keybindings": {}
}
```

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
| `terminal.workingDirectory` | непустая строка ≤ 1024 символов \| null | null → workspace или домашний каталог; существование/тип каталога проверяются при открытии терминала (этап 7) |
| `git.executablePath` | непустая строка ≤ 1024 символов \| null | null → `git` из PATH; абсолютный путь и `.exe` проверяются при работе с Git (этап 8) |
| `keybindings` | объект `commandId → chord` | Переопределения основных команд (Q-22) |

Панели, дерево, вкладки, split-дерево, активные вкладки и геометрия окна — не настройки, а состояние сессии в SQLite (Q-41). Ширина левой боковой панели (hotfix v0.3.1) также не входит в `settings.json`; с Stage 5 она персистентно сохраняется в SQLite `ui_state.sidebar_width` вместе с видимостью панелей, активной областью и раскладкой.

## 2. Горячие клавиши

- Базовый набор `commandId` (основные команды): `file.new`, `file.open`, `file.save`, `file.saveAs`, `file.closeTab`, `app.closeWindow`, `edit.undo`, `edit.redo`, `edit.find`, `edit.replace`, `edit.formatDocument`, `view.commandPalette`? — нет, палитра команд не утверждена; только реально существующие команды: `view.toggleSidebar`, `view.toggleTerminal`, `view.splitRight`, `view.splitDown`, `view.closePane`, `search.project`, `git.status`, `terminal.focus`, `markdown.togglePreview`, `diff.compareFiles`, `help.checkUpdates`, `help.diagnostics`.
- Chord-строка: модификаторы `Ctrl`, `Alt`, `Shift`, `Win` + клавиша; парсится и нормализуется в backend/frontend по единым правилам. Неизвестный `commandId`, невалидный chord, дубликат в одном scope → `SETTINGS_INVALID`.
- Импорт/экспорт схем, полное переназначение всех команд и профили не входят (Q-22).

## 3. Валидация, совместимость, повреждение

- Файл > 1 МиБ, невалидный JSON, неизвестные поля, неверные типы/диапазоны/chord'ы → `SETTINGS_INVALID`/`SETTINGS_SCHEMA_UNSUPPORTED`. `schemaVersion` отсутствует → считается v1 только при точном совпадении структуры; иначе ошибка.
- **Повреждённый `settings.json` при старте:** файл не перезаписывается. Backend загружает дефолты в память, помечает состояние `settingsError`, `bootstrap` возвращает `settingsError` и `settingsPath`; UI показывает модальный диалог с путём к файлу и указанием на лог. Сохранение настроек из UI (или импорт) в этом состоянии заменяет файл только после явного действия пользователя; оригинал остаётся на диске до этого момента.
- **`schemaVersion > CURRENT`:** файл не изменяется; ограниченный режим с дефолтами, запись настроек запрещена до обновления приложения/решения пользователя (`SETTINGS_SCHEMA_UNSUPPORTED`; `set_settings`/`import_settings` проверяют существующий файл).
- **Старая версия:** миграции `vN→vN+1` в памяти, затем валидация; запись в новом формате атомарна (temp в том же каталоге → replace). Реализация Stage 5: отсутствующий `schemaVersion` или `schemaVersion: 0` принимается как v1 только при точном совпадении структуры (strict `deny_unknown_fields` + validate), иначе `SETTINGS_INVALID`; миграция выполняется в памяти. При ошибке миграции действует поведение повреждённого файла.
- Запись: уникальный temp-файл в том же каталоге + `FlushFileBuffers` (`sync_all`) + атомарная замена; ошибка → `SETTINGS_IO`, старый файл цел. Размер файла/импорта ограничен 1 МиБ.
- Изменения применяются сразу: тема/язык/редактор/терминал/Git-настройки — реактивно после Save в окне настроек (состояние обновляется оптимистично до завершения записи файла; `useResolvedTheme`/i18n применяют тему и язык без перезапуска); `keybindings` пересобирают keymap CodeMirror и window listener; автозагрузка/интервал автосохранения перезапускают таймер.

## 4. Импорт/экспорт JSON (Q-28)

- `export_settings()`: нативный save-диалог; экспортируется текущая валидная модель `settings.json` (красивый JSON, temp+sync+replace). Возвращает выбранный путь или `None` при отмене; при повреждённом/будущем рабочем файле возвращает ошибку, не подменяя его дефолтами.
- `import_settings()`: нативный open-диалог; файл читается с лимитом 1 МиБ, валидируется/мигрируется как `settings.json`. Успех → атомарная замена рабочих настроек целиком (**без слияния**) и применение в UI; ошибка → настройки не меняются. Профилей нет.
- Экспорт не включает сессии, БД, ключи, черновики, документы.

## 5. Ручное резервное копирование (Q-42)

- **Создать копию** (`select_backup` не нужен; команда создания — `create_backup` в backup.rs, пункт меню «Создать резервную копию…»): сохраняет `.catbackup` (manifest + `settings.json` + согласованный SQLite snapshot). Формат и алгоритм — DATABASE.md §2.3.
- **Восстановить** (`select_backup` → `apply_backup` → `restart_app`, затем применение при старте): заменяет настройки и служебную БД; staging/предыдущие файлы сохраняются.
- **Явно не входят:** пользовательские документы, несохранённые черновики, логи, проекты. В диалогах и документации это формулируется прямо: «Резервная копия настроек и служебных данных cat# (без документов)». Резервирование документов пользователь выполняет самостоятельно.
- Автоматического/планового копирования, нескольких профилей и ротации backup-файлов нет.

## 6. Взаимодействие с другими разделами

- Сохранение документа и черновики не зависят от `autosave.enabled`: ручное сохранение доступно всегда, журнал черновиков ведётся для dirty-документов всегда (это механизм восстановления Q-18, а не автосохранение в файл).
- Автосохранение (при включении) пишет только документы с путём, только если штамп не изменился; untitled остаётся в черновике; конфликт приостанавливает автосохранение этого документа до решения пользователя. Реализация Stage 5: таймер в `DocumentsProvider` использует `editor.autosave.enabled/intervalSeconds` (минимум 5 с), пропускает untitled/read-only/файлы без штампа и документы с активной конфликтной паузой; при `DOCUMENT_CHANGED_ON_DISK` показывает локализованное предупреждение и не повторяет автосохранение до ручного сохранения/перечитывания. Успешное автосохранение не показывает toast.
