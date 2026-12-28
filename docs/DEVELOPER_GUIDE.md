# cat# — Руководство разработчика

Документ для этапа Build; исходного кода пока нет. Архитектурные границы обязательны, пока пользователь явно не изменил Q-01—Q-43.

## 1. Предварительные условия

Windows 10/11 x64, Rust stable (зафиксировать в `rust-toolchain.toml`), Node.js LTS + npm, MSVC build tools, WebView2 Runtime, Tauri CLI 2, для MSI — WiX через Tauri CLI. Git, PowerShell/CMD, formatters — внешние необязательные инструменты.

## 2. Первый этап

1. Создать workspace из двух crate'ов (`crates/cat-core`, `src-tauri`) и Vite/React/TS frontend по PROJECT_STRUCTURE.md.
2. Провести compatibility spike: Tauri 2 ↔ specta/tauri-specta (включая `Channel<InvokeResponseBody>` и raw bytes), CodeMirror-пакеты для всех 19 ID (C#, Go, TOML, YAML), `portable-pty` на Windows 11/10, `rusqlite` bundled, HTTPS-клиент. Зафиксировать версии в lock-файлах.
3. Настроить `build.rs` с `AppManifest::commands` и capability `main.json`; проверить, что без разрешения команда недоступна, а с ним — доступна.
4. Проверить release CSP: `style-src 'self' 'unsafe-inline'` + `dangerousDisableAssetCspModification: ["style-src"]`; CodeMirror/xterm стили работают, inline/remote script блокируется.
5. Только после этого наращивать подсистемы по ROADMAP.md.

## 3. Правила кода

- **Границы:** системные операции — только `cat-core`/`src-tauri`; React не импортирует `@tauri-apps/api` напрямую (только `src/services/`); компоненты не вызывают `invoke`. В `cat-core` нет типов Tauri.
- **Пути:** в командах нет абсолютных путей от renderer (кроме валидируемых полей настроек). Не использовать `std::fs` с путями, полученными из пользовательского ввода/relPath; только `WinFs`/handle-relative операции. Не добавлять canonicalize+starts_with как проверку безопасности. Новые файловые операции обязаны иметь тест на traversal/reparse/TOCTOU-модель.
- **Ошибки:** новые коды добавляются в `ErrorCode` + `errors.ru.ts`/`errors.en.ts`; тест полноты обязателен. Никаких `map_err(|e| e.to_string())` в командах; технические детали — в `tracing`, не в `AppError`.
- **Контракты:** DTO в `cat-core`/`src-tauri` с `specta::Type`/`Serialize`/`Deserialize`; после изменения — `npm run bindings` и `check:bindings`. Не редактировать `src/bindings.ts` вручную.
- **Процессы:** только через `ProcessRunner` (`crates/cat-core/src/process.rs`); без `Command::new("cmd").arg("/c")`, без shell-строк; фиксированные подкоманды/флаги; новые флаги formatters проверяются на реальных версиях и документируются в SECURITY.md. Внешние инструменты запускаются без `.cmd`-шимов, с фиксированным cwd, ограниченными stdout/stderr, timeout/отменой и Job Object kill-on-close; проектные конфиги инструментов не читаются.
- **Потоки:** для высокой пропускной способности — `Channel`, не Tauri events. Новые events допустимы только для редких уведомлений и должны быть в capability/контракте.
- **CSP/capabilities:** не расширять без необходимости; не включать `core:default`, `fs`, `shell`, `http`, `assetProtocol`; не добавлять remote-источники.
- **Документы/данные:** не помещать контент документов в SQLite/логи/бэкапы. Любая новая таблица — миграция + тест; любое новое поле settings — валидация/дефолт/миграция/документация.
- **Q-ограничения:** не добавлять LSP, плагины, Tree-sitter, индексатор, auto-update, auto-retry/rollback, move/dock панелей, multi-root, кастомные темы и т.п. без отдельного согласования. Resize левой боковой панели разрешён обновлением Q-26 (v0.3.1) и должен использовать только переиспользуемый `ResizableSidePanel`/`useResizablePanel`; новые разделы на том же месте подключаются к этому механизму, а не создают собственный.
- **Пиктограммы:** стандартные действия на компактных кнопках (редактор, проводник, поиск, Git, терминал, настройки, сравнение и др.) — общепринятые пиктограммы из единого `src/components/icons.tsx`; названия разделов и пункты меню остаются текстовыми; важные действия могут сочетать текст и иконку; опасные действия остаются понятными. Каждая иконка-кнопка имеет локализованный `aria-label`, подсказку, клавиатурный доступ и видимый focus. Не добавлять несколько библиотек иконок и не заменять текст эмодзи/непонятными символами. Логотип приложения — минималистичный inline SVG `CatLogoIcon` (`currentColor`) в едином наборе; для ресурсов приложения используется тот же силуэт (`src-tauri/icons/{icon.svg,icon.png,icon.ico}`), без растровых вставок в UI и без внешних icon-пакетов.
- **Единственное место действия:** у команды один обработчик и один основной видимый элемент управления. Отдельной панели инструментов нет (удалена в v0.3.3): действия редактора — пункты меню «Файл» (New File, Open File…, Save, Save As…, Reload, Close document), видимость панелей — `menuitemcheckbox` меню «Вид» с реальным show/hide, в «Справка» — About и существующая версия. Не дублировать эти команды кнопками в заголовках/пустых состояниях; `FileTree` сохраняет собственную группу иконок для операций с workspace. В заголовке документа имя показывается один раз, путь — только каталог без повтора имени (`documentDirectoryHint`).
- **Подсказки:** стандартные кнопки используют единый `TooltipProvider`/`useTooltip` (`src/components/Tooltip.tsx`) с одной задержкой `TOOLTIP_DELAY_MS` и одним общим таймером; не создавать локальные таймеры/настройки задержки в компонентах. Подсказка доступна с клавиатуры (focus), скрывается при уходе/blur/mousedown/Escape/scroll/resize, не оставляет устаревший текст при быстром перемещении и связывается через `aria-describedby`. Вне провайдера допустим fallback на нативный `title`.
- **Редактор и вкладки (Stage 4):** раскладка — чистая модель `src/features/editor/layout.ts` (панели-области в дереве split без лимита 2; вкладки упорядочены, один `docId` — одна вкладка). CodeMirror-контроллеры живут в `EditorViewPool` по одному на вкладку и не пересоздаются при переключении/переносе между областями; закрытие вкладки освобождает контроллер. Языки добавляются только через `languages.ts` (ID, расширения, lazy loader, i18n label, тесты); ручной override — `languageOverride` вкладки. Завершённость/настройки редактора переконфигурируют Compartments, а не пересоздают состояние. Новые команды редактора (split, find/replace, format) остаются в меню и общих обработчиках, без дублирующих панелей инструментов. Completion — только встроенный `completion.ts` (без LSP/Tree-sitter).
- **Сессия и черновики (Stage 5):** `DocumentsProvider` — единственный владелец фронтенд-сессии (layout/вкладки/dirty/панели/sidebar width/автосохранение); `sessionLayout.ts` строит канонический снимок без путей/контента, `DraftJournal` сериализует операции черновика на документ и не отправляет патчи до подтверждённого `draft_begin`. Не хранить текст документов/черновиков в SQLite, сторе или логах; новые поля `settings.json` требуют валидации/дефолта/миграции/документации (текущая схема остаётся v1); новые поля состояния сессии — через SQLite-миграцию `vN→vN+1` и тест миграции. При добавлении команд сессии обновлять `session.rs` DTO, `commands/session.rs`, `build.rs`, capability и `src/bindings.ts`.
- **Выпадающие меню/поповеры:** использовать переиспользуемый `useAnchoredPosition`/`computeAnchoredPosition` (`src/components/AnchoredPopup.tsx`): позиционирование относительно триггера, переворот вверх/сдвиг влево/удержание в границах окна, пересчёт при resize; закрытие по Escape/клику вне и клавиатурная навигация обязательны. Не создавать отдельную систему позиционирования для каждого меню.

## 4. Как добавить язык

1. Добавить запись в языковой реестр (MODULES.md): ID, расширения, label-ключ RU/EN, lazy loader, completion provider (если есть).
2. Убедиться, что группа Q-07 не размывается; обновить таблицу в MODULES.md/Q_COMPLIANCE.md при изменении состава.
3. Для отсутствующего официального пакета — StreamLanguage; не тянуть Tree-sitter/LSP.
4. Тесты: определение по расширению, ручной override, загрузка, подсветка (smoke), отсутствие падения для пустого/большого файла.

## 5. Как добавить команду

1. DTO + сервис в `cat-core` (без Tauri) + unit/integration тест.
2. Тонкая `#[tauri::command] async fn` в `src-tauri/commands`, возврат `Result<_, AppError>`; валидация ID/входа.
3. Добавить в `AppManifest::commands`, capability `allow-<command>`, `bindings` регистрацию.
4. `npm run bindings`, обёртка в `src/services`, тест IPC (разрешена/запрещена), запись в IPC_CONTRACTS.md.

## 6. Как добавить/изменить formatter

1. Только по решению пользователя (Q-23); проверить реальный `--help` установленной версии.
2. Отдельный профиль аргументов, без общих «универсальных» флагов; изоляция проектного конфига; stdin→stdout; лимиты/таймаут/отмена.
3. Тест аргументов на fake executable, тест ошибок/лимитов; обновить SECURITY.md и CONFIGURATION.md (если меняются настройки).

## 7. Работа с документацией

- Документы в `docs/` — единый согласованный комплект. Изменение контракта/схемы/команды требует синхронного обновления IPC_CONTRACTS, DATABASE/CONFIGURATION, MODULES, SECURITY, TESTING, ROADMAP/RISK_REGISTER и Q_COMPLIANCE (если затрагиваются Q).
- Открытые вопросы из AUDIT_REPORT.md не «решать молча»: временное поведение явно помечается в CONFIGURATION/ARCHITECTURE.
- Не заявлять, что документ/функция реализованы, пока кода нет.
- Версионирование — по `BUILD_AND_RELEASE.md` §6: Pre-release `v0.{stage}.{hotfix}` (semver в метаданных без `v`); версия этапа устанавливается только после его завершения и проверки; переход на `v1.0.0` — только после Stage 15 и отдельного утверждения. Синхронно обновляются `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json` и `npm run check:versions`.

## 8. Локальные команды (после появления каркаса)

`npm run tauri dev` · `npm run build` · `npm run bindings` · `npm run check:bindings` · `npm run check:versions` · `npm run test` (Vitest) · `cargo test` · `npm run tauri build` · `npm run verify` · `npm run verify-build` · `--self-test --report <path>`.

## 9. Безопасность при разработке

- Не запускать неизвестные проектные Git hooks/formatters/скрипты при тестировании на реальных репозиториях; тестовые репозитории — только временные.
- Не добавлять сбор credentials, сетевые запросы кроме update check, телеметрию.
- Не коммитить `drafts/`, `app.db`, `logs/`, `dist/`; проверить `.gitignore` на этапе 1.
