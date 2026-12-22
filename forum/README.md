# College Forum Mini App

React + Vite frontend prototype for the college forum, designed to run as a Telegram Mini App.

## Current prototype

- VK-inspired responsive layout
- Global news feed and group-feed filter
- Communities page
- Profile placeholder
- Short-video section placeholder
- Post composer
- Likes and bookmarks (demo UI until endpoints are connected)
- Weekly rating preview

## Local development

```bash
cd forum
npm install
npm run dev
```

## Telegram Serverless

The project uses the official Telegram Serverless project layout:

- `tgcloud.jsonc` serves the Vite `dist/` build as a Mini App.
- `tgcloud/schema.js` defines the forum's SQLite tables.
- `tgcloud/endpoints/` contains authenticated Mini App endpoints.
- The platform supplies the verified Telegram user in `ctx.initData.user`.

Before deployment, run the Telegram Serverless project setup/login using the CLI access token from BotFather. Build the frontend before pushing; the platform does not run Vite's build for you.

**Important:** this repository already contains an aiogram long-polling bot. The forum project intentionally has no `tgcloud/handlers/` directory and must not add Telegram update handlers. Verify the bot's polling/webhook state in a test deployment before enabling Serverless on the production bot. Do not deploy until the existing bot's update delivery is confirmed unaffected.

The endpoints and schema are an initial backend foundation and still require end-to-end testing against the live Serverless runtime before production use.
