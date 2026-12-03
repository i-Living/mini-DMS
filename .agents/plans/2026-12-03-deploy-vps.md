# Деплой mini-DMS на VPS — план

**Цель:** автоматический деплой sibedge-lab на тот же VPS (`46.149.68.8`), по образцу `ai-job-searcher`:
GitHub Actions собирает образы → GHCR → job по SSH обновляет `/app` и перезапускает compose → health-check.
Публичный адрес — поддомен `devyourmind.ru` с TLS от хостового nginx+certbot.

**Статус:** план, ничего не выполнено. Черновик предыдущей ручной попытки откачен полностью.

---

## 1. Что берём у ai-job-searcher (их фактический пайплайн)

Проверено по `~/dev/ai-job-searcher` и `/app/ai-job-searcher`:

| Элемент | Как у них | Что делаем у нас |
|---|---|---|
| Сборка | `Dockerfile` (bun/Next), build на раннере GitHub | `Dockerfile` с двумя таргетами `api` и `web` |
| Реестр | GHCR `ghcr.io/i-living/ai-job-searcher:{sha,latest}` | `ghcr.io/i-living/mini-dms-api` и `-web`, те же два тега |
| Workflow | `.github/workflows/deploy.yml`: `build-and-push` → `deploy` (appleboy/ssh-action) → `cleanup-ghcr` | та же тройка job'ов, сборка матрицей по таргетам |
| Сервер | `git clone` в `/app/<repo>` при первом деплое, дальше `checkout -f -B main origin/main`; `.env` пишется из GitHub Secrets | то же, каталог `/app/sibedge-lab` |
| Compose | базовый `docker-compose.yml` (build + dev) и `docker-compose.prod.yml` (только `image:` + порты) | та же пара файлов |
| Миграции | отдельный сервис `migrate` (`restart: no`, `depends_on: service_completed_successfully`) | отдельный сервис `migrate` на образе api (в образе есть `sequelize-cli`) |
| Health | `curl -sf http://localhost:8083/api/health`, 15 попыток × 2 c | `curl -sf http://127.0.0.1:3001/health` (api; у web нет `/health`); у нас `/health` **без** префикса `/api` |
| Публикация | приложение слушает `0.0.0.0:8083`, хостовый nginx проксирует домен | `127.0.0.1:8084` (web) и `127.0.0.1:3001` (api), хостовый nginx режет `/api/`, `/docs`, `/health` → api, остальное → web |
| Уборка | `docker image prune -f`, `builder prune --filter until=168h`, GHCR cleanup до 5 версий | то же |
| Секреты | в GitHub Secrets, API их не отдаёт (403 у нашего PAT) | список ниже, заводит владелец в UI |

---

## 2. Текущее состояние и ограничения

**Репозиторий** `i-Living/mini-DMS` (`~/dev/sibedge-lab`, ветка `main`, `115ac1f`):
- нет `.github/` (ни CI, ни деплоя), нет `Dockerfile`, нет `.dockerignore`;
- `docker-compose.yml` есть, но только база (`127.0.0.1:5432:5432`, локальная разработка);
- в `AGENTS.md` §«Вне рамок» и в README прямо записано, что CI и деплой не делаем → **план расходится со спекой, нужно решение владельца** (п. 4.1);
- сборка проверена: `npm run build` проходит (tsc для api + vite для web), api стартует из `api/dist/server.js`.

**VPS** (`deployer@46.149.68.8`, docker без sudo, sudo — только у владельца):
- занято: `127.0.0.1:3000` (backend CognitiveLens), `0.0.0.0:5432` (его Postgres), `127.0.0.1:8080`, `0.0.0.0:8083` (ai-job-searcher);
- свободно и предназначено нам: **8084** (web), **3001** (api);
- 3.8 ГБ RAM / 34 ГБ диска — сборка образов на VPS нежелательна, поэтому сборка только в CI, на сервере `pull`;
- хостовый nginx (`/etc/nginx/sites-enabled/`) + certbot, домены `cognitivelens.ru`, `devyourmind.ru`, `jobs.devyourmind.ru`;
- **hairpin NAT**: контейнер не достаёт публичный IP хоста (`UND_ERR_CONNECT_TIMEOUT`), поэтому SSR-запросы веба **нельзя** направлять на публичный URL — это ломает загрузку страниц (проверено: ответ 21 c вместо 0.1 c, 499 в логах nginx). Отсюда п. 4.2.

**Инструменты:**
- PAT `i-Living` не имеет доступа к `actions/secrets` (403) → секреты заводит владелец;
- тот же PAT, по опыту, блокирует `.github/workflows/` при пуше → первый пуш workflow может упасть 403 (риск R1);
- `gh` на Linux-хосте авторизован (запросы проходят, кроме запрещённых прав).

---

## 3. Целевая схема

```
интернет → nginx хоста (443, TLS certbot, server_name sed.<домен>)
              ├─ /api/, /docs, /health ─→ 127.0.0.1:3001  (контейнер api:3000)
              └─ всё остальное         ─→ 127.0.0.1:8084  (контейнер web:3000)

compose (проект sibedge-lab; все сервисы в одной сети, наружу только два порта на localhost):
  db       postgres:16-alpine, порт НЕ публикуется, том sed-data
  migrate  образ api, команда `npm run db:migrate --workspace api`, restart: no
  api      образ api, API_PORT=3000, DATABASE_URL=...@db:5432/sed
  web      образ web, PUBLIC_API_URL=http://api:3000 (только SSR), ORIGIN=https://<домен>, PORT=3000
```

Футер больше не показывает адрес API (удалён 2026-12-04), поэтому публичный адрес API вебу не нужен:
SSR ходит на `api:3000` по внутренней сети compose, а наружу публикуется только веб через nginx.

Образы собираются в CI из одного `Dockerfile` двумя таргетами (`api`, `web`) и публикуются в GHCR.
`docker-compose.yml` — для локальной разработки (build), `docker-compose.prod.yml` — только `image:`
+ порты + логирование, накладывается поверх (`-f docker-compose.yml -f docker-compose.prod.yml`).

---

## 4. Решения, которые нужны от владельца до кода

1. **Деплой вообще.** `AGENTS.md` §«Вне рамок» и README перечисляют «CI, деплой» как не-цель. Разрешаешь
   вынести их из «вне рамок» и записать раздел «Деплой» в README? (иначе код и спека противоречат друг другу)
2. **Домен.** Предлагаю `sed.devyourmind.ru` (A-запись на `46.149.68.8`). Нужно: подтвердить имя и
   сделать запись в DNS (у меня нет доступа к панели). Без домена деплой работает по `http://46.149.68.8:8084`,
   но тогда нет TLS и публичный порт открыт всем.
3. **Адрес API для SSR — решено: A.** Футер с адресом API удалён (владелец, 2026-12-04), поэтому
   `PUBLIC_API_URL=http://api:3000` внутри compose: SSR ходит по внутренней сети, наружу API не нужен.
   Вариант B (`API_URL` из `$env/dynamic/private` + `setApiBase()`) не нужен.
4. **Секреты.** Заводит владелец в UI: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (приватный ключ deploy),
   `VPS_PORT`, `POSTGRES_PASSWORD`. Плюс `GITHUB_TOKEN` даётся автоматически workflow'ом.

---

## 5. Фазы работ

Все изменения — веткой от `main` и PR (`feat/deploy-vps`); мерж — по слову владельца. Ничего не пушим
напрямую в `main`, кроме документации, если владелец разрешит.

### Фаза 1. Образы и compose (локально проверяется целиком)

**Файлы:**
- создать `.dockerignore` — `node_modules`, `.git`, `.svelte-kit`, `dist`, `build`, `designs`, `.env*`;
- создать `Dockerfile` — стадии: `deps` (`npm ci` по трём `package.json`) → `build` (`npm run build`
  обоих воркспейсов) → `api` (CMD миграции не запускает: миграции в отдельном сервисе) → `web`
  (`node build/index.js`, `PORT/HOST` из env);
- создать `docker-compose.yml` — db + migrate + api + web с `build: target:`, db без публикации порта;
- создать `docker-compose.prod.yml` — `image: ghcr.io/i-living/mini-dms-{api,web}:${IMAGE_TAG:-latest}`,
  порты `127.0.0.1:3001:3000` (api) и `127.0.0.1:8084:3000` (web), `restart: unless-stopped`,
  `logging` json-file 10m×3, `depends_on: migrate: service_completed_successfully`;
- создать `deploy/env.example` — образец `.env` (в `.gitignore` он попадает как `.env.*`).

**Проверка (локально, не на VPS):**
```bash
docker compose -p sedl -f docker-compose.yml up -d --build   # db+migrate+api+web
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8084/         # 200
curl -s http://127.0.0.1:3001/api/documents                             # []
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3001/docs
docker compose -p sedl down -v && docker rmi sedl-api sedl-web sedl-migrate
```

### Фаза 2. Не требуется (выбран вариант A)

Адрес API для SSR берётся из `PUBLIC_API_URL=http://api:3000`, футер адрес не показывает.
`hooks.server.ts` и `setApiBase()` не нужны.

### Фаза 3. Workflow деплоя

**Файл:** создать `.github/workflows/deploy.yml` (по образцу их файла):

- `on: push: branches: [main]` + `workflow_dispatch`;
- job `build-and-push`: `strategy.matrix.target: [api, web]`, `docker/build-push-action` с
  `target: ${{ matrix.target }}`, теги `ghcr.io/i-living/mini-dms-${{ matrix.target }}:${{ github.sha }}`
  и `:latest`, `cache-from/to: type=gha`;
- job `deploy` (`needs: build-and-push`, `appleboy/ssh-action@v1.2.5`), скрипт:
  1. `git clone` в `/app/sibedge-lab`, если каталога нет; иначе `fetch origin main` + `checkout -f -B main origin/main`;
  2. `.env` из секретов (`: "${POSTGRES_PASSWORD:?...}"` — падать, если пусто), `chmod 600`;
  3. `docker login ghcr.io` (3 попытки), `docker compose pull` (3 попытки);
  4. `up -d --force-recreate` (migrate отработает до api/web);
  5. health: 15×2 c на `http://127.0.0.1:3001/health` (api; 8084 — это web, у него нет `/health`);
     иначе печать `ps`/`logs` и `exit 1`;
  6. `docker image prune -f`, `builder prune --until=168h`, `docker system df`;
  7. `trap on_error` — при падении печатать статус контейнеров и последние логи;
- job `cleanup-ghcr`: `actions/delete-package-versions@v5`, `min-versions-to-keep: 5`, для обоих пакетов.

**Проверка:** `workflow_dispatch` на ветке (не на `main`) — dry-run сборки; job `deploy` выполнять
только после мержа, иначе он перезапишет прод старой веткой.

### Фаза 4. Хостовый nginx: TLS и авторизация (одноразово, нужен sudo владельца)

Авторизация — на периметре (решение владельца): своих ролей у приложения нет, поэтому nginx закрывает
**все** location, включая API и Swagger. Пользователи — в `.htpasswd`, секрет в репозиторий не попадает.

1. Пользователь: `sudo htpasswd -c /etc/nginx/.htpasswd sed` (пакет `apache2-utils`). Второй и далее —
   без `-c`, иначе файл перезапишется.
2. Файл `/etc/nginx/sites-available/sed`:

```nginx
server {
    listen 80;
    server_name sed.devyourmind.ru;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 301 https://$host$request_uri; }
}
```

затем `certbot --nginx -d sed.devyourmind.ru`, после чего блок 443 привести к виду:

```nginx
server {
    listen 443 ssl http2;
    server_name sed.devyourmind.ru;

    server_tokens off;
    auth_basic "mini-DMS";
    auth_basic_user_file /etc/nginx/.htpasswd;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;
    add_header Referrer-Policy no-referrer always;
    add_header Strict-Transport-Security "max-age=31536000" always;

    # proxy_params даёт Host, X-Real-IP, X-Forwarded-For и X-Forwarded-Proto:
    # без них SvelteKit отклонит form action как cross-site.
    location /api/   { proxy_pass http://127.0.0.1:3001; include /etc/nginx/proxy_params; }
    location /docs   { proxy_pass http://127.0.0.1:3001; include /etc/nginx/proxy_params; }
    location = /health { proxy_pass http://127.0.0.1:3001; include /etc/nginx/proxy_params; }
    location /       { proxy_pass http://127.0.0.1:8084; include /etc/nginx/proxy_params; }
}
```

3. `sudo nginx -t && sudo systemctl reload nginx`.

Важно:
- `auth_basic` на уровне server закрывает всё, включая `/api/`, `/docs` и `/health`. Health-check в
  workflow ходит напрямую на `127.0.0.1:3001`, поэтому auth ему не мешает; если когда-нибудь проверять
  через nginx — вывести `/health` из-под auth (`auth_basic off; allow 127.0.0.1; deny all;`).
- SSR веб-контейнера ходит на `http://api:3000`, а не через nginx: `fetch` не принимает креды в URL
  (проверено: `TypeError: Request cannot be constructed from a URL that includes credentials`), а
  заголовок `Authorization` мы не передаём. Поэтому `/api/` может быть закрыт, не ломая страницы.
- Браузер спросит логин/пароль один раз; curl и приёмка — с `-u user:pass` (фазы 5–6).
- Basic auth — это периметр, не роли: любой вошедший может и согласовать, и подписать. Так и задумано.

`nginx -t && systemctl reload nginx` — руками владельца или по его sudo-паролю через `request_secret`.

### Фаза 5. Первый деплой

1. Секреты в UI (п. 4.4).
2. PR → мерж в `main` → workflow `Deploy mini-DMS` стартует сам.
3. Если PR-workflow не стартует из-за прав PAT (R1) — пуш workflow делает владелец, дальше как обычно.

**Проверка (снаружи, не на сервере):**
```bash
curl -s -o /dev/null -w 'без кред: %{http_code}\n' https://sed.devyourmind.ru/     # 401
curl -s -u sed:ПАРОЛЬ -o /dev/null -w 'root=%{http_code} t=%{time_total}\n' https://sed.devyourmind.ru/
curl -s -u sed:ПАРОЛЬ https://sed.devyourmind.ru/health
curl -s -u sed:ПАРОЛЬ https://sed.devyourmind.ru/api/documents      # []
curl -s -u sed:ПАРОЛЬ -o /dev/null -w '%{http_code}\n' https://sed.devyourmind.ru/docs/json
curl -sI https://sed.devyourmind.ru/ | grep -Ei 'strict-transport|x-frame|x-content|referrer'
```

### Фаза 6. Приёмка на проде

Прогнать 8 сценариев из AGENTS §Приёмка против публичного адреса (форма создания → `submit` → два
согласования → `sign` → 409 на повтор, `Idempotency-Key`), плюс `/process` (BPMN рисуется, шаг
подсвечен) и `/docs` в браузере. Адрес под basic auth: браузер спросит логин, для скриптов —
`curl -u sed:ПАРОЛЬ` / `ACCEPTANCE_API_URL=https://sed:ПАРОЛЬ@…` не сработает (креды в URL `fetch`
запрещены) — передавать `Authorization` заголовком. Результат — запись в `docs/acceptance-protocol.md`
(с пометкой, что прогон по прод-адресу).

### Фаза 7. Документация

- README: раздел «Деплой» (схема, необходимые секреты, команда ручного отката);
- AGENTS.md: убрать «CI, деплой» из «Вне рамок», добавить пункт в «Команды» и грабли (hairpin, `/health`
  без `/api`, занятые порты VPS);
- `docs/PLAN.md` §9 — строка этапа «деплой» со ссылкой на план (если владелец согласен).

---

## 6. Риски и обходы

- **R1. PAT не даёт пушить `.github/workflows/`.** Проверить на первом пуше; при 403 — владелец
  добавляет файл через веб-UI или выдаёт токену право *Workflows: write*. Обходной путь на время:
  workflow кладётся отдельным коммитом, который делает владелец.
- **R2. Секреты не читаются по API (403).** Ничего не автоматизируем: список имён и значений даёт
  владелец. Проверка — первый успешный `deploy` job.
- **R3. Hairpin NAT.** SSR не должен ходить на публичный URL: выбран вариант A,
  `PUBLIC_API_URL=http://api:3000`. Признак ошибки — `/` отвечает > 5 c, в логах nginx 499.
- **R4. Порт 5432 занят чужим Postgres.** Наш db не публикует порт вообще (только `expose`), в
  `docker-compose.prod.yml` — никаких `ports` у db.
- **R5. Мало RAM (3.8 ГБ).** Сборка только в CI; на VPS — `pull` + `up`. Fallback «собирать локально»
  из их workflow **не переносим**.
- **R6. Миграции в проде.** `migrate` — отдельный сервис с `restart: no`; при падении миграции
  `api`/`web` не поднимутся (`depends_on: service_completed_successfully`), job упадёт на health-check.
  Откат схемы — `npm run db:migrate:undo` вручную (в workflow не автоматизируем).
- **R7. GHCR приватность.** Репозиторий публичный, но пакет может быть приватным; pull идёт с
  `GITHUB_TOKEN` через `docker login`, как у них. Если решим публичный пакет — логин не нужен, но
  оставляем для единообразия.
- **R8. Откат.** Тег `:${sha}` остаётся в GHCR: `IMAGE_TAG=<старый sha> docker compose -f ... pull && up -d`
  в `/app/sibedge-lab`. Команда попадает в README.
- **R9. OpenAPI `servers: http://localhost:3000`.** В проде Try-it-out в `/docs` будет ходить на
  localhost. Не блокер; отдельной задачей можно брать адрес из env.
- **R10. Basic auth — периметр, не роли.** Логин один (или несколько) на всех; любой вошедший может
  согласовать и подписать. Пароль живёт только в `/etc/nginx/.htpasswd`, ротация — вручную, в
  репозиторий и `.env` не попадает. Если понадобится разделение по ролям — это уже изменение рамки
  (S-1 в `docs/AUDIT.md`), отдельная задача.

---

## 7. Критерии готовности

- [ ] `git push` в `main` запускает workflow, оба образа появляются в GHCR с тегами `sha` и `latest`;
- [ ] job `deploy` обновляет `/app/sibedge-lab`, миграции применяются, health-check зелёный;
- [ ] `https://sed.devyourmind.ru` без кред отдаёт 401, с кредами — 200; `/api/documents`,
      `/docs`, `/docs/json`, `/health` отвечают 200 с `-u`;
- [ ] заголовки HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` присутствуют;
- [ ] все 8 сценариев приёмки проходят на прод-адресе, повторная подпись — 409;
- [ ] повторный деплой без изменений кода проходит идемпотентно (миграции — «No migrations were executed»);
- [ ] откат на предыдущий `sha` описан и проверен хотя бы один раз;
- [ ] README/AGENTS обновлены, «деплой» больше не числится во «вне рамок»;
- [ ] на VPS свободны чужие сервисы: CognitiveLens, ai-job-searcher, game/immich/jellyfin не задеты.
