# Мультики-бот 🎬

Автоматически делает короткие смешные мультики для детей и присылает их в Telegram на проверку.
После кнопки «Опубликовать» ролик выходит в Instagram Reels и YouTube Shorts в 08:00 или 20:00.

```
Supabase (таймер) → Vercel /api/dispatch → GitHub Actions
   → Gemini пишет сценарий → Gemini озвучивает → Chrome + ffmpeg монтируют
   → Telegram: ✅ Опубликовать / 🔄 Переделать / 🗑 Удалить
   → 08:00 и 20:00: Instagram + YouTube
```

## Где что лежит

| Папка | Что делает |
|---|---|
| `api/` | Функции Vercel: `dispatch` (запуск рендера), `telegram` (кнопки бота), `publish` (публикация), `setup` (подключение бота) |
| `scripts/` | Рендер в GitHub Actions: `generate.mjs` — весь процесс, `gemini.mjs` — сценарий и озвучка, `render.mjs` — монтаж |
| `render/scene.html` | Рисовка героев, фонов и анимаций |
| `lib/` | Общий код: база, Telegram, Instagram, YouTube |
| `supabase/cron.sql` | Таймеры |

## Секреты

**GitHub → Settings → Secrets and variables → Actions:**
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`

**Vercel → Project → Settings → Environment Variables:**
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`,
`TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`, `GITHUB_REPO` (например `username/reels-bot`), `GITHUB_TOKEN`

Позже для публикации: `IG_USER_ID`, `IG_ACCESS_TOKEN`, `YT_CLIENT_ID`, `YT_CLIENT_SECRET`, `YT_REFRESH_TOKEN`.

## Команды бота

- `/new` — сделать мультик сейчас
- `/queue` — что в очереди
- `/publish` — опубликовать следующий одобренный сейчас
- `/cancel` — отменить ввод комментария к переделке

## Проверка монтажа без ключей

```
npm install
npm run render:test   # появится out/test.mp4
```
