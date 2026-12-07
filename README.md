# BON4IK

**Telegram Mini App for learning to trade on live Bybit market data.** Real-time charts, order book and trades for crypto and stocks; a demo account with spot and futures (leverage, stop-loss, take-profit, liquidation); a step-by-step course with quizzes and exams; duels, weekly tournaments and a rating. Optional real trading through the user's own Bybit API key. Built with React + TypeScript (Vite), Vercel serverless functions and Supabase.

**Живая версия:** [bon4ik.vercel.app](https://bon4ik.vercel.app) — в Telegram открывается через бота, в браузере работает в гостевом режиме.

<p align="center">
  <img src="docs/onboarding.jpg" width="260" alt="Первый экран">
  <img src="docs/markets.jpg" width="260" alt="Рынки">
  <img src="docs/asset.jpg" width="260" alt="Экран монеты с графиком и разбором">
</p>

## Что это и для кого

Тренажёр трейдинга для новичков прямо в Telegram. Цены, свечи и стакан — настоящие, с Bybit в реальном времени, а деньги — демо: можно ошибаться без риска. Курс ведёт от «что такое свеча» до фьючерсов и управления риском, а каждую ошибку в тесте разбирает отдельно.

## Возможности

- **Рынки.** Спот, фьючерсы и акции Bybit: поиск, подборки (топ, растут, нейросети, избранное), цена и изменение за 24 часа в реальном времени.
- **Экран инструмента.** Свечной график (1м — 1д) с уровнями и EMA 20/50/200, стакан и лента сделок по WebSocket, короткий разбор «что сейчас происходит» с подсказками к каждому признаку.
- **Демо-счёт.** Рыночные и лимитные ордера, плечо, стоп-лосс и тейк-профит, ликвидация, комиссии мейкера и тейкера. Пока приложение закрыто, стопы и лимитки проверяются по свечам за пропущенное время и на сервере.
- **Обучение.** 9 модулей и 46 коротких уроков с карточками, тестами и экзаменами, разборы исторических обвалов, глоссарий, тренажёры «Найди уровень» и «Что было дальше?», журнал сделок и работа над ошибками.
- **Соревнование.** Дуэли на одних и тех же отрезках истории, недельный турнир, рейтинг, достижения, карточки результата для историй.
- **Бот.** Напоминания об экономических событиях, утренний план на день, ценовые оповещения, сводка недели.
- **Реальный счёт (по желанию).** Подключение API-ключа Bybit (хранится только в зашифрованном виде, AES-256-GCM), просмотр баланса и позиций, ордера с обязательным стоп-лоссом (убрать его нельзя, только передвинуть) и дневным лимитом убытка. Есть тестовая сеть Bybit.

## Стек

| Часть | Технологии |
|---|---|
| Клиент | React 18, TypeScript, Vite, [lightweight-charts](https://github.com/tradingview/lightweight-charts), Telegram WebApp API |
| Сервер | Vercel Serverless Functions (`api/`), проверка подписи Telegram `initData` |
| Данные | Supabase (Postgres, REST, `pg_cron` + `pg_net` для расписания, Storage для видео) |
| Рынок | Bybit API v5: REST и публичный WebSocket |
| Картинки | satori + resvg — карточки результата для «поделиться» |
| Тесты | Vitest, Testing Library, jsdom |

## Запуск локально

Нужен Node.js 20+.

```bash
npm install
cp .env.example .env   # заполнить, см. ниже
npm run dev            # http://localhost:5173
```

В режиме разработки Vite сам отдаёт серверные функции из `api/`, а вход работает без подписи Telegram: приложение можно открыть в обычном браузере. Рынки, графики и демо-счёт работают и без `.env` — им хватает открытого API Bybit; профилю, рейтингу, дуэлям и боту нужен Supabase.

Для серверной части:

1. Создайте проект в Supabase и выполните миграции из `supabase/migrations` по порядку (`0001` … `0017`).
2. Создайте бота в @BotFather и поставьте вебхук на `<APP_URL>/api/bot` с `secret_token` = `WEBHOOK_SECRET`.
3. Расписание (`supabase/migrations/0002_cron.sql`) вызывает `/api/cron` из Supabase. Секрет хранится в Vault.

```bash
npm test         # тесты
npm run build    # проверка типов и сборка в dist/
```

### Переменные окружения

Полный шаблон — в [`.env.example`](.env.example). Все переменные нужны только серверным функциям.

| Переменная | Зачем |
|---|---|
| `SUPABASE_URL` | адрес проекта Supabase |
| `SUPABASE_SECRET_KEY` | секретный ключ Supabase (только сервер) |
| `BOT_TOKEN` | токен бота; им же проверяется подпись `initData` |
| `BOT_USERNAME` | имя бота без @ (ссылки-приглашения) |
| `WEBHOOK_SECRET` | секрет вебхука бота |
| `OWNER_ID` | Telegram ID владельца (служебные уведомления) |
| `APP_URL` | адрес Mini App |
| `CRON_SECRET` | секрет для `/api/cron` |
| `REAL_MASTER_KEY` | 32 байта в base64 — шифрование API-ключей Bybit |

## Структура проекта

```
api/                  серверные функции Vercel: бот, cron, профиль, дуэли, турнир, реальный счёт
  _lib/               общий код сервера: Supabase, Telegram, Bybit, шифрование, тексты бота
src/
  app/                маршруты, навигация, deep links, обучающий тур
  bybit/              REST и WebSocket Bybit, хуки рынка
  demo/               движок демо-счёта: ордера, позиции, ликвидации, статистика
  analysis/           индикаторы, уровни, разбор графика, сканер
  learn/              курс: модули, уроки, тесты, экзамены, достижения
  screens/            экраны приложения
  components/         общие компоненты: графики, стакан, тесты, карточки
supabase/migrations/  схема базы и расписание
docs/                 скриншоты для README
```

## Деплой

Vercel (регион `fra1`): `npm run build` собирает клиент в `dist/`, файлы из `api/` становятся функциями. Тесты из `api/` в выкладку не попадают (`.vercelignore`): тариф Hobby ограничивает число функций.

---

© 2026 vladliutych-art. Все права защищены: код открыт для просмотра, лицензия на использование не предоставляется.
