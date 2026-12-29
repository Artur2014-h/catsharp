# cat#

Лёгкий универсальный текстовый редактор с возможностями минималистичной IDE для Windows 10/11.
Стек: Rust · Tauri 2 · React + TypeScript · CodeMirror 6 · SQLite + JSON · CSS.

> **Статус репозитория:** архитектурная документация и реализация Stage 1–9 + hotfix v0.3.1–v0.3.3/v0.4.1/v0.5.1/v0.5.2 + доработки 0.9.0 + исправление Split View 0.9.1. Stage 1–7: подготовка проекта, базовое окно и интерфейс, WinFs и файловая подсистема, редактор документов, настройки и сессии, поиск по проекту, встроенный терминал. **Stage 8–9 «Tool Views + Git + Diff» реализован 2026-12-29, версия 0.9.1 включает доработки Stage 8–9+ (0.9.0) и исправление Split View (0.9.1):** вертикальная панель инструментов слева (Explorer, Search, Terminal, Git, Diff, Outline-заглушка) — единственное переключение инструментов — и единая область выбранного инструмента с сохранением состояния при переключении и в сессии (`activeTool`/`toolStatesJson` в существующем envelope `editor_layout_json`, SQLite schema v2 без миграции; настройки `toolViews`); Git Tool View (probe/version/executable, repo root включая выше workspace, status с ветками/ahead-behind/staged/unstaged/untracked/conflicted/renames, stage/unstage/discard с настраиваемым подтверждением, commit, ветки create/switch/delete, remotes, fetch/pull/push только по явному действию, history с пагинацией, diff-источники, ошибки/конфликты без merge UI, таймауты/отмена, безопасный `ProcessRunner` без shell, настройки `git` — локальное периодическое обновление без сети); Diff Tool View (read-only Side-by-Side/Unified, intraline-подсветка, номера строк, синхронизируемая прокрутка двух независимых панелей, навигация по изменениям, переход к строке, «Игнорировать пробелы», лимиты 2 МиБ с подтверждением/32 МиБ/50 000 строк, бинарные/пустые/ошибочные состояния; источники: независимый выбор File A/File B через `documents_pick_single_file` с Choose/Change/Clear, Swap A/B, Reset comparison, авто-сравнением и предупреждением о совпадении файла, два буфера, буфер/диск, Git working/staged/head/commit/два коммита; интеграция Git↔Diff; настройки `diff`); адаптивный заголовок терминала и настройки `terminal.autoResize/showShell/showCwd/confirmStop`; защита Split View (с 0.9.1: разделение разрешено только в одиночной области при ≥2 живых вкладках; если редактор уже разделён горизонтально/вертикально — Split Right/Down отключены и повторное разделение запрещено независимо от числа вкладок; авто-сворачивание и нормализация при bootstrap сохранены); изменения меню (в «Вид» нет списка инструментов, в «Правка» нет «Поиск по проекту…»); схема `settings.json` осталась v1 (аддитивные `toolViews`/`diff` и поля `terminal`/`git`, `fill_v1_defaults`). **0.9.1:** версия метаданных обновлена до `0.9.1`; правило Split View уточнено (`splitBlockReason`/`canSplitLayout`, запрет повторного разделения, новый ключ `menu.view.splitAlreadySplit`); **проверки 0.9.1 выполнены (2026-12-29):** `npm run typecheck` — OK; `npm run check:versions` — `versions match: 0.9.1`; `npm run check:bindings` — bindings are up to date; `cargo metadata --locked --offline --no-deps` — OK (`cat-core`/`cat-desktop` 0.9.1); `cargo fmt --all -- --check` — OK; `cargo test -p cat-core --offline` — **103 passed, 0 failed** (214.80 с); `cargo check -p cat-desktop --offline` — OK; `npm run build` — OK; Vitest — **32 файла / 225 тестов passed** (`App.test.tsx` **65/65** + остальные 31 файл **160/160**, `--pool=threads`). **Оговорка о runner'е:** одиночный `npm run test` с дефолтным worker pool не завершился; один ранний полный прогон App дал временные worker/load-флаки (5 timeout-type ошибок), чистый перезапуск прошёл 65/65; все 32 файла прошли явными группами с `--pool=threads`. **Не выполнялись:** `cargo test --workspace`, `cargo test -p cat-desktop` (3 существующих теста), `cargo clippy`, `tauri build`, ручной GUI/сетевой smoke (реальный Git push/pull/fetch/GCM, hooks, визуальный Diff, терминал, ручные проверки Split View/модальных окон/меню). **Исторические проверки доработок 0.9.0 выполнены (10:00–10:40, 2026-12-29):** `npm run typecheck` — OK; `npm run check:versions` — `versions match: 0.9.0`; `npm run check:bindings` — bindings are up to date; `cargo metadata --locked --offline --no-deps` — OK (`cat-core`/`cat-desktop` 0.9.0); `cargo fmt --all -- --check` — OK; `cargo test -p cat-core --offline` — **103 passed, 0 failed**; `cargo check -p cat-desktop --offline` — OK; `npm run build` — OK; Vitest — **31 файл / 222 теста passed** (`App.test.tsx` 64/64 + остальные 30 файлов 158/158, `--pool=threads`). **Не выполнялись в прогоне 0.9.0:** `cargo test --workspace`/`cargo test -p cat-desktop` (3 существующих теста), `cargo clippy`, `tauri build`, ручной GUI/сетевой smoke (реальный push/pull/GCM, hooks, визуальный Diff, терминал PowerShell/Unicode и ручные проверки меню/модальных окон/Split View). Одиночный `npm run test` с дефолтным forks-pool не завершился (ранее — таймаут 600 с; на загруженной машине forks-worker падал на старте), поэтому все файлы прогнаны группами с `--pool=threads`. Исторические автопроверки Stage 8–9 (до доработок 0.9.0): `cargo test -p cat-core --offline` 102/102, typecheck/build/check:versions (`0.7.0`)/check:bindings/fmt/`cargo check -p cat-desktop`, Vitest 31 файл/205 тестов (тремя группами; включая `App.test.tsx` 59/59); ручной GUI/сетевой smoke не выполнялся; полный одиночный `npm run test` с дефолтными воркерами не уложился в 600 с (таймаут машины).
> Текущая версия: **v0.9.1** (Pre-release; Stage 8–9 «Tool Views + Git + Diff», доработки 0.9.0 и исправление Split View 0.9.1; версия обновлена с `0.7.0` до `0.9.0`, затем до `0.9.1`, релиза `0.8.0` не было). История: v0.9.0 — Stage 8–9+ и доработки 0.9.0; v0.7.0 — Stage 7 «Терминал» (встроенный xterm/ConPTY-терминал с PowerShell/CMD, потоковым выводом, resize, завершением дерева процессов, настройками shell/cwd и панелью show/hide); v0.6.0 — Stage 6 «Поиск по проекту» (`search_project`/`search_cancel`, `Channel<SearchEvent>`, модальное окно результатов; с Stage 8–9 Search — инструмент Tool Views, модальная обёртка сохранена); v0.5.2 — hotfix (пустая вкладка, горизонтальные разделы настроек, синий стиль без скруглений, удаление вертикальных вкладок); Stage 5 — `settings.json` v1, SQLite schema v2, сессия/черновики, автосохранение. Следующий по Roadmap — Stage 10 «Markdown» (не начат). Утверждённые продуктовые решения Q-01—Q-43 имеют статус APPROVED; Q-26 обновлён hotfix v0.3.1 по отдельному разрешению пользователя (ширина левой боковой панели изменяется, панели не перемещаются и не докируются); Q-21 и Q-06 актуализированы в v0.5.2 (горизонтальные вкладки; единая синяя палитра, прямые углы без `border-radius`).

## Документация

| Документ | Назначение |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Общая архитектура, границы, потоки данных, ключевые решения |
| [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) | Фактическая структура Rust workspace и frontend (Stage 1–9/0.9.1) и планируемые модули |
| [docs/MODULES.md](docs/MODULES.md) | Подсистемы, ответственность, интерфейсы, тесты |
| [docs/IPC_CONTRACTS.md](docs/IPC_CONTRACTS.md) | Команды, DTO, каналы, события, capabilities |
| [docs/DATABASE.md](docs/DATABASE.md) | SQLite, JSON-настройки, черновики, backup/restore |
| [docs/SECURITY.md](docs/SECURITY.md) | Модель доступа к файлам, TOCTOU, CSP, процессы, сеть |
| [docs/ERROR_HANDLING.md](docs/ERROR_HANDLING.md) | Единый формат ошибок, каталог кодов, локализация, логи |
| [docs/BUILD_AND_RELEASE.md](docs/BUILD_AND_RELEASE.md) | Сборка, MSI, portable, версии, self-test |
| [docs/TESTING.md](docs/TESTING.md) | Стратегия и обязательные сценарии проверки |
| [docs/CONFIGURATION.md](docs/CONFIGURATION.md) | `settings.json`, значения по умолчанию, импорт/экспорт, backup |
| [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) | Правила разработки и расширения |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Этапы реализации и критерии готовности |
| [docs/RISK_REGISTER.md](docs/RISK_REGISTER.md) | Реестр рисков и остаточных рисков |
| [docs/Q_COMPLIANCE.md](docs/Q_COMPLIANCE.md) | Матрица соответствия Q-01—Q-43 |
| [docs/AUDIT_REPORT.md](docs/AUDIT_REPORT.md) | Отчёт аудита архитектуры v1.0 и список исправлений |

## Границы первой версии

Без LSP, плагинов, multi-root, Tree-sitter, индексатора поиска, auto-update/rollback, автоматического резервного копирования, перемещаемых/докируемых панелей и нескольких окон. Ширина левой боковой панели изменяется перетаскиванием разделителя (Q-26, hotfix v0.3.1); изменение размеров других панелей не предусмотрено. Подробности — в [docs/Q_COMPLIANCE.md](docs/Q_COMPLIANCE.md).

## Разработка

Требования: Windows 10/11 x64, Rust 1.100.1 (зафиксирован в `rust-toolchain.toml`), Node.js/npm, WebView2 Runtime, MSI/VS Build Tools.

```powershell
npm install
npm run tauri dev          # dev-приложение (Vite + Tauri)
npm run typecheck          # строгая проверка TypeScript
npm run test               # frontend unit-тесты (Vitest)
npm run bindings           # генерация src/bindings.ts из Rust
npm run check:bindings     # проверка актуальности bindings
npm run check:versions     # синхронизация версий package.json / Cargo / tauri.conf.json
npm run check:rust         # cargo check по workspace
npm run test:rust          # cargo test по workspace
npm run fmt:rust           # проверка форматирования Rust
npm run verify:stage1      # полный набор проверок этапа 1
```

Текущий статус и результаты проверок — в [PROGRESS.md](PROGRESS.md).
