# cat# — PROGRESS

Обновлено: 2026-12-26
Текущая рабочая директория: `C:\Users\arthu\Desktop\catsharp`

## Текущий этап Roadmap

**Этап 1 «Подготовка проекта» — ЗАВЕРШЁН (14/14 задач, 100% этапа).**
**Этап 2 «Базовое окно и интерфейс» — НЕ НАЧАТ.**

Общий прогресс Roadmap: **1/15 этапов завершён (6,7%)** — считается по полностью завершённым и проверенным этапам.

## Выполненные задачи этапа 1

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

## Частично выполненные / незавершённые задачи этапа 1

Нет. Задачи следующих этапов намеренно не начинались.

## Проверки и результаты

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

## Проблемы, обнаруженные в ходе работ, и исправления

1. **Путь проекта содержал `#` (`cat#`) — Vite/Vitest dev не работали.** Vite dev не мог разрезать module id с `#`; временный обходной junction/wrapper (`scripts/run-vite.mjs`, `resolve.preserveSymlinks`) позволял пройти Vitest, но optimizer Vite зависал/падал. Проект был перенесён в `C:\Users\arthu\Desktop\catsharp`; обходной wrapper и `preserveSymlinks` удалены, скрипты переведены на прямые `vite`/`vitest`. После переноса dev и сборка работают штатно.
2. **Vite CLI не находил главный бинарник Tauri** при наличии двух `[[bin]]` — добавлено `default-run = "catsharp"` в `src-tauri/Cargo.toml`.
3. **Tauri-build требовал `src-tauri/icons/icon.ico`** — создана временная raster-иконка (placeholder, синяя плитка с «c#»); финальный брендинг — к этапу релиза.
4. **Cargo warning об неиспользуемой зависимости `thiserror`** — зависимость удалена из workspace/`cat-core`; предупреждений нет.
5. **TypeScript не видел side-effect import CSS и был неиспользуемый helper** — добавлен `src/vite-env.d.ts`, helper удалён.
6. **Vite watcher выдавал EBUSY на `target/**` в `tauri dev`** — в `vite.config.ts` добавлен ignore `**/target/**`; production-сборка после изменения прошла.
7. **Прерванная переустановка npm-зависимостей** после экспериментов с Vite 6/7 — зависимости возвращены к согласованному набору (Vite 8.4.6, plugin-react 6.4.0, Vitest 5.1.2), `npm install` завершён, lock/installed синхронизированы.

## Принятые технические решения (в рамках свободы архитектуры)

- Точные версии: Tauri 2.13.1, tauri-build 2.8.1, tauri-specta 2.0.0-rc.30, specta 2.0.0-rc.29, specta-typescript 0.0.16; React 19.3.1, TypeScript 7.1.2, Vite 8.4.6, Vitest 5.1.2, CodeMirror 6.0.2, `@tauri-apps/api` 2.13.0, `@tauri-apps/cli` 2.13.1.
- `tauri-specta` признан совместимым для типизированных команд/DTO/typed channels. Raw `Channel<InvokeResponseBody>` не входит в Specta-метаданные и вызывается через единственную типизированную обёртку `src/services/app.ts` (предусмотренный архитектурой fallback только для raw-канала).
- Временные Stage 1 зонды (`stage1_channel_spike`, `stage1_raw_channel`, `stage1_unlisted_probe`, `Stage1Probe.tsx`, stub `cat-asset`) подлежат замене реальными контрактами на этапах 6–7/10–12; они не являются продуктовыми функциями.
- `src-tauri/permissions/autogenerated/*` и `src-tauri/gen/schemas/*` — генерируемые Tauri ACL-артефакты; не редактируются вручную.

## Оставшиеся риски и ограничения этапа 1

- Иконка приложения — placeholder.
- Vite build предупреждает о размере основного chunk > 500 kB (React + CodeMirror); оптимизация/ленивая загрузка — этап 13, не дефект этапа 1.
- Runtime-проверка выполнена через WebView2 CDP-скрипт (вне репозитория); в проект автоматический E2E не добавлялся (Q-35 не требует обязательных E2E).
- `npm run verify:stage1` как единая команда не запускался после переноса, но все входящие в него проверки выполнены и прошли по отдельности; перед этапом 2 его можно запустить для контроля.
- Архитектурные риски следующих этапов — в `docs/RISK_REGISTER.md`; на этапе 1 новых критических рисков нет.

## Следующий шаг

**Этап 2 «Базовое окно и интерфейс»** по `docs/ROADMAP.md`: layout (меню/панели/статус), CSS-токены light/dark/system, i18n-каркас RU/EN, toast/modal, close-перехват Rust + `app:close-requested` + таймаут, восстановление окна по SQLite. Не начинать без переключения/подтверждения пользователя.
