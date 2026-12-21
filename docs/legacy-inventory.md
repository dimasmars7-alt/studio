# TARUSOV Planner — legacy inventory

Дата проверки: 2026-12-06

## Утверждённая система

- Единая визуальная база: `src/styles.css` + актуальные feature-слои и `src/tarusov-brand.css`.
- Рабочая оболочка аккаунта: `src/planner-design.css`, `src/workspace-unified.css` и точечные account/settings-слои.
- Контент-план: `planner.html` с `src/planner.css`, topic/editor/reference слоями и `src/workspace-shell.js`.
- PWA-вход: `index.html`, `planner.html`, `client-access.html`, `invite.html`, `public.html`, `admin.html`.

## Найдено

| Область | Наблюдение | Решение на этом этапе |
| --- | --- | --- |
| Service worker | В precache отсутствовали части текущих HTML/CSS/JS-зависимостей | Добавлен полный список локальных entrypoint-зависимостей, версия кэша повышена |
| Offline fallback | `caches.match()` вызывался с несколькими аргументами; API принимает один request/options | Fallback переписан на последовательную проверку cached request и `index.html` |
| CSS | `planner-v2`, `planner-v3`, `planner-reference` и `workspace.css` реально импортируются planner-экранами | Не удалять до отдельной проверки селекторов и визуальных сценариев |
| CSS | `workspace-unified.css` был подключён только к части entrypoint’ов | Зафиксировать подключение и проверить экранно перед унификацией |

## Кандидаты на удаление после проверки

`src/planner-v2.css`, `src/planner-v3.css`, `src/planner-reference.css`, `src/workspace.css` и связанные feature-слои нельзя считать неиспользуемыми: они подключены HTML и/или импортируются runtime-модулями. Удаление отложено до отдельного dependency/visual pass.

## Проверки

- `npm test` — зелёный baseline.
- `npm run check` — после исправления PWA должен включать site, syntax и PWA integrity checks.
