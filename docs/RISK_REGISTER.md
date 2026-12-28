# cat# — Реестр рисков и открытых вопросов

Статус на **v0.7.0 (Stage 1–7 + hotfix)**: **«исправлено в документации»** означает, что проектное решение зафиксировано в `docs/`; если реализация ещё не создана, это явно указано в столбце «Статус» и относится к соответствующему этапу `docs/ROADMAP.md` (Stage 8–15). Реализованные и проверенные части отмечены отдельно. Уровни: Critical / High / Medium / Low.

## 1. Риски, устранённые в документации (реализация/проверка — по статусу)

| ID | Риск | Уровень | Причина и последствия | Решение в документации | Статус |
|---|---|---|---|---|---|
| R-01 | Path traversal/TOCTOU/ADS/reparse/UNC/extended paths | Critical | Canonicalize+starts_with недостаточны: подмена каталога, ADS, device/UNC, строковое сравнение | Handle-based `WinFs`, opaque ID, лексическая валидация, reparse запрет, share modes, handle-relative rename (SECURITY §2–3) | Реализовано и проверено в Stage 3: `path.rs`/`winfs.rs`/`files.rs`, таблица path-атак и junction/reparse-тесты на Windows |
| R-02 | Потеря/повреждение БД при backup/restore на работающем приложении | Critical | Копирование `app.db` с WAL/SHM, замена при открытом соединении | Online Backup API, staging + pending marker + restore при закрытом SQLite, сохранение старых файлов и черновиков (DATABASE §2) | Исправлено в docs; backup/restore и тесты — Planned — Stage 12 |
| R-03 | Потеря последних правок при сбое (debounce черновиков) | Critical | Пауза записи, неатомарные снимки, гонки checkpoint/save/delete | Snapshot+поколение+append-only журнал, CRC/seq, saved-маркер, честная граница гарантии (DATABASE §3) | Реализовано и проверено в Stage 5: 8 Rust-тестов `session.rs` (обрыв, CRC, seq, checkpoint, saved-маркер, roundtrip; в v0.5.1 добавлен `split_ratio`) + `draftJournal.test.ts` |
| R-04 | CSP ломает CM/xterm или слишком слаб | High | Tauri добавляет nonce к `style-src`, `'unsafe-inline'` перестаёт работать; неверный custom origin | `dangerousDisableAssetCspModification:["style-src"]`, точный CSP, `http://cat-asset.localhost` (IPC_CONTRACTS §3) | Базовая проверка CSP выполнена на Stage 1/3 в debug-сборке с production CSP; финальная release-проверка — Planned — Stage 15 |
| R-05 | Capabilities шире необходимого | High | `core:event:default`, app-команды доступны все по умолчанию | `AppManifest::commands` + `allow-<command>`, только event listen/unlisten | Исправлено в docs; allowlist расширяется только явными `allow-*` (Stage 3: +21 команда workspace/documents, плагин dialog в capability не добавлен) |
| R-06 | Ограничение редактора двумя областями | High | Сужение Q-08 без основания | Split-дерево panes без численного продуктового лимита, схема layout | Исправлено в docs; этап 4 |
| R-07 | Потеря поддержки C / путаница 16 групп и 18 ID | High | `cpp`-парсер без отдельного C, неверный счёт ID | 16 групп → 19 ID, `c` и `cpp` раздельно, таблица в MODULES | Исправлено в docs; этап 4 |
| R-08 | Неверные/небезопасные аргументы formatters | High | Общие флаги, проектные конфиги, `.cmd`-шимы, утечка в файл | Профили rustfmt/black/prettier с фактическими флагами, stdin/stdout, пустой конфиг, node+prettier.cjs (SECURITY §6.2) | Реализовано в Stage 4; fake-executable тесты для всех профилей, runtime smoke — rustfmt (`PROGRESS.md:312`) |
| R-09 | Git ограничивает функциональность / hooks | High | Запрет workspace внутри repo, форсированный pull-режим, неоговорённые хуки/креды | Repo root может быть выше workspace; pull merge без интерактива; хуки — остаточный риск; credentials только системные (MODULES §3, SECURITY §6.1) | Исправлено в docs; Planned — Stage 8–9 «Tool Views + Git + Diff» |
| R-10 | Backup создаёт ложное впечатление о документах | High | Неочевидные exclusions | Явный manifest `includes`, текст в UI, docs, исключение drafts/logs (DATABASE §2.3, CONFIGURATION §5) | Исправлено в docs |
| R-11 | Event-шина для потоков тормозит/неупорядочена | High | Tauri events не для throughput | `Channel`: raw output для PTY, typed SearchEvent, event только close-request | Проверено в Stage 1 (probes) и используется в контрактах; поиск использует `Channel<SearchEvent>` (Stage 6), терминал — raw `Channel<InvokeResponseBody>` + typed `Channel<TerminalExit>` (Stage 7) |
| R-12 | Autosave default выдан за утверждённый | High | Q-17 не задаёт значение | Открытый вопрос; временно `enabled=false` явно помечено (CONFIGURATION §1) | Требует решения пользователя |
| R-13 | Undo «бесконечная история» вводит в заблуждение | Medium | Память растёт с правками | Нет искусственного лимита шагов; память ограничена ресурсами; история не восстанавливается (ARCHITECTURE §5) | Исправлено в docs |
| R-14 | Поиск «по всем файлам» не масштабируется | High | Один поток/гигантские каталоги, скрытые лимиты | Параллельный обход, backpressure, skip `.git`/binary/reparse/>4 МиБ, skipped/truncated, отмена (MODULES §5) | Реализовано в Stage 6 (`search.rs`: `build_parallel` до 4 потоков, лимиты 50/1000, skipped/truncated, отмена per-`SearchId`); проверки Stage 6 выполнены; нагрузочный сценарий 10k+ файлов не запускался |
| R-15 | Пути/сессия приходят из renderer | Medium | Подмена путей в `session_save`/таблицах | Backend-реестр документов и БД; renderer шлёт только ID/layout (IPC §4, DATABASE §2) | Реализовано и проверено в Stage 5: `SessionService` берёт метаданные из `FileService`, валидирует ID/layout/черновики, пути из SQLite переоткрываются через WinFs |
| R-16 | Повреждённые настройки затираются | Medium | Не описано поведение | Файл сохраняется, дефолты в памяти, явное действие для перезаписи; future schema — read-only режим (CONFIGURATION §3) | Исправлено в docs |
| R-17 | Неопределённые правила `cat-asset` | Medium | Мог стать обходом PathScope | docId в реестре, относительный путь, handle-обход, raster-only whitelist, nosniff/no-store (SECURITY §4) | Обработчик и тесты whitelist/scope/reparse реализованы в Stage 3; Markdown preview — Stage 10 |
| R-18 | Q-40 и системные диалоги ОС | Medium | File picker/ GCM идут на языке ОС | Зафиксировано исключение; app-owned UI полностью локализован (Q_COMPLIANCE) | Требует признания пользователем (не блокирует) |

## 2. Остаточные риски (приняты/ограничиваются)

| ID | Риск | Уровень | Причина / последствия | Меры |
|---|---|---|---|---|
| O-01 | XSS → выполнение команд | High | Renderer легитимно имеет terminal и настройки Git exe | Нет remote-контента, строгий CSP, sanitize Markdown, whitelist URL, отсутствие внешних скриптов; полная песочница не входит в Q-30 |
| O-02 | Git hooks/config/clean-smudge filters | Medium | Git исполняет пользовательскую конфигурацию | Документировано, `--no-ext-diff --no-textconv`, только доверенные репозитории; отключение хуков не вводится |
| O-03 | Recycle Bin TOCTOU | Medium | Shell API принимает путь, не handle | Проверка непосредственно перед вызовом, без рекурсивного обхода reparse, без fallback на безвозвратное удаление |
| O-04 | Потеря хвоста журнала при отключении питания | Medium | `fsync` на каждый патч несовместим с отзывчивостью | Восстановление до последнего валидного кадра; потеря ограничена хвостом; отображается пользователю; checkpoint/fsync при закрытии |
| O-05 | Не-кооперирующиеся писатели/сетевые ФС | Medium | Share modes не гарантируют поведение сторонних процессов и SMB | `DOCUMENT_LOCKED`/конфликт по штампу, атомарная замена; без автоматических повторов |
| O-06 | WebView2 отсутствует/устарел | Medium | Portable не запустится; MSI bootstrap требует сеть | Bootstrapper в MSI, диагностика, README; offline runtime — вне v1 |
| O-07 | Неподписанный update manifest/релизы | Medium | Нет обязательной подписи (Q-34) | HTTPS, показ версии/хэша, скачивание вручную через браузер, без auto-install |
| O-08 | Внешние formatters/Git — доверенный код | Medium | Запускаются с правами пользователя | Allowlist, фиксированные флаги, изоляция конфигов; пользователь ставит инструменты сам |
| O-09 | Legit-ограничения v1 | Low | UTF-8/UTF-16 BOM only; >32 МиБ не открывается; >4 МиБ поиск пропускает; reparse не раскрываются; pull-конфликты без UI | Явные ошибки/предупреждения; кандидаты в будущие решения (не добавлять без согласования) |
| O-10 | Системные диалоги Windows не на языке приложения | Low/Medium | ОС контролирует picker/GCM | Задокументировано; собственный файловый диалог не вводится |

## 3. Вопросы, требующие решения пользователя

| ID | Вопрос | Временное поведение | Когда нужно |
|---|---|---|---|
| D-01 | Autosave `enabled` и интервал по умолчанию (Q-17 не задаёт) | `false`, 30 с (помечено как временное техническое; автосохранение Stage 5 работает при включении) | До релиза (этап 15) |
| D-02 | URL хостинга update manifest и релизных файлов | `NotConfigured` | Stage 12 (`check_update`) / Stage 15 (финальный URL) |
| D-03 | Финальная иконка/брендинг | Закрыт: иконки обновлены в v0.3.3 (`CatLogoIcon`, `src-tauri/icons/*`) | Закрыт в v0.3.3; подтверждение — `ARCHITECTURE.md:42`, `BUILD_AND_RELEASE.md:13` |
| D-04 | Нужны ли legacy-кодировки (ANSI/CP1251 и др.) | Не поддерживаются (`UNSUPPORTED_ENCODING`) | Отдельное решение, не блокирует v1 |
| D-05 | Отключать ли Git hooks или оставить штатное поведение | Штатное поведение Git, риск задокументирован | По желанию до/после v1 |
| D-06 | Приемлемо ли исключение системных диалогов ОС из Q-40 | App-owned UI локализован; picker — на языке ОС | Подтвердить при приёмке |
| D-07 | Пределы больших файлов/поиска/вывода и точные значения лимитов | 4/32 МиБ, 4 МиБ поиск, 2 МиБ diff-сторона с подтверждением | Уточнить по результатам этапа 14 (без изменения Q) |
