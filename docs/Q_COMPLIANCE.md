# cat# — Соответствие Q-01—Q-43

Статус: решения Q-01—Q-43 — **APPROVED**; их смысл не изменён. Уточнения, разрешённые пользователем: Q-26 (v0.3.1 — изменяемая ширина левой боковой панели), Q-21 (v0.5.2 — вертикальные вкладки удалены, legacy-поле `tabs.vertical` игнорируется), Q-06 (приведение формулировки к v0.5.2 — единая синяя палитра, прямые углы без `border-radius`).

Для каждого Q используются **два независимых показателя**:

- **Архитектура:** соответствует / не соответствует — отражено ли решение в проектных документах и не противоречат ли ему архитектурные границы.
- **Реализация:** готово / частично реализовано / запланировано с указанием Stage / не требуется — фактическое состояние кода на v0.6.0 (Stage 1–6; Stage 7 не начат).

Текущий код: Stage 1–6 + hotfix v0.3.1–v0.3.3/v0.4.1/v0.5.1/v0.5.2 (версия метаданных обновлена до `0.6.0`). Состояние проверок и ограничения — в `PROGRESS.md`; проверки Stage 6 выполнены (Rust `cat-core` 82/82, целевые Vitest 86/86, typecheck, build, fmt, `cargo check -p cat-desktop`), полный прогон всех тестов/clippy/tauri build/runtime smoke не выполнялся (см. `TESTING.md`).

| Q | Решение (кратко) | Архитектура | Реализация | Подтверждение / примечание |
|---|---|---|---|---|
| Q-01 | Универсальный редактор + минималистичная IDE | Соответствует | Частично реализовано: Stage 1–6; подсистемы Stage 7–15 запланированы | `ARCHITECTURE.md`; `README.md`; `PROGRESS.md` |
| Q-02 | Windows 10/11 | Соответствует | Готово (Stage 1–3) | `winfs.rs`, `Cargo.toml` (`targets` x86_64-pc-windows-msvc); `ROADMAP.md` |
| Q-03 | Rust + Tauri + React + TS + CM6 + CSS | Соответствует | Готово (Stage 1) | `Cargo.toml`; `package.json`; `PROGRESS.md:643-656` |
| Q-04 | Файлы без проекта и папки/проекты | Соответствует | Готово (Stage 3) | Workspace, external grants, untitled: `files.rs`, `commands/files.rs` |
| Q-05 | Классическая компоновка | Соответствует | Готово (Stage 2–4) | `AppShell.tsx`, `MenuBar.tsx`, `FileTree.tsx`, `StatusBar.tsx`; нижняя панель терминала — placeholder до Stage 7 |
| Q-06 | Гибрид Win10/Kate/минимализм | Соответствует (уточнение v0.5.2: CSS-токены, Segoe UI, единая синяя палитра, прямые углы без `border-radius`) | Готово (v0.5.2) | `tokens.css` (`--color-accent*`, без `--radius-*`), CSS/CM без `border-radius`; `ROADMAP.md:7` |
| Q-07 | 16 языковых групп → 19 внутренних ID | Соответствует | Готово (Stage 4) | `src/features/editor/languages.ts` (19 ID; `.c/.h`→c, `.hpp`→cpp); `MODULES.md` §1 |
| Q-08 | 12 функций редактора | Соответствует | Частично реализовано: редактор, подсветка, completion, поиск/замена в документе, форматирование, split, undo/redo — Stage 4/v0.5.1; поиск по проекту — реализован в Stage 6; Diff — Stage 9; Markdown preview — Stage 10 | `ROADMAP.md:30,32,35,36`; `PROGRESS.md` (Stage 6) |
| Q-09 | Контекстное автодополнение без LSP | Соответствует | Готово (Stage 4) | `completion.ts`; `completion.test.ts`; LSP отсутствует |
| Q-10 | Простой терминал PS/CMD | Соответствует | Запланировано — Stage 7 | `ROADMAP.md:33`; `IPC_CONTRACTS.md` Terminal; `AppShell.tsx:198-207` — только placeholder |
| Q-11 | Дерево файлов и базовые операции | Соответствует | Готово (Stage 3) | `FileTree.tsx`, `workspace_*`; тесты `files.rs`/`FileTree.test.tsx` |
| Q-12 | Light/dark/system | Соответствует | Частично реализовано: CSS-токены и тема CM готовы (Stage 2/4); тема xterm — Stage 7 | `tokens.css`, `useResolvedTheme.ts`, `theme.test.ts` |
| Q-13 | Без плагинов v1 | Соответствует | Не требуется (plugin API/каталог плагинов отсутствуют, ограничение соблюдено) | `ARCHITECTURE.md`; `PROJECT_STRUCTURE.md` |
| Q-14 | Расширенная Git-интеграция | Соответствует | Запланировано — Stage 8 | `ROADMAP.md:34`; `MODULES.md` §3; `IPC_CONTRACTS.md` Git; в коде только поле `git.executablePath` |
| Q-15 | Без LSP | Соответствует | Не требуется (LSP-клиент/серверы отсутствуют, ограничение соблюдено) | `ARCHITECTURE.md`; `completion.ts` |
| Q-16 | Расширенные настройки | Соответствует | Частично реализовано: схема и UI-поля Stage 5; `terminal.*`/`git.*` применяются на Stage 7/8; keybindings не реализованы (этап не назначен); `tabs.vertical` — legacy, игнорируется (Q-21) | `CONFIGURATION.md`; `settings.rs`; `SettingsModal.tsx` |
| Q-17 | Ручное сохранение + автосохранение | Соответствует | Готово (Stage 5); значение по умолчанию `autosave.enabled=false` — открытый вопрос D-01 | `CONFIGURATION.md` §1/§6; `DocumentsProvider`; `RISK_REGISTER.md` D-01 |
| Q-18 | Полное восстановление сессии | Соответствует | Готово (Stage 5) | `session.rs`, `db.rs` schema v2, `DocumentsProvider`; `PROGRESS.md` Stage 5 |
| Q-19 | Расширенный поиск | Соответствует | Готово (Stage 4/v0.5.1 + Stage 6): поиск/замена в документе (regex/case/whole-word) — модальное окно v0.5.1; поиск по проекту (literal/regex, case, расширения, отмена per-SearchId, skipped/truncated, подсветка нескольких совпадений, переход в редактор) — Stage 6 | `FindReplaceModal.tsx`, `features/search/ProjectSearchModal.tsx`, `crates/cat-core/src/search.rs`; `IPC_CONTRACTS.md` Search; `PROGRESS.md` Stage 6 |
| Q-20 | Файловый менеджер | Соответствует | Готово (Stage 3) | Одно дерево, create/rename/copy/move/delete/open/refresh; `FileTree.tsx` |
| Q-21 | Вкладки (обновление v0.5.2: только горизонтальные) | Соответствует (обновление разрешено пользователем в v0.5.2) | Готово | Горизонтальные вкладки, drag-reorder, закрытие; вертикальные удалены, `tabs.vertical` игнорируется: `EditorWorkspace.tsx`, `PROGRESS.md` v0.5.2 |
| Q-22 | Настройка основных hotkeys | Соответствует (проектная модель) | Частично реализовано: только хранение `keybindings` в схеме и проверка непустоты; commandId-whitelist, chord-парсинг/нормализация, конфликты и применение не реализованы; этап в ROADMAP не назначен | `settings.rs:237-244`; `CONFIGURATION.md` §2; нерешённый вопрос этапа — в итоговом отчёте |
| Q-23 | Внешние formatters | Соответствует | Готово (Stage 4): rustfmt — runtime smoke; black/prettier — fake-executable тесты; проектные конфиги не читаются | `formatters.rs`, `process.rs`, `format_document`; `PROGRESS.md:294,312` |
| Q-24 | Двухпанельный Diff | Соответствует | Запланировано — Stage 9 (есть backend-заготовки `documents_pick_for_compare`/`grant_read_text`) | `ROADMAP.md:35`; `MODULES.md` §9; `@codemirror/merge` ещё не добавлен |
| Q-25 | Markdown | Соответствует | Частично реализовано: подсветка Markdown и `cat-asset` есть; preview/GFM/sanitize/переключение — Stage 10 | `languages.ts`; `src-tauri/src/lib.rs` (`cat-asset`); `ROADMAP.md:36` |
| Q-26 | Фиксированные панели; ширина левой боковой панели изменяется (обновлено v0.3.1) | Соответствует (обновление разрешено пользователем для v0.3.1) | Готово | `SidePanel.tsx` (`ResizableSidePanel`/`useResizablePanel`), SQLite `ui_state.sidebar_width`; панели не перемещаются/не докируются |
| Q-27 | Стандартные уведомления | Соответствует | Готово (Stage 2) | `Toast.tsx`, `Modal.tsx`; без центра/истории |
| Q-28 | Локальные настройки + backup/import/export | Соответствует | Частично реализовано: `settings.json` v1, импорт/экспорт JSON, сброс/замена модели — Stage 5; `.catbackup` backup/restore — Stage 12 | `settings.rs`, `commands/settings.rs`, `SettingsModal.tsx`; `ROADMAP.md:38` |
| Q-29 | Проверка и предложение обновления | Соответствует | Запланировано — Stage 12 | `ROADMAP.md:38`; `ERROR_HANDLING.md` §6; `IPC_CONTRACTS.md` `check_update`; команда отсутствует |
| Q-30 | Практичная безопасность | Соответствует | Частично реализовано: WinFs/path/CSP/capabilities/ProcessRunner/formatters allowlist — Stage 1–4; защита Git — Stage 8, терминала — Stage 7, Markdown — Stage 10 | `SECURITY.md`; `winfs.rs`, `tauri.conf.json`, `capabilities/main.json`, `process.rs` |
| Q-31 | Большие файлы без partial loading | Соответствует | Готово (Stage 3–4) | `winfs.rs:46-48` (4/32 МиБ), lightweight-профиль редактора, `formatters.rs` |
| Q-32 | Базовое локальное логирование | Соответствует | Запланировано — Stage 12 | `ERROR_HANDLING.md` §4; `ROADMAP.md:38`; в Stage 1–5 нет subscriber/`logs/cat.log`/`open_log_file`/`log_frontend` |
| Q-33 | Практичная производительность | Соответствует | Частично реализовано: ленивые языки/debounce/лимиты есть; Stage 13 (оптимизация) не начат | `PROGRESS.md:313,634,704`; `ROADMAP.md:39` |
| Q-34 | MSI + portable + версия + автоматизация + проверка | Соответствует | Частично реализовано: версия/`check:versions` (3 источника), иконки v0.3.3, debug build/smoke Stage 5; MSI/portable/verify-build/self-test — Stage 15 | `BUILD_AND_RELEASE.md`; `scripts/check-versions.mjs`; `ROADMAP.md:41`; CI/CD и авто-публикация не предусмотрены |
| Q-35 | Базовая комплексная стратегия тестов | Соответствует | Частично реализовано: тесты/framework Stage 1–6 и стратегия в TESTING; проверки Stage 6 выполнены (82/82 Rust `cat-core`, 86/86 целевых Vitest), полный прогон всех тестов/clippy/tauri build/runtime smoke не выполнен; сводное тестирование — Stage 14 | `TESTING.md`; `PROGRESS.md` (Stage 6) |
| Q-36 | Прагматичная модульная архитектура | Соответствует | Готово (Stage 1–6): 2 crate, тонкий IPC; будущие модули Stage 7–15 не созданы (Planned) | `Cargo.toml`; `PROJECT_STRUCTURE.md`; `ARCHITECTURE.md` |
| Q-37 | SQLite + JSON | Соответствует | Готово (Stage 2/5): SQLite v2, `settings.json` v1, черновики в файлах; `.catbackup`/update manifest — Stage 12 | `db.rs`, `settings.rs`, `session.rs`, `DATABASE.md` |
| Q-38 | Централизованные ошибки | Соответствует | Частично реализовано: `AppError`/`ErrorCode` (52 кода Stage 1–6, включая `SEARCH_INVALID_REGEX`/`SEARCH_NOT_FOUND`/`SEARCH_IO`), RU/EN-каталоги, UI-маппинг; техническое логирование — Stage 12; коды будущих подсистем — Stage 7–12 | `error.rs`; `src/i18n/en.ts`/`ru.ts`; `ERROR_HANDLING.md` |
| Q-39 | Полная техническая документация | Соответствует | Готово: комплект 17 документов актуализирован по итогам AUD-01–AUD-20; обновляется вместе с этапами | `README.md`; `docs/`; `PROGRESS.md` |
| Q-40 | RU/EN полная локализация | Соответствует (исключение — системные диалоги Windows и GCM, D-06) | Частично реализовано: текущие app-owned строки/ошибки локализованы и паритетны; финальная вычитка и строки будущих этапов — Stage 11 | `src/i18n/*`, `i18n.test.ts`; `RISK_REGISTER.md` D-06; `ROADMAP.md:37` |
| Q-41 | Полное сохранение UI-состояния | Соответствует | Готово (Stage 5) | SQLite `ui_state`/`session_tabs`/`documents`/`workspace_state`; `db.rs`, `session.rs`, `sessionLayout.ts` |
| Q-42 | Только ручное резервное копирование | Соответствует | Запланировано — Stage 12 | `ROADMAP.md:38`; `CONFIGURATION.md` §5; `DATABASE.md` §2.3–2.4; в коде отсутствует |
| Q-43 | Базовая диагностика | Соответствует | Запланировано — Stage 12 | `ROADMAP.md:38`; `ERROR_HANDLING.md` §5; `run_diagnostics` отсутствует |

## Не включено (подтверждение отсутствия)

LSP; Tree-sitter; система плагинов/plugin API; индексатор и FTS; история поиска/сохранённые запросы; multi-root; избранное; move/dock панелей и resize панелей вне универсального механизма левой боковой панели Q-26 (обновление v0.3.1); несколько окон; форматирование при сохранении/выделения; per-language настройки formatters; merge-UI/применение hunks; live-preview/TOC/диаграммы/экспорт Markdown; профили настроек и импорт схем клавиш; авто-обновление/установка/rollback; автоматическое резервное копирование; crash-report/телеметрия; мониторинг ресурсов; обязательные E2E/perf/load/security automation; собственное хранилище Git credentials; обязательные CI/CD и автоматическая публикация.

## Технические решения в рамках свободы Q (не являются новыми функциями)

Два crate'а; handle-based WinFs; opaque ID; журнал черновиков; `Channel` для потоков; `@codemirror/merge`; StreamLanguage вместо Tree-sitter; MSI как Windows Installer; лимиты больших файлов; 19 внутренних ID языков; split-дерево panes; `cat-asset` для локальных растровых изображений Markdown; блокировка внешних изображений CSP.

## Примечания по реализованным этапам

- **Stage 4 (2026-12-27):** реализованы вкладки и произвольное split-дерево panes, независимые CodeMirror-контроллеры с undo/redo, 19 языковых ID с ленивой подсветкой, completion без LSP, поиск/замена в документе (в v0.5.1 заменён модальным окном `FindReplaceModal`), внешние форматтеры через `ProcessRunner`. Persist-сессия/черновики (Stage 5), поиск по проекту (Stage 6), Diff (Stage 9), Markdown preview (Stage 10) не начинали. Вертикальные вкладки, временно добавленные в Stage 4, удалены в v0.5.2.
- **Stage 5 (2026-12-28):** реализованы `settings.json` v1, SQLite schema v2, persist-сессия, журнал черновиков, автосохранение и flush/checkpoint при закрытии. Поиск по проекту (Stage 6), терминал (Stage 7), Git (Stage 8), Diff (Stage 9), Markdown preview (Stage 10), backup/restore `.catbackup` и diagnostics (Stage 12) не начинали.
- **Hotfix v0.5.1 (2026-12-28):** закрытие пустых вкладок, адаптивная сетка Проводника, модальное «Найти и заменить» в документе (Q-19), `ratio` split-панелей; без новой SQLite-схемы и без Stage 6.
- **Hotfix v0.5.2 (2026-12-28):** кнопка закрытия пустой вкладки в области редактора; горизонтальные разделы окна настроек с переносом темы/языка из меню «Вид» (Q-12/Q-40); единая синяя палитра, прямые углы без `border-radius` (Q-06); удаление вертикальных вкладок (обновление Q-21; legacy `tabs.vertical` игнорируется); SQLite-схема и Stage 6 не затронуты.
- **Stage 6 (2026-12-28):** реализован поиск по проекту (Q-19/Q-08): `SearchService` в `crates/cat-core/src/search.rs` (параллельный обход `ignore::WalkBuilder::build_parallel` без семантических фильтров, пропуск `.git`/reparse/бинарных/>4 МиБ, handle-relative чтение `winfs::read_text_limited`, отмена per-`SearchId`, батчи ≤50, лимит 1000 диапазонов, `skippedFiles`/`truncated`), команды `search_project`/`search_cancel`, DTO `SearchId`/`SearchMatch`/`SearchRange` (UTF-16 code units), модальное окно `ProjectSearchModal` с RU/EN, перехода в редактор (`revealRange`) и предупреждениями; 8 Rust-тестов и 11 frontend-тестов (включая интеграционный в `App.test.tsx`). Проверки Stage 6 выполнены; полный прогон всех тестов/clippy/tauri build/runtime smoke — за рамками этого прогона; Stage 7 не начат. SQLite-схема и `settings.json` не менялись.
