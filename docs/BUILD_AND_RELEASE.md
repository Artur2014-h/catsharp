# cat# — Сборка и распространение

## 1. Окружение сборки (Windows 10/11 x64)

- Rust stable (канал фиксируется `rust-toolchain.toml`), MSVC build tools, Node.js LTS + npm, Tauri CLI 2 (devDependency), WebView2 Runtime для запуска.
- WiX Toolset требуется Tauri для MSI (ставится/кэшируется Tauri CLI); Visual C++ runtime линкуется статически (`build.windows.staticVCRuntime=true` по умолчанию).
- Точные версии пакетов фиксируются в `Cargo.lock`/`package-lock.json` после compatibility spike (этап 1). Никаких диапазонов в release-сборке.

## 2. Идентификаторы и каталоги

- Отображаемое имя: `cat#` (`productName`), exe: `catsharp.exe` (`mainBinaryName`), identifier: `com.catsharp.desktop`.
- Данные: `%LOCALAPPDATA%\com.catsharp.desktop\` через `app_local_data_dir()` — одинаково для MSI и portable. Portable не пишет рядом с exe.
- Иконки: `src-tauri/icons/{icon.svg,icon.png,icon.ico}` — минималистичный силуэт головы кота (синяя скруглённая плитка + белый силуэт) в едином стиле с UI-логотипом `CatLogoIcon`; `icon.png`/`icon.ico` 256×256, `bundle.active=false` (ресурсы используются debug/exe).

## 3. Debug

- `npm run tauri dev` (Vite dev server + debug Rust + devtools). Dev CSP может отличаться от production; release CSP проверяется отдельно.
- Debug использует тот же identifier; для изоляции данных dev допускается отдельный identifier/каталог (решение этапа 1, не влияет на продукт).

## 4. Release (подготовка MSI/portable и финальная упаковка — Planned — Stage 15)

**Фактически в Stage 1–7 / v0.7.0:** версия согласована в `package.json`, `Cargo.lock`/`Cargo.toml`, `tauri.conf.json`, `package-lock.json`; работают `npm run check:versions` и `npm run check:bindings`; `npm run build` = `tsc -b && vite build`; `bundle.active=false`; debug-сборка и runtime smoke выполнялись на Stage 5. MSI, portable, release-скрипты, `verify-build`, `--self-test` ещё **не реализованы**.

1. `npm run check:versions` — проверяет **три источника**: `package.json`, `Cargo.toml [workspace.package]` и `src-tauri/tauri.conf.json` (semver без ведущего `v`). `Cargo.lock` и `package-lock.json` этим скриптом **не проверяются**; их версии синхронизируются отдельно (Cargo/npm). Release не собирается при расхождении.
2. `npm run build` — **`tsc -b && vite build`** (production bundle; `typecheck` — `tsc -b --pretty false`).
3. `npm run check:bindings` — `src/bindings.ts` соответствует Rust-контрактам (запускает `cargo run -p cat-desktop --bin export-bindings`).
4. `npm run tauri build` (Planned — Stage 15):
   - **MSI (Windows Installer)** — `bundle.targets: ["msi"]` (в текущем `tauri.conf.json` ещё не настроено, `bundle.active=false`); per-user установка без admin (настройка WiX по умолчанию/явная), `upgradeCode` фиксируется в `tauri.conf.json` и не меняется между версиями; язык установщика — `en-US` (язык мастера установщика определяется MSI/ОС; это системный UI).
   - WebView2: `webviewInstallMode = downloadBootstrapper` по умолчанию; при отсутствии Runtime установщик загрузит bootstrapper (нужен интернет) — фиксируется в README. Offline runtime не входит в v1.
   - **Portable zip** — `catsharp.exe` + `README-portable.txt` (требования: Windows 10/11 x64 + WebView2 Evergreen). Собирается из release exe; portable не устанавливает Runtime и не пишет данные рядом с exe.
5. Артефакты копируются скриптом в `dist/release/<version>/` с `SHA256SUMS.txt`; `dist/` в `.gitignore` (Planned — Stage 15; скрипты `build-msi`/`build-portable` пока отсутствуют в `scripts/`).

## 5. Проверка собранных версий (Build Verification — Planned — Stage 15)

- `verify-build` (в `package.json`/`scripts/` пока отсутствует) проверяет: наличие MSI/portable zip, PE-версию `catsharp.exe` (`VersionInfo`), совпадение версии с `package.json`, запуск `catsharp.exe --self-test --report <temp>` из распакованного portable (без показа окна: инициализация путей/БД/настроек/версий, проверка WebView2/инструментов, запись JSON-отчёта, exit 0/1), SHA-256 всех артефактов, отсутствие в dist лишних файлов.
- Ручная проверка перед релизом: установка MSI на чистую Windows 10/11 (или VM), запуск, обновление поверх предыдущей версии (тот же upgradeCode), удаление; запуск portable на машине с/без WebView2; smoke-сценарий редактора/файлов/Git/терминала.
- Автоматизированного полноценного CI/CD, подписи кода и авто-публикации нет (Q-34). Скрипты запускаются локально; обязательные CI/CD и автоматическая публикация не добавляются.

## 6. Версия и каналы

**Канонический формат и хранение.** В `package.json`, `Cargo.toml [workspace.package]`, `tauri.conf.json`, `Cargo.lock`, `package-lock.json` и (в будущем) MSI/PE-метаданных хранится semver **без ведущего `v`** (`0.7.0`). Публичный тег, отображаемая версия и имя релиза используют префикс `v` (`v0.7.0`). `npm run check:versions` проверяет `package.json`, `Cargo.toml [workspace.package]` и `tauri.conf.json`; `Cargo.lock` и `package-lock.json` нужно синхронизировать отдельно (Cargo/npm) — скрипт их не проверяет.

**Pre-release (до первого стабильного релиза).** Формат `v0.{stage}.{hotfix}`:

- `0` — Pre-release;
- `stage` — номер завершённого этапа Roadmap;
- `hotfix` — номер исправления текущего этапа (начинается с `0`).

Примеры: после Stage 2 — `v0.2.0`; после Stage 3 — `v0.3.0`; hotfix UI Stage 3 — `v0.3.1`, `v0.3.2`, `v0.3.3`; после Stage 4 — `v0.4.0`; hotfix v0.4.1 — `v0.4.1`; после Stage 5 — `v0.5.0`; hotfix v0.5.1 — `v0.5.1`; hotfix v0.5.2 — `v0.5.2`; после Stage 6 — `v0.6.0`; после Stage 7 — `v0.7.0`. **Текущая версия проекта: `0.7.0` / `v0.7.0`** (Stage 5 завершён, hotfix v0.5.1–v0.5.2 завершены, Stage 6 реализован 2026-12-28, версия обновлена с `0.5.2` до `0.6.0`; Stage 7 «Терминал» завершён 2026-12-28, версия обновлена с `0.6.0` до `0.7.0`; следующий объединённый Stage 8–9 «Tool Views + Git + Diff» не начат).

**Переход на Release.** Не выполняется автоматически. После завершения Stage 15 проводятся проверки готовности первого релиза; только при отдельном утверждении первого стабильного релиза версия меняется с pre-release на **`v1.0.0`** (semver в файлах — `1.0.0`). До утверждения сохраняется pre-release-нумерация.

**После первого релиза.** Формат `v1.{release}.{hotfix}`:

- первый релиз — `v1.0.0`;
- первое исправление — `v1.0.1`, второе — `v1.0.2`;
- следующий полноценный релиз — `v1.1.0`; его исправление — `v1.1.1`.

Номер Stage после перехода на Release в версии больше не используется; этапы разработки и номера релизов ведутся отдельно.

**Прочее.** MSI version выводится из semver (major/minor ≤255, patch ≤65535 — ограничение MSI учитывается при bump). Отображение версии: «О программе»/строка состояния/диагностика/`--version`/self-test с префиксом `v`. Каналов обновлений и downgrade-логики нет.

## 7. Обновления (Q-29) — Planned — Stage 12

- В Stage 1–5 `check_update`/`open_external_url` и проверка обновлений отсутствуют. Приложение не устанавливает обновления. `check_update` читает статический HTTPS manifest (схема — DATABASE.md) и предлагает скачать новую версию через браузер.
- URL manifest задаётся compile-time (`UPDATE_MANIFEST_URL`); до предоставления URL релизный чек-лист фиксирует `NotConfigured`. Хостинг manifest/установщиков и URL — открытый вопрос D-02 (Stage 12/15), не блокирует разработку.
- Подпись кода и manifest не обязательны; SHA-256 установщика публикуется рядом для ручной проверки. Обязательные CI/CD и автоматическая публикация не предусмотрены.

## 8. Ресурсы и упаковка

- Frontend встраивается Tauri (`frontendDist: ../dist`), отдельных runtime-файлов не требуется.
- Rust backend и frontend — один exe; внешние инструменты (git — Planned Stage 8–9 «Tool Views + Git + Diff», formatters — Stage 4, WebView2) в поставку не входят, обнаруживаются в системе.
- Release-профиль: LTO, strip, opt-level по результатам замеров; без паники при штатных ошибках (panic hook + лог).
- Лицензии/уведомления зависимостей — по необходимости при публикации; не влияет на архитектуру.
