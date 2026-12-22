# College Forum Mini App

React + Vite frontend prototype for the college forum, designed to run as a Telegram Mini App.

## Current prototype

- VK-inspired responsive layout
- Global news feed and group-feed filter
- Communities page
- Profile placeholder
- Short-video section placeholder
- Post composer (local demo state)
- Likes and bookmarks (local demo state)
- Weekly rating preview

## Local development

```bash
cd forum
npm install
npm run dev
```

## Important integration notes

This is a frontend prototype. It does not yet authenticate users or persist posts, likes, bookmarks, media, or rating data.

The Telegram Serverless backend must be added after confirming the exact Serverless project configuration and endpoint runtime contract. Do not put bot-token secrets in frontend code.

The existing aiogram bot remains on its current host. Do not add a second Telegram update consumer or webhook handler to this Mini App project. The forum should use Mini App initialization data for server-side authentication and its own backend endpoints.
