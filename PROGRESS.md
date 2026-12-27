# cat# — PROGRESS

Обновлено: 2026-12-27
Текущая рабочая директория: `C:\Users\arthu\Desktop\catsharp`
Текущая версия: **v0.2.0** (semver в метаданных: `0.2.0`; Pre-release `v0.{stage}.{hotfix}`, Stage 2 завершён, исправлений `0`)

## Текущий этап Roadmap

**Этап 1 «Подготовка проекта» — ЗАВЕРШЁН (14/14 задач, 100% этапа).**
**Этап 2 «Базовое окно и интерфейс» — ЗАВЕРШЁН (20/20 задач, 100% этапа).**
**Этап 3 «WinFs и файловая подсистема» — НЕ НАЧАТ.**

Общий прогресс Roadmap: **2/15 этапов завершено (13,3%)** — считается по полностью завершённым и проверенным этапам.

---

## Версионирование (утверждено 2026-12-27)

- Введена схема Pre-release `v0.{stage}.{hotfix}` до первого стабильного релиза; после утверждённого первого релиза — `v1.0.0`, далее `v1.{release}.{hotfix}`. Переход на Release не автоматический: только после Stage 15 и отдельного подтверждения. Полное описание — `docs/BUILD_AND_RELEASE.md` §6.
- Текущая версия после Stage 2: **`v0.2.0`**; в `package.json`, `package-lock.json`, workspace `Cargo.toml`, `Cargo.lock`, `tauri.conf.json` хранится semver `0.2.0` (без `v`), отображаемый тег/строка версии/About — `v0.2.0`.
- Изменены: `package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock` (через Cargo), `src-tauri/tauri.conf.json`, `src/components/AppShell.tsx` (отображение с префиксом `v`), `src/App.test.tsx`, `docs/BUILD_AND_RELEASE.md`, `docs/DEVELOPER_GUIDE.md`, `docs/ROADMAP.md`, `README.md`, `PROGRESS.md`.
- Stage 3 не начат; версия `v0.3.0` будет установлена только после его завершения.
- Проверки версионирования: `npm run verify:stage1` — OK (typecheck, 34/34 frontend-теста, build, bindings, versions `0.2.0`, cargo check/test 33/33, fmt); `npx tauri build --debug --no-bundle` — OK; PE-версия `catsharp.exe` = `0.2.0`; runtime UI показывает `Version v0.2.0` в строке состояния и About; приложение закрывается штатно.

---

## Этап 2 — Базовое окно и интерфейс (ЗАВЕРШЁН 2026-12-27)

### Выполненные задачи (20/20)

- [x] Инвентаризация существующего проекта, изучение архитектурных документов, `git status` (рабочее дерево на старте было чистым).
- [x] CSS Design System: `src/styles/tokens.css` — цвета фона/поверхностей/текста/границ/акцента, hover/active/disabled/error/warning/success/info, отступы, радиусы, высоты контролов, типографика, z-index. Остальные CSS-файлы не содержат hardcoded-цветов (проверено поиском).
- [x] Темы Light/Dark/System: `useResolvedTheme` + CSS `[data-theme]`/`prefers-color-scheme`, live-реакция на системную тему Windows через `matchMedia`, `color-scheme`; CodeMirror-поверхности и gutter следует токенам.
- [x] Основной layout: `AppShell` — меню, компактная панель инструментов, фиксированная боковая панель (show/hide), центральная область редактора (CodeMirror), фиксированная нижняя панель терминала (show/hide), строка состояния. Без resize/drag/docking.
- [x] Верхнее меню: `MenuBar` — File (disabled placeholders), View (панели, тема, язык), Help (About); ARIA-роли, клавиатурная навигация (Arrow/Escape/Tab/Home/End), закрытие по клику вне меню.
- [x] Панель инструментов (show/hide sidebar/terminal с `aria-pressed`), строка состояния (локализованный статус + версия приложения из `app_info`; без выдуманных данных).
- [x] RU/EN i18n: типизированные каталоги `src/i18n/en.ts`/`ru.ts`, `I18nProvider`, `resolveLanguage(system → navigator.language)`, fallback, интерполяция, `html lang`; все новые app-owned строки локализованы; паритет ключей/placeholder'ов проверяется тестом.
- [x] Toast: `ToastProvider`/`useToast` — success/error/warning/info, auto-dismiss 5 c, ручное закрытие, `role=status/alert`, ARIA-метка; без истории/категорий.
- [x] Modal: переиспользуемый `Modal` — заголовок, содержимое, действия, закрытие (Escape/backdrop/кнопка), focus inside, focus trap, восстановление фокуса, `aria-modal`/`aria-labelledby`; используется для About.
- [x] Настройки: `cat-core::settings` — полная модель v1 из CONFIGURATION.md, defaults, валидация диапазонов/enum/неизвестных полей, версия схемы, атомарная запись temp+rename, повреждённый/будущий файл не перезаписывается (defaults в памяти + warning в лог), `get_settings`/`set_settings`; UI меняет и сохраняет `interface.theme`/`interface.language`.
- [x] SQLite: `cat-core::db` на `rusqlite 0.44.0` (bundled), БД `%LOCALAPPDATA%\com.catsharp.desktop\app.db`; pragmas `foreign_keys=ON`, WAL, `synchronous=NORMAL`, `busy_timeout=5000`; миграция v1 через `PRAGMA user_version` (полная схема DATABASE.md: `app_meta`, `ui_state`, `workspace_state`, `documents`, `recovery_drafts`, `session_tabs`); fallback на in-memory БД при ошибке открытия.
- [x] Сохранение состояния окна: `WindowStateStore` — capture Moved/Resized, debounce 500 мс, сохранение в `ui_state` (физические пиксели), немедленный flush перед закрытием, отдельный флаг maximized с сохранением нормальных границ; отложенный capture после debounce не даёт переходным событиям maximize затереть нормальные границы.
- [x] Восстановление окна: окно создаётся скрытым (`visible:false`), состояние валидируется (720–7680 × 480–4320, координаты ±1 000 000), проверяется видимое пересечение с мониторами (≥64×32), невидимое положение сбрасывается и окно центрируется, чрезмерный размер ограничивается габаритами наибольшего монитора с запасом под рамку/заголовок; поддержка maximized; при отсутствии данных — размер по умолчанию/центрирование; затем окно показывается.
- [x] Безопасное закрытие (Rust): `CloseCoordinator` (Idle → Waiting → Done), перехват `WindowEvent::CloseRequested`, `app:close-requested`, таймаут 10 с в отдельном потоке, `close_ready`, идемпотентность, повторные запросы во время ожидания игнорируются без нового таймера/события, после Done закрытие не блокируется; финализация (`destroy` + `exit(0)`) ровно один раз.
- [x] Безопасное закрытие (frontend): `useCloseHandshake` + `createCloseRequestHandler` — подписка на событие, опциональный pre-close hook, `close_ready` всегда в `finally`, дедупликация одновременных событий, ошибки логируются и не оставляют приложение в бесконечном ожидании.
- [x] IPC/ACL/bindings: добавлены команды `get_settings`, `set_settings`, `close_ready`; `build.rs` (`AppManifest::commands`), `capabilities/main.json` (`allow-get-settings`, `allow-set-settings`, `allow-close-ready`), `src/bindings.ts` перегенерирован; коды ошибок `DB_*`, `SETTINGS_*` добавлены в `ErrorCode`.
- [x] Frontend-тесты: 7 файлов, 34 теста — i18n (паритет/интерполяция/язык), темы (light/dark/system/live/fallback), close handler (успех/ошибка/дубли/повтор), Modal (фокус/trap/Escape/backdrop), Toast (4 типа/ручное/авто-скрытие), ошибки, App-интеграция (layout, панели, темы, язык, модалка, close, toast при ошибке сохранения/загрузки).
- [x] Rust-тесты: 33 теста (30 `cat-core` + 3 `cat-desktop`) — close state machine, sanitize/мониторы/координаты, БД/миграции/round-trip/повреждённые значения, settings (defaults/round-trip/corrupt/future/validation), window store.
- [x] Runtime-проверка (embedded debug build + dev): UI 17/17; normal close ~1.3–1.7 с; timeout при заблокированном renderer ~11,5 с (повторный close игнорируется); сохранение/восстановление позиции и размера; maximized save/restore; восстановление после некорректных данных (offscreen + огромный размер); Stage 1 probes 7/7 + CodeMirror editable.
- [x] Документация: обновлены `PROGRESS.md`, `docs/ROADMAP.md`, `docs/IPC_CONTRACTS.md` (`get_settings`, политика повторного close), `docs/CONFIGURATION.md` (уточнение проверки путей), `docs/DATABASE.md` (физические пиксели/ограничения окна). `git status` проверен; коммиты не выполнялись.

### Проверки Stage 2 (финальные)

| Проверка | Результат |
|---|---|
| `npm run typecheck` | OK |
| `npm run test` (Vitest 5.1.2, jsdom) | OK: 7 файлов, 34/34 теста |
| `npm run build` | OK: 58 модулей; chunk >500 kB warning (не блокирует) |
| `npm run check:bindings` | OK, bindings актуальны |
| `npm run check:versions` | OK, `0.2.0` (после обновления версионирования) |
| `cargo check --workspace --all-targets` | OK |
| `cargo test --workspace` | OK: 33/33 (30 + 3) |
| `cargo fmt --all -- --check` | OK |
| `cargo clippy --workspace --all-targets -- -D warnings` | OK |
| `npm run verify:stage1` (полный набор) | OK (первый прогон выявил 2 устаревших ожидания в тестах max-размера; исправлено, повторный прогон зелёный) |
| `npx tauri build --debug --no-bundle` | OK: `target/debug/catsharp.exe` |
| Runtime UI embedded | 17/17 OK (layout, панели, темы, system, RU/EN, меню, About/Modal, фокус) |
| Runtime window persistence | move/resize → debounce → SQLite; normal close 1.6 с; relaunch восстановил x/y/размер; maximized save/restore (zoomed=true) |
| Runtime invalid geometry | x=999999/y=999999/w=10/h=999999 → x/y сброшены, размер 720×1000 (clamp по монитору), окно в пределах экрана, close 1.3 с |
| Runtime timeout close | renderer заблокирован, два WM_CLOSE → выход через ~11,5 с, без зависания |
| Stage 1 regression (embedded) | 7/7 probes OK, unknown/unlisted ACL, CSP inline block, cat-asset PNG, typed/raw channels, CodeMirror editable |

### Ошибки, обнаруженные в Stage 2, и исправления

1. **`MenuItemButton` давал sidebar/terminal роль `menuitemradio`** вместо `menuitemcheckbox` — исправлено; runtime UI-проверка прошла 17/17.
2. **Окно с некорректным огромным размером** изначально центрировалось с отрицательной координатой (высота 16384) — max-размер снижен до 7680×4320, при восстановлении размер дополнительно ограничивается монитором с запасом под рамку/заголовок.
3. **Смешение logical/physical координат при DPI 125%** давало расхождение позиции/размера при restore — геометрия окна переведена на физические пиксели (`outer_position`/`inner_size`, `PhysicalSize`/`PhysicalPosition`, физические monitor rects); восстановление проверено на DPI 125%.
4. **Переходные события maximize перезаписывали нормальные границы maximized-размером** — capture перенесён в отложенный debounce-поток; normal bounds сохраняются, `window_maximized=1`, после relaunch окно развёрнуто.
5. **Устаревшие тестовые ожидания максимума (16384)** после снижения лимита — обновлены на константы; тесты и `verify:stage1` зелёные.
6. **`clippy::let_unit_value`** в `export_bindings` — исправлено.

### Изменённые/новые файлы Stage 2

- Rust core: новые `close.rs`, `db.rs`, `settings.rs`, `window_state.rs`; изменены `error.rs`, `lib.rs`, `crates/cat-core/Cargo.toml`, workspace `Cargo.toml`.
- Tauri: новые `state.rs`, `window.rs`, `commands/settings.rs`, `commands/window.rs`; изменены `commands/mod.rs`, `lib.rs`, `build.rs`, `capabilities/main.json`, `tauri.conf.json`; новые autogenerated permissions `close_ready.toml`, `get_settings.toml`, `set_settings.toml`.
- Frontend: новые `components/{AppShell,MenuBar,Toolbar,StatusBar,Toast,Modal}.tsx`, `i18n/{en.ts,ru.ts,index.tsx,i18n.test.ts}`, `stores/settings.tsx`, `services/{settings,window}.ts`, `features/session/{closeHandshake.ts,useCloseHandshake.ts,closeHandshake.test.ts}`, `features/themes/{theme.ts,useResolvedTheme.ts,theme.test.ts}`, `styles/{tokens,layout,components}.css`, `test/setup.ts`, тесты `App.test.tsx`, `components/{Modal,Toast}.test.tsx`; изменены `App.tsx`, `main.tsx`, `features/editor/CodeMirrorEditor.tsx`, `styles/base.css`, `vite.config.ts` (jsdom setup/ignore target), `package.json`/`package-lock.json` (devDependencies jsdom, @testing-library/react, @testing-library/dom).
- Bindings: `src/bindings.ts` перегенерирован.
- Документация: `PROGRESS.md`, `docs/ROADMAP.md`, `docs/IPC_CONTRACTS.md`, `docs/CONFIGURATION.md`, `docs/DATABASE.md`.
- Ничего не удалялось (кроме временного тестового appdata вне репозитория).

### Оставшиеся ограничения/риски Stage 2

- `settings.json`: при повреждении/будущей схеме backend использует defaults и пишет warning в лог, не перезаписывая файл; отдельного пользовательского диалога об этом пока нет (запланирован в этапе настроек/диагностики).
- UI настроек на Stage 2 меняет только тему и язык; остальные поля модели v1 уже хранятся/валидируются, их UI — этап 5.
- CodeMirror использует минимальную тему на CSS-токенах (фон/текст/gutter); полноценные светлые/тёмные схемы подсветки — этап 4.
- Геометрия окна хранится в физических пикселях; проверено на масштабе 125%, сценарий переноса между мониторами с разным DPI не проверялся вручную.
- Query-параметр `?stage1Probe=1` открывает dev-overlay Stage 1 probes; обычный UI его не показывает; зонды остаются временными до этапов 6–12.
- Vite предупреждает о размере основного chunk >500 kB (React+CodeMirror); оптимизация — этап 13.
- Git: изменения не закоммичены (коммиты запрещены условиями задачи).

---

## Этап 1 — Подготовка проекта (история, ЗАВЕРШЁН 2026-12-26)

### Выполненные задачи этапа 1

- [x] Rust Workspace: корневой `Cargo.toml` (resolver 2, профили dev/release), `crates/cat-core`, `src-tauri`, `Cargo.lock`; `rust-toolchain.toml` закрепляет Rust 1.100.1.
- [x] `cat-core` независим от Tauri: `config.rs` (`AppInfo`, константы приложения), `error.rs` (`AppError`, `ErrorCode`, `ErrorKind`, сериализация без технических деталей); 5 unit-тестов.
- [x] React 19 + TypeScript 7 (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + Vite 8; базовая структура `src/{features,services,stores,components,i18n,styles}`.
- [x] Tauri 2.13.1: `tauri.conf.json` (окно `main`, identifier `com.catsharp.desktop`, binary `catsharp`), `build.rs` с `AppManifest::commands`.
- [x] Capabilities: `main-capability` только для окна `main`; разрешены `allow-app-info`, `allow-stage1-channel-spike`, `allow-stage1-raw-channel`, `core:event:allow-listen`, `core:event:allow-unlisten`. Регистрация `stage1_unlisted_probe` намеренно не включена в capability для negative-контроля ACL.
- [x] CSP: production `app.security.csp`, dev `devCsp` (дополнительно ws/http 127.0.0.1:1420 для Vite HMR), `dangerousDisableAssetCspModification: ["style-src"]`, `assetProtocol` отключён.
- [x] CodeMirror 6: минимальная интеграция (`src/features/editor/CodeMirrorEditor.tsx`) — `minimalSetup`, `lineNumbers`, `EditorView.lineWrapping`; рендер и редактирование подтверждены runtime-проверкой.
- [x] IPC и генерация bindings: `src/bindings.ts` сгенерирован `tauri-specta` 2.0.0-rc.30 + `specta` 2.0.0-rc.29; команды `app_info`, `stage1_channel_spike`; DTO `AppInfo`, `AppError`, `ErrorCode`, `ErrorKind`, `Stage1ChannelMessage`.
- [x] Tauri Channels: typed (`Channel<Stage1ChannelMessage>`, 3 упорядоченных сообщения) и raw (`Channel<InvokeResponseBody>` → `ArrayBuffer`, 3 чанка). Raw-канал намеренно вне Specta-метаданных; типизированная обёртка — `src/services/app.ts`.
- [x] Заглушка custom protocol `cat-asset`: `http://cat-asset.localhost/stage1/pixel.png` (1×1 PNG, headers nosniff/no-store/CSP), проверена загрузкой через CSP `img-src`.
- [x] Compatibility spike: Tauri 2.13.1 + `tauri-build` 2.8.1 + `tauri-specta` 2.0.0-rc.30 + `specta` 2.0.0-rc.29 совместимы; версии зафиксированы точно (`=`) в `Cargo.toml`/lock; npm-версии зафиксированы в `package-lock.json`.
- [x] Скрипты: `dev`, `build`, `typecheck`, `test`, `test:rust`, `check:rust`, `fmt:rust`, `fmt:rust:write`, `clippy:rust`, `bindings`, `check:bindings`, `check:versions`, `verify:stage1`, `tauri`, `preview`.
- [x] Проверки этапа 1 (см. таблицу ниже).
- [x] `PROGRESS.md` создан; `docs/ROADMAP.md` отражает завершение этапа 1.

### Частично выполненные / незавершённые задачи этапа 1

Нет. Задачи следующих этапов намеренно не начинались.

### Проверки и результаты

Все проверки выполнены после переноса проекта в `C:\Users\arthu\Desktop\catsharp` (2026-12-26).

| Проверка | Команда / способ | Результат |
|---|---|---|
| Согласованность npm | `npm ls --depth=0`; сверка `package.json` ↔ `package-lock.json` ↔ `node_modules` | OK: 14 прямых пакетов, missing/invalid/extraneous отсутствуют |
| Версии приложения | `npm run check:versions` | OK: `0.1.0` в `package.json`, Cargo workspace, `tauri.conf.json` |
| TypeScript | `npm run typecheck` | OK, без ошибок |
| Frontend unit-тесты | `npm run test` (Vitest 5.1.2) | OK: 1 файл, 5/5 тестов |
| Frontend production build | `npm run build` | OK: 39 модулей, `dist/` собран; предупреждение Vite о chunk > 500 kB (не блокирует) |
| Bindings | `npm run check:bindings` | OK: сгенерированные bindings совпадают с `src/bindings.ts` |
| Rust format | `npm run fmt:rust` (`cargo fmt --all -- --check`) | OK |
| Rust check | `npm run check:rust` (`cargo check --workspace --all-targets`) | OK, 0 предупреждений |
| Rust tests | `npm run test:rust` (`cargo test --workspace`) | OK: `cat-core` 5/5, `cat-desktop` 2/2, остальные 0 тестов; doc-tests 0 |
| `cat-core` независимость от Tauri | `cargo check/test -p cat-core` в составе workspace; в `crates/cat-core/Cargo.toml` нет Tauri/React-зависимостей | OK |
| Tauri dev запуск | `npm run tauri dev` из `catsharp`, runtime-проверка через WebView2 CDP | OK: Vite 8.4.6 стартует, окно открывается, все 7 проб OK, CodeMirror редактируется |
| Tauri embedded debug | `npx tauri build --debug --no-bundle` → `target/debug/catsharp.exe` | OK: сборка и запуск, production CSP |
| Runtime-проба IPC/CSP/ACL | CDP-скрипт (вне репозитория) по `[data-probe]` | 7/7 OK: typed IPC; typed channel (3 упорядоченных); raw channel (`ArrayBuffer`); неизвестная команда отклонена; зарегистрированная, но не разрешённая команда отклонена ACL; inline script заблокирован CSP; `cat-asset` картинка загружена |
| CodeMirror | CDP: фокус `.cm-content` + `Input.insertText` | OK: редактор отрендерен, текст изменён (133 → 149 символов) |
| Негативный ACL-контроль | `stage1_unlisted_probe` зарегистрирована в `build.rs`/handler, отсутствует в `capabilities/main.json` | OK: вызов отклонён |

### Проблемы, обнаруженные в ходе работ, и исправления

1. **Путь проекта содержал `#` (`cat#`) — Vite/Vitest dev не работали.** Vite dev не мог разрезать module id с `#`; временный обходной junction/wrapper (`scripts/run-vite.mjs`, `resolve.preserveSymlinks`) позволял пройти Vitest, но optimizer Vite зависал/падал. Проект был перенесён в `C:\Users\arthu\Desktop\catsharp`; обходной wrapper и `preserveSymlinks` удалены, скрипты переведены на прямые `vite`/`vitest`. После переноса dev и сборка работают штатно.
2. **Vite CLI не находил главный бинарник Tauri** при наличии двух `[[bin]]` — добавлено `default-run = "catsharp"` в `src-tauri/Cargo.toml`.
3. **Tauri-build требовал `src-tauri/icons/icon.ico`** — создана временная raster-иконка (placeholder, синяя плитка с «c#»); финальный брендинг — к этапу релиза.
4. **Cargo warning об неиспользуемой зависимости `thiserror`** — зависимость удалена из workspace/`cat-core`; предупреждений нет.
5. **TypeScript не видел side-effect import CSS и был неиспользуемый helper** — добавлен `src/vite-env.d.ts`, helper удалён.
6. **Vite watcher выдавал EBUSY на `target/**` в `tauri dev`** — в `vite.config.ts` добавлен ignore `**/target/**`; production-сборка после изменения прошла.
7. **Прерванная переустановка npm-зависимостей** после экспериментов с Vite 6/7 — зависимости возвращены к согласованному набору (Vite 8.4.6, plugin-react 6.4.0, Vitest 5.1.2), `npm install` завершён, lock/installed синхронизированы.

### Принятые технические решения (в рамках свободы архитектуры)

- Точные версии: Tauri 2.13.1, tauri-build 2.8.1, tauri-specta 2.0.0-rc.30, specta 2.0.0-rc.29, specta-typescript 0.0.16; React 19.3.1, TypeScript 7.1.2, Vite 8.4.6, Vitest 5.1.2, CodeMirror 6.0.2, `@tauri-apps/api` 2.13.0, `@tauri-apps/cli` 2.13.1.
- `tauri-specta` признан совместимым для типизированных команд/DTO/typed channels. Raw `Channel<InvokeResponseBody>` не входит в Specta-метаданные и вызывается через единственную типизированную обёртку `src/services/app.ts` (предусмотренный архитектурой fallback только для raw-канала).
- Временные Stage 1 зонды (`stage1_channel_spike`, `stage1_raw_channel`, `stage1_unlisted_probe`, `Stage1Probe.tsx`, stub `cat-asset`) подлежат замене реальными контрактами на этапах 6–7/10–12; они не являются продуктовыми функциями.
- `src-tauri/permissions/autogenerated/*` и `src-tauri/gen/schemas/*` — генерируемые Tauri ACL-артефакты; не редактируются вручную.

### Оставшиеся риски и ограничения этапа 1

- Иконка приложения — placeholder.
- Vite build предупреждает о размере основного chunk > 500 kB (React + CodeMirror); оптимизация/ленивая загрузка — этап 13, не дефект этапа 1.
- Runtime-проверка выполнена через WebView2 CDP-скрипт (вне репозитория); в проект автоматический E2E не добавлялся (Q-35 не требует обязательных E2E).
- `npm run verify:stage1` как единая команда не запускался после переноса, но все входящие в него проверки выполнены и прошли по отдельности; перед этапом 2 его можно запустить для контроля.
- Архитектурные риски следующих этапов — в `docs/RISK_REGISTER.md`; на этапе 1 новых критических рисков нет.

### Следующий шаг (на момент завершения этапа 1)

**Этап 2 «Базовое окно и интерфейс»** — выполнен 2026-12-27 (см. раздел выше). Следующий этап — **Этап 3 «WinFs и файловая подсистема»** по `docs/ROADMAP.md`; не начинать без отдельного разрешения пользователя.
