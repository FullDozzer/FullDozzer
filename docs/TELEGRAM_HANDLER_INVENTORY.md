# Telegram update and handler inventory

Source: `bot.py` on `migration/serverless-audit`  
Status: static decorator/function scan; handler logic still requires detailed port-level review.

## Telegram update types currently registered

| Update type | Evidence in source | Migration implication |
|---|---|---|
| `message` | Commands, free-text schedule handling, private media upload, successful payment | Implement message handler with routing by command/content/payment; preserve message entities, media and reply markup |
| `callback_query` | Broadcast flow, moderation, Cheats library, group/teacher selection, schedule/date, analytics and navigation | Implement callback handler and preserve callback_data formats during staged port |
| `pre_checkout_query` | Payment pre-checkout validation | Must answer promptly and correctly; payment tests must use test provider/bot |
| `my_chat_member` | Bot membership updates | Preserve group add/remove and chat lifecycle behavior |

No inline query, chosen inline result, or chat_member handler decorator appeared in the static scan. This is not a proof that the bot never receives those updates; it means no explicit aiogram handler was found for them in the scanned source.

## Command handlers found

- `/start`, `/help`
- `/groups`
- `/teacher`
- `/today`
- `/schedule`
- `/date`
- `/subscribe`, `/unsubscribe`
- `/status`
- `/top`
- `/graph`
- `/cheats`
- `/addcheat`

## Callback families found

- Broadcast: `broadcast`, `broadcast:type:*`, `broadcast:cancel:*`
- Moderation: `moderation:*`
- Cheats: `cheats`, `cheat:*`
- Groups: `groups`, `groups:*`, `group:set:*`
- Group info and navigation: `groupinfo`, `menu`, `help`
- Notifications: `notifications`, `teacher:notify:*`
- Teacher selection: `teacher`, `staffpick:*`, `staff:*`
- Schedule/date: `schedule`, `today`, `tomorrow`, `date`
- Subscription: `subscribe`, `unsubscribe`
- Analytics: `status`, `top`, `graph`, `load:*`

## Named source functions found

- Commands: `cmd_start`, `cmd_groups`, `cmd_teacher`, `cmd_today`, `cmd_schedule`, `cmd_date`, `cmd_subscribe`, `cmd_unsubscribe`, `cmd_status`, `cmd_top`, `cmd_graph`, `cmd_cheats`, `cmd_add_cheat`, `cmd_text_schedule`
- Payments: `send_broadcast_invoice`, `on_pre_checkout`, `on_successful_payment`
- Broadcast/media: `on_broadcast_media`, `send_announcement_card`
- Membership: `on_chat_member_update`
- Background monitoring: `schedule_monitor`, `main`

## Porting rules

1. Preserve existing callback payload strings initially; changing them can invalidate already displayed Telegram keyboards.
2. Store multi-step flows in durable database rows, not process memory. Include expiry and ownership checks for each flow.
3. For each payment path, port invoice creation, pre-checkout validation, successful payment recording, duplicate-update/idempotency handling and entitlement state as one tested unit.
4. For callback handlers, answer callback queries on every path (including stale/invalid payloads) and retain authorization checks.
5. The Serverless handler files are selected by update type, so the current aiogram routing must be consolidated into the platform's message/callback/pre_checkout_query/my_chat_member entrypoints.
6. This scan does not yet enumerate every nested callback branch or all side effects. Do not treat it as a complete feature-parity checklist.
