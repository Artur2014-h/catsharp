# cat#

Лёгкий универсальный текстовый редактор с возможностями минималистичной IDE для Windows 10/11.
Стек: Rust · Tauri 2 · React + TypeScript · CodeMirror 6 · SQLite + JSON · CSS.

> **Статус репозитория:** архитектурная документация и реализация Stage 1–7 (подготовка проекта, базовое окно и интерфейс, WinFs и файловая подсистема, редактор документов, настройки и сессии, поиск по проекту, встроенный терминал) + hotfix v0.3.1–v0.3.3 (изменяемая ширина боковой панели и пиктограммы; упорядоченный Проводник и anchored-меню; удаление Toolbar, быстрые подсказки и логотип-кот) + hotfix v0.4.1 (закрытие пустых вкладок, корректный выбор соседней вкладки и локализованные подписи пустых вкладок) + hotfix v0.5.1 (пустые вкладки, адаптивная сетка Проводника, модальное «Найти и заменить», split panes с ratio) + hotfix v0.5.2 (кнопка закрытия пустой вкладки в области редактора, горизонтальные разделы настроек, синий стиль без скруглений, удаление вертикальных вкладок, перенос темы и языка в настройки). Stage 5: `settings.json` миграции/импорт/экспорт и модальные настройки, SQLite schema v2, восстановление сессии/раскладки/панелей/workspace, журнал черновиков (snapshot+append-only журнал, CRC32C, поколения, `saved`-маркер), автосохранение и восстановление после сбоя.
> Текущая версия: **v0.7.0** (Pre-release; Stage 7 «Терминал» завершён 2026-12-28: встроенный xterm/ConPTY-терминал с PowerShell/CMD, потоковым выводом, resize, завершением дерева процессов, настройками shell/cwd и панелью show/hide; версия обновлена с v0.6.0 до v0.7.0 2026-12-28). История: v0.6.0 — Stage 6 «Поиск по проекту» (`search_project`/`search_cancel`, `Channel<SearchEvent>`, модальное окно результатов); v0.5.2 — hotfix (пустая вкладка, горизонтальные разделы настроек, синий стиль без скруглений, удаление вертикальных вкладок); Stage 5 — `settings.json` v1, SQLite schema v2, сессия/черновики, автосохранение. Следующий этап — объединённый Stage 8–9 «Tool Views + Git + Diff» — не начат. Утверждённые продуктовые решения Q-01—Q-43 имеют статус APPROVED; Q-26 обновлён hotfix v0.3.1 по отдельному разрешению пользователя (ширина левой боковой панели изменяется, панели не перемещаются и не докируются); Q-21 и Q-06 актуализированы в v0.5.2 (горизонтальные вкладки; единая синяя палитра, прямые углы без `border-radius`).

## Документация

| Документ | Назначение |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Общая архитектура, границы, потоки данных, ключевые решения |
| [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) | Планируемая структура Rust workspace и frontend |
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
