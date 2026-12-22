# WhatsApp Broadcast — Real Message Testing

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — WhatsApp Broadcast (one operator, one WABA) |
| Scope | Running the module against the real Meta WhatsApp Cloud API |
| Doc set | `docs/whatsapp/` |
| Status | v1.2 (2026-12-13) |

This guide covers two things: what you need to send real messages, and the
shortest path to one delivered message. For routes see `API.md`; for the Graph
client and webhook internals see `TECHNOLOGY.md`.

---

## 1. Two modes

| Mode | `WA_GRAPH_MODE` | What happens | Use for |
| --- | --- | --- | --- |
| Simulator | `simulator` | No network. Fake ids `wamid.simulator.*`. | Development, tests, CI |
| Live | `live` (default) | Calls `graph.facebook.com`; real sends and statuses. | Real testing |

Production refuses `simulator`. Since `live` is the default, just remove the
simulator line to go live.

### Do I need real credentials in development?

Only when something must talk to Meta:

| Feature | Credentials in dev? |
| --- | --- |
| Contacts, import, tags | No |
| Template draft/create/edit | No (saved locally) |
| Campaign create/preview/start | No (sends are faked) |
| Inbox replies | No (sends are faked) |
| Number health sync | No (skipped) |
| Template submit/sync (`W10`/`W11`) | **Yes** — else `503 WHATSAPP_NOT_CONFIGURED` |
| Inbound media retry (`W22`) | **Yes** — needs the access token |
| Real Delivered/Read and replies | **Yes** — live mode + webhook |

Template submit and sync always call Meta, even in simulator. To test the
template screens without Meta, load approved templates straight into the database
(the e2e seed `apps/api/src/scripts/seed-e2e-whatsapp.ts` does this). For the full
credential and webhook setup, see `META_SETUP.md`.

---

## 2. Get the five values from Meta

1. **Phone number ID + WABA ID** — Meta App → WhatsApp → API Setup. Pick your
   sender number and copy both ids.
   - Using Meta's free **test number**? Open *Manage phone number list* under
     "To" and add your own number, then confirm the OTP. A test number can
     message only these verified numbers (currently up to 5 — check the console).
2. **Access token** — do **not** use the 24-hour token from API Setup. In Business
   Settings → Users → System Users, create an Admin system user, assign it the App
   and the WhatsApp Account (full control), then *Generate New Token* with
   `whatsapp_business_messaging` and `whatsapp_business_management`.
3. **App secret** — App Dashboard → App Settings → Basic → *Show*.
4. **Verify token** — any random string you make up (for example
   `rbm_wa_verify_2026_x9k2`).
5. **Graph version** — `META_GRAPH_VERSION` defaults to `v21.0`, which is removed
   on **2027-01-21**. The latest is `v27.0` (2026-11-04); `v25.0` works until
   mid-2028. Set a current version.

Never commit these. Keep them in `apps/api/.env.local` (git-ignored) or the
Settings row.

---

## 3. Turn on live mode

In `apps/api/.env.local`:

```env
WA_GRAPH_MODE=live
META_GRAPH_VERSION=v27.0
WHATSAPP_PHONE_NUMBER_ID=<phone_number_id>
WHATSAPP_WABA_ID=<waba_id>
WHATSAPP_ACCESS_TOKEN=<permanent_token>
WHATSAPP_APP_SECRET=<app_secret>
WHATSAPP_VERIFY_TOKEN=<your_verify_token>
```

Restart the API (`pnpm dev` runs API on `:3000` and web on `:3001`). You can skip
the file and enter the same values on `/admin/whatsapp/settings` instead; settings
apply on the next request without a restart. Settings win over env.

---

## 4. Connect the webhook

You need this for Delivered/Read ticks and incoming replies.

1. Start a tunnel to the API: `ngrok http 3000`.
2. Meta App → WhatsApp → Configuration:
   - Callback URL: `https://<tunnel-host>/whatsapp/webhook`
   - Verify token: the exact `WHATSAPP_VERIFY_TOKEN`
3. Click *Verify and save*. Meta calls `GET /whatsapp/webhook`; you get the
   challenge (200) when the token matches, `403` if it does not, and `503` if no
   token is configured.
4. Subscribe to the **messages** field.

The `POST /whatsapp/webhook` request must carry `X-Hub-Signature-256` (HMAC-SHA256
of the raw body with the app secret). Events are used only when
`metadata.phone_number_id` matches your configured number; the rest are ignored.

> Sends work without the webhook, but you will not see delivery status or replies.

---

## 5. Send your first real message

1. **Create and approve a template.** There is no bulk import from Meta. Open
   `/admin/whatsapp/templates/new` (`W09`), make a simple Marketing template such
   as `Hello {{1}}, this is a test from RBMTutorHire.`, click **Submit to Meta**
   (`W10`), then **Sync status** (`W11`) until it shows `APPROVED`.
   - `W11` only refreshes templates this app submitted. A template like
     `hello_world` that already exists in the WABA will **not** appear by syncing.
   - Approval is not instant and can be rejected.
2. **Add your number.** In `/admin/whatsapp/contacts`, add your own number in E.164
   (`+91...`) and turn on opt-in. With a test number, this number must already be in
   Meta's recipient list.
3. **Create a campaign.** In `/admin/whatsapp/campaigns/new`, pick the approved
   template, fill `{{1}}...{{n}}`, check the audience counts (`W27`), then
   **Review and send** or **Review and schedule** (`W12`).
4. **Start it.** A `Send now` campaign is scheduled immediately; `W-J1` starts it
   when due. One recipient is sent per tick, within the rate, gap, marketing and
   warmup limits.
5. **Watch the status.** In the campaign detail (`W14`/`W16`) the recipient should
   move Sent → Delivered → Read as webhook events arrive.

Done when your phone receives the message and the UI shows Delivered.

---

## 6. Replies and the 24-hour window

- Reply from your phone; the thread shows up in `/admin/whatsapp/inbox`
  (`W17`/`W18`) when the webhook is connected.
- Inside the window (`WA_WINDOW_HOURS`, default 24h) you can send free text
  (`W19`). Outside it, only an approved template reply is allowed.
- `STOP` / `START` opt the contact out or back in. An automatic reply is sent only
  if an approved opt-out/opt-in template is set in Settings
  (`optout_template_id` / `optin_template_id`); otherwise the contact is just
  suppressed or re-enabled.

---

## 7. Rules live mode enforces

- Campaigns use approved templates only.
- Free text only inside the 24-hour window.
- Contact must be opted in.
- Marketing limited to one message per contact every 48 hours.
- New numbers ramp up: 200 sends on day 1, 500 on day 2, 1000 on days 3–7.
- About 30 sends per second, and at least 5 seconds between messages to the
  same number.
- Recipients must be valid WhatsApp numbers; test-number recipients must be in
  Meta's list.

---

## 8. Common problems

| Problem | Likely cause | Fix |
| --- | --- | --- |
| `503 WHATSAPP_NOT_CONFIGURED` | Value missing in Settings and env | Add the value (§2) |
| Webhook verify gives `403` | Verify token differs | Make both tokens identical |
| Webhook `POST` rejected | App secret wrong or body changed | Copy the app secret again |
| Events ignored | Wrong `phone_number_id` | Use the configured number's id |
| No Delivered/Read | Webhook not public or not subscribed | Tunnel + subscribe to `messages` |
| `131056` | Two sends to one number too fast | Wait the 5s gap or retry later |
| `131047` | Outside the 24h window | Send a template, not free text |
| `131026` | Number is not on WhatsApp | Check the number |
| `132000` | Template variables do not match | Fix the `{{n}}` mapping |
| Template stays unusable | Not approved / rejected | Check status with `W11` |

The status list and inbox wording live in `MESSAGES.md`.

---

## 9. Checklist

- [ ] One template message Delivered and Read on a real phone.
- [ ] A reply appears in the Inbox and a free-form reply is received.
- [ ] After 24 hours only templates are allowed; `STOP`/`START` behave correctly.
- [ ] `WA_GRAPH_MODE` is `live` (simulator only for dev/CI).
- [ ] Secrets are only in `.env.local` or the settings row, nothing committed.
- [ ] Any token shared during testing is rotated.

### Test number or production number?

Start with Meta's free test number. It needs no business verification and is
enough to prove the whole loop (send, deliver, reply, opt-out). Move to a verified
production number once the flow works, because the test number can only message
the few numbers you add in the console.

---

## 10. Automation

API tests and E2E run in simulator and never touch Meta. Keep
`WA_GRAPH_MODE=simulator` in CI and never point automated tests at a live token.

---

| Version | Date | Note |
| --- | --- | --- |
| v1.0 | 2026-12-13 | First runbook: live mode, webhook, smoke test, troubleshooting. |
| v1.1 | 2026-12-13 | Added which features need credentials in development. |
| v1.2 | 2026-12-13 | Rewritten shorter and simpler; removed duplicate sections; corrected the template flow (no bulk import from Meta) and added the Graph version note. |
