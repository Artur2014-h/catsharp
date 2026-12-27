# cat# — Roadmap реализации

Порядок обеспечивает раннюю проверку рискованных решений (Windows FS, IPC/каналы, Tauri CSP). Тесты пишутся на каждом этапе; этап 14 — сводная проверка, а не единственное место для тестов. План не является разрешением на реализацию.

**Текущий статус (2026-12-27):** этап 1 «Подготовка проекта» завершён 2026-12-26; этап 2 «Базовое окно и интерфейс» завершён 2026-12-27 и проверен; этап 3 «WinFs и файловая подсистема» завершён 2026-12-27 и проверен (см. `PROGRESS.md`); этап 4 не начат. Текущая версия — **`v0.3.1`** (semver `0.3.1`): Stage 3 + hotfix 1.

**Hotfix v0.3.1 (UI, 2026-12-27):** по отдельному разрешению пользователя обновлено решение Q-26 — ширина левой боковой панели изменяется перетаскиванием разделителя (переиспользуемый `ResizableSidePanel`/`useResizablePanel` для будущих разделов; панели по-прежнему не перемещаются и не докируются); стандартные действия проводника и редактора переведены на единый набор пиктограмм (`IconButton`, `aria-label`/tooltip/focus); файлы в дереве открываются одним кликом, несохранённые dirty-сессии сохраняются при переключении без дублирования документов; вкладки не реализованы (Stage 4 не начат). Детали и проверки — `PROGRESS.md`.

**Версионирование:** Pre-release `v0.{stage}.{hotfix}` до первого стабильного релиза; после Stage 15 и отдельного утверждения — `v1.0.0`, далее `v1.{release}.{hotfix}`. Подробности — `docs/BUILD_AND_RELEASE.md` §6.

| # | Этап | Цель / состав | Зависимости | Критерии готовности (DoD) |
|---|---|---|---|---|
| 1 | ✅ Подготовка проекта — завершён 2026-12-26 | Workspace 2 crate'ов; Vite+React+TS; Tauri 2; CM6; фиксация версий; spike specta/tauri-specta+Channel(raw); пустое окно; `AppManifest::commands` + capability allowlist; release CSP (`style-src 'unsafe-inline'` + `dangerousDisableAssetCspModification`); заглушка `cat-asset` | — | `dev` запускается; bindings генерируются; тест allowlist проходит; release-окно применяет CM-стили и блокирует inline script; версии зафиксированы |
| 2 | ✅ Базовое окно и интерфейс — завершён 2026-12-27 | Layout: меню/панели/статус; CSS-токены light/dark/system; i18n-каркас RU/EN; toast/modal; close-перехват Rust + `app:close-requested` + таймаут; восстановление окна по SQLite | 1 | Окно скрыто до готовности; темы/язык переключаются; закрытие идёт через flush-хук; панели фиксированы (show/hide) |
| 3 | ✅ WinFs и файловая подсистема — завершён 2026-12-27 | `RelPath`/`LeafName`; handle-based WinFs; root handle; grants; `cat-asset` protocol; `workspace_*`, `documents_pick_files`, реестр документов; UI FileTree и файловые операции | 1, 2 | Таблица path-атак, reparse/TOCTOU-тесты зелёные; дерево ленивое; grant нельзя переиспользовать/подменить |
| 4 | Редактор документов | CM controller, split-дерево panes без лимита 2 областей, вкладки, 19 языковых ID (C и C++ раздельно), подсветка, нумерация, отступы, скобки, undo/redo, поиск/замена в документе, completion; `ProcessRunner` и профили rustfmt/black/prettier (fake-executable тесты) | 3 | Split на 3+ области; все языки определяются/выбираются; C и C++ отдельно; completion без LSP; форматирование с точными аргументами, ошибки не меняют буфер |
| 5 | Настройки и сессии | `settings.json` + миграции/импорт/экспорт; SQLite-схема; сессия/panes/layout; журнал черновиков (begin/append/checkpoint/read/delete, saved-маркер); автосохранение; восстановление после сбоя | 4 | Сценарии обрыва журнала/checkpoint/save восстанавливаются без потери подтверждённых правок; рестарт восстанавливает окно/панели/дерево/вкладки/dirty; черновики не в SQLite |
| 6 | Поиск | `search_project` через `Channel<SearchEvent>`; параллельный обход без семантических фильтров; skip `.git`/reparse/бинарных/>4 МиБ; regex/расширения/регистр; отмена; UI результатов и skipped/truncated | 3, 4 | Отмена быстрая; 10k+ файлов не блокируют UI; лимиты/пропуски видимы; `.git`/reparse не обходятся |
| 7 | Терминал | `portable-pty`/ConPTY; raw output Channel + exit Channel; batcher/backpressure; xterm; resize; close/Job cleanup; настройки shell/cwd; панель show/hide | 2, 5 | PowerShell/CMD работают; Unicode/Ctrl+C/resize; после закрытия нет осиротевших процессов |
| 8 | Git | CLI-адаптер; repo root (включая выше workspace); status/stage/unstage/commit/push/pull/checkout/branches/history; diff-источники; UI; ошибки/конфликты; таймаут/отмена | 4, 6 | Temp-repo тесты; реальный push/pull smoke; конфликт показывается без merge UI; hooks-риск задокументирован |
| 9 | Diff | `@codemirror/merge` read-only, sync scroll, лимиты/подтверждение; сравнение файлов/буферов; подключение Git `DiffPair` | 4, 8 | Сравнение двух файлов и Git diff; большие/бинарные — понятные сообщения; read-only |
| 10 | Markdown | `lang-markdown`, preview с GFM+sanitize, переключение; ссылки через whitelist; `cat-asset` изображения; CSP | 3, 4 | XSS/raw HTML/плохие схемы/asset traversal заблокированы; локальные растровые изображения работают |
| 11 | Локализация | Полная вычитка RU/EN; exhaustive ErrorCode→i18n; локализация CM-панели/уведомлений/диалогов; фиксация исключения системных picker'ов | 2–10 | Нет hardcoded строк; тесты полноты; документация исключений |
| 12 | Диагностика, логи, обновления, backup | `tracing`-лог + open log; diagnostics; self-test; `check_update`; `create_backup`/`select_backup`/`apply_backup`/staging/restart; рестарт после restore; все команды в capability | 5, 7, 8 | Q-32/Q-29/Q-42/Q-43 работают; WAL-снимок и restore-сценарии проходят; UI явно исключает документы из backup |
| 13 | Оптимизация | Замер/настройка старта, памяти, CM viewport, лимитов; ленивые языки/фичи; debounce; проверка отсутствия sync I/O в командах и main thread | 3–12 | Нет блокировок UI на больших файлах/поиске/терминале; лимиты подтверждены тестами; предупреждения работают |
| 14 | Сводное тестирование | Полный прогон TESTING.md; ручные smoke-сценарии; закрытие критических дефектов | 3–13 | Все обязательные unit/integration/component/IPC-проверки и ручные smoke пройдены; открытые дефекты отсутствуют или приняты пользователем |
| 15 | Сборка и релиз | Скрипты версий/MSI/portable/verify-build; иконка, README/portable README, URL update manifest, SHA-256 | 14 | `verify`/`verify-build` зелёные; MSI проверен на чистой Windows/WebView2; portable запускается; артефакты с SHA-256; Q_COMPLIANCE подтверждён |

## Открытые вопросы, не блокирующие старт

- Autosave default (Q-17) — решить до релиза/этапа 5; временно `enabled=false` (CONFIGURATION.md).
- URL update manifest, финальная иконка — к этапу 12/15.
- Legacy-кодировки, Git hooks policy, строгая локализация системных диалогов — отдельные решения пользователя.
- Точные версии зависимостей — после spike этапа 1.
