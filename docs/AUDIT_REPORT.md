# cat# — Отчёт аудита архитектуры v1.0 и исправлений

> **Исторический документ.** Относится к архитектурному аудиту от 2026-12-26 (до реализации Stage 1–5); не является текущим статусом проекта. Актуальные статусы — в `PROGRESS.md`, `docs/ROADMAP.md` и `docs/Q_COMPLIANCE.md`. Ссылки на номера этапов в этом отчёте (например, «на этапе 6» в п. 3 «Проверка особых вопросов») относятся к **ранней нумерации плана до пересборки Roadmap**; канонический порядок — 15 этапов в `docs/ROADMAP.md` (форматтеры вошли в Stage 4, поиск — Stage 6, терминал — Stage 7, Git — Stage 8, Diff — Stage 9, Markdown — Stage 10).

Дата: 2026-12-26. Объект: архитектурная спецификация v1.0 из предыдущего сообщения (в рабочей папке до аудита документов не было — папка была пуста). Q-01—Q-43 не изменялись. Код приложения не создавался, сборка/тесты/Git-операции не запускались.

## 1. Общий результат

Спецификация v1.0 в целом соответствовала продуктовой концепции, но содержала **3 Critical**, **9 High** и **9 Medium** архитектурных дефектов/неопределённостей, из-за которых реализация «как написано» могла нарушить безопасность ФС, потерять данные, сузить утверждённую функциональность или сломать Tauri CSP/потоки. Все исправлены в документации; для части требуются подтверждающие тесты на этапах Build. Документы созданы заново в `docs/` в согласованном виде. Архитектурных блокеров для начала Build нет; есть 3 решения пользователя, не блокирующие старт (autosave default, URL обновлений/иконка к релизу, legacy-кодировки).

## 2. Найденные проблемы и исправления

| ID | Уровень | Проблема в v1.0 | Последствия | Исправление (где) |
|---|---|---|---|---|
| C-01 | Critical | PathScope: canonicalize + строковый `starts_with`; не учтены handle-relative TOCTOU, UNC, extended-length, device paths, ADS, reparse/junction, case-insensitive сравнение | Выход за workspace, чтение/запись чужих файлов | `WinFs` на handle'ах, лексическая валидация RelPath/LeafName, reparse запрет, opaque ID, share modes, `getFinalPathNameByHandleW` только для display (SECURITY §2–3) |
| C-02 | Critical | Restore SQLite описан как «staging → restart», но не учтены WAL/SHM, работающее соединение, backup-снимок и атомарность | Повреждение/потеря БД, ложный успех restore | Online Backup API, `.catbackup` без sidecar, pending marker до открытия БД, перенос `-wal/-shm`/старых файлов/черновиков в `restore-previous/` (DATABASE §2) |
| C-03 | Critical | Черновики: debounce 750 мс + flush при закрытии без протокола create/update/read/delete и обработки гонок | Потеря последних правок при сбое, битые снимки, потеря при save/delete | Журнал snapshot+patches с поколениями/seq/CRC, checkpoint, saved-маркер, reconciliation, честная граница гарантии (DATABASE §3) |
| H-01 | High | CSP `style-src 'unsafe-inline'` без отключения Tauri-модификации style-src; custom protocol указан как `cat-asset://`; `core:event:default` | Runtime-стили CM/xterm блокируются; изображения не грузятся на Windows; лишние права | `dangerousDisableAssetCspModification:["style-src"]`; `http://cat-asset.localhost` в CSP/register; capabilities только listen/unlisten + команды (IPC_CONTRACTS §3, SECURITY §5) |
| H-02 | High | «Максимум две области редактора» | Сужение Q-08 | Split-дерево panes без численного лимита; layout в SQLite; вкладки/активные вкладки на pane (ARCHITECTURE §3, DATABASE §2) |
| H-03 | High | 16 групп Q-07, но 18 ID; C не имел отдельного представления | Потеря C/неверная отчётность | 19 ID, отдельные `c` и `cpp` на `@codemirror/lang-cpp`, таблица соответствия (MODULES §1) |
| H-04 | High | «Unlimited undo» без оговорки о памяти | Неверные ожидания; риск OOM | История без искусственного лимита шагов; память растёт с правками; не восстанавливается (ARCHITECTURE §5) |
| H-05 | High | Форматтеры: «фиксированные флаги» без конкретики, риск проектных конфигов/`.cmd` | Ошибки форматирования, запуск кода из репозитория | Профили rustfmt (`--emit stdout --edition ... --config-path`), black (`--config`, `-`), prettier (`--no-config --no-editorconfig --parser` через node+prettier.cjs); изоляция cwd/конфигов (SECURITY §6.2) |
| H-06 | High | Git: только repo==workspace, форсированный pull, не оговорены хуки/креды/таймауты; ProcessRunner без kill-tree/output limits | Сужение Q-14, зависания, осиротевшие процессы | repo root может быть выше workspace; pull merge без интерактива; хуки — остаточный риск; credentials только системные; Job Object/лимиты/отмена (MODULES §3, SECURITY §6) |
| H-07 | High | Backup не подчёркивал исключение документов/черновиков | Ложное чувство защищённости пользовательских файлов | `includes`, excludes, явная строка в UI/README/доках (DATABASE §2.3, CONFIGURATION §5) |
| H-08 | High | Потоки через Tauri events (PTY base64 JSON); все app-команды доступны по умолчанию | Лаги/перестановка, избыточные права | `Channel` raw для PTY, typed Channel для поиска/exit; `AppManifest::commands` allowlist; capability permissions (IPC_CONTRACTS §3–5) |
| H-09 | High | Autosave default `enabled=false/30s` выглядел утверждённым | Техническое допущение выдано за Q | Помечено как открытый вопрос D-01, временное значение `false` (CONFIGURATION §1, RISK_REGISTER §3) |
| H-10 | High | Поиск «все файлы» без параллельности/нагрузочной модели/прозрачности лимитов | Зависание/тихие пропуски | Параллельный walker, backpressure, отмена, `skippedFiles`/`truncated`, лимиты 4 МиБ (MODULES §5, TESTING) |
| M-01 | Medium | Одна таблица вкладок не описывала произвольные panes; renderer передавал пути через save_session | Невозможность N panes/подмена путей | Backend-реестр `documents`, layout tree + panes/tabs, opaque ID (DATABASE §2) |
| M-02 | Medium | Не описано поведение при повреждённом/будущем `settings.json` | Затирание настроек | Файл не перезаписывается; дефолты в памяти; future schema read-only (CONFIGURATION §3) |
| M-03 | Medium | Не определены правила `cat-asset` | Обход PathScope | docId, relative path, handle-обход, raster MIME, nosniff/no-store (SECURITY §4) |
| M-04 | Medium | Не описаны Git credentials/таймауты/конфликты | Зависание/утечка секретов | GIT_TERMINAL_PROMPT=0, системный GCM, без хранения, лимиты, GIT_CONFLICT (SECURITY §6.1) |
| M-05 | Medium | Неполный контракт: backup create, stat до открытия, channels, draft-команды | Неполная реализуемость | Полный перечень команд/статов/channel-схем (IPC_CONTRACTS §4) |
| M-06 | Medium | Q-40 vs системные диалоги не зафиксировано | Конфликт приёмки | Явное исключение для ОС-диалогов, всё app-owned локализуется (Q_COMPLIANCE Q-40, D-06) |
| M-07 | Medium | Политика изображений Markdown не определена | XSS/утечки/непредсказуемость preview | Sanitize, без raw HTML, только локальные растровые через `cat-asset`, внешние запрещены CSP (MODULES §8) |
| M-08 | Medium | Update manifest без URL/подписи/ограничений | SSRF/подмена/неопределённость | Только HTTPS, лимит/таймаут, ручное скачивание, SHA-256, D-02 (ERROR_HANDLING §6) |
| M-09 | Medium | Нет тестов под выявленные риски | Дефекты всплывут в эксплуатации | TESTING.md: path-атаки, draft crash, WAL restore, formatter args, CSP regression, Git/process |
| L-01 | Low | Терминологические расхождения (две области, 18 ID, версии, дублирование DTO) | Путаница | Документы синхронизированы; единые термины `pane`, `docId`, `grantId`, `AppError` |

## 3. Проверка особых вопросов задания

1. **Две области редактора** — дефект H-02; заменено на произвольное split-дерево.
2. **Autosave default** — H-09/D-01; не утверждается как Q-решение.
3. **TOCTOU/path safety** — C-01; handle-based WinFs, без строковой авторизации; остаточные риски (recycle bin, не-кооперирующиеся писатели) зарегистрированы.
4. **Потеря из-за debounce** — C-03; журнал вместо debounce-снимка, граница гарантии при отключении питания описана.
5. **SQLite restore** — C-02; только при закрытой БД, WAL/SHM учтены.
6. **CLI-аргументы** — проверены по документации/`--help`: rustfmt 1.11 (`--emit stdout`, `--edition 2015|2018|2021|2024`, `--config-path`, `--quiet`), Black (`-` stdin→stdout, `--config`, `--no-cache`, `--quiet`, вывод только в stderr), Prettier (`--no-config`, `--no-editorconfig`, `--parser`, `--log-level`, `--stdin-filepath`); у каждого свой профиль. Точное соответствие установленным версиям проверяется на этапе 6.
7. **C** — H-03; отдельный ID `c`, `.c/.h → c`, `.hpp → cpp`, ручной выбор.
8. **CSP/capabilities/protocol** — H-01/H-08; сверено с документацией Tauri 2 (CSP nonce-модификация, `http://<scheme>.localhost` на Windows, app commands по умолчанию доступны все, Channel для потоков).
9. **Git/процессы** — H-06; ограничения не сужают Q-14 (repo root выше workspace разрешён, pull реализован), hooks/credentials — остаточные риски.
10. **Backup не должен вводить в заблуждение** — H-07; явные exclusions/UI-текст.

## 4. Оставшиеся риски и вопросы

См. RISK_REGISTER.md (O-01…O-10, D-01…D-07). Ключевые остаточные: XSS→RCE через легитимные возможности, Git hooks, recycle-bin TOCTOU, потеря хвоста журнала при отключении питания, WebView2, неподписанный manifest. Вопросы пользователю: D-01 (autosave default), D-02/D-03 (к релизу), D-04 legacy-кодировки, D-05 Git hooks, D-06 системные диалоги, D-07 пределы.

## 5. Фактически созданные документы

`README.md`; `docs/ARCHITECTURE.md`, `PROJECT_STRUCTURE.md`, `MODULES.md`, `IPC_CONTRACTS.md`, `DATABASE.md`, `SECURITY.md`, `ERROR_HANDLING.md`, `BUILD_AND_RELEASE.md`, `TESTING.md`, `CONFIGURATION.md`, `DEVELOPER_GUIDE.md`, `ROADMAP.md`, `RISK_REGISTER.md`, `Q_COMPLIANCE.md`, `AUDIT_REPORT.md`. Исходный код не создавался; существующих файлов до аудита не было.

## 6. Architecture Readiness

**READY FOR BUILD (архитектурно), с обязательными проверками этапа 1 и открытыми некритичными решениями.** Все Critical/High замечания устранены в документации; Q-01—Q-43 не нарушены и не расширены. Реализация не начата; для перехода к ней требуется отдельное разрешение.
