# Meta WhatsApp Cloud API — credential and webhook setup

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — WhatsApp Broadcast |
| Scope | Obtaining Meta Cloud API credentials, generating a permanent token, and configuring the live webhook for one or more brand accounts |
| Status | v1.3 (2026-12-21) |
| Audience | Operator or engineer setting up a sandbox or production WhatsApp Business Account |

For the end-to-end send test after setup, see `TESTING.md`. For route and payload details, see `API.md`.

## 1. Required credentials

You need five credentials plus the Graph API version to run in live mode. Credentials are stored per brand account (`W-D99`); the environment variables below are the fallback when an account's settings row has no value.

> **Multiple brands:** each brand account has its own five credentials, settings and webhook URL. Create or select the account at `/admin/whatsapp/accounts` (or with the header account switcher), then save that account's credentials at `/admin/whatsapp/settings`. Never point two accounts at the same Meta app/phone number unless that is intentional; incoming webhook events are attributed by the account-specific webhook path. Stored credentials are encrypted with `WHATSAPP_CREDENTIALS_KEY`. Audiences (`W-D100`) do not have separate Meta credentials or webhook URLs: all audiences in an account share that account's WABA, business number and callback, while an inactive audience only blocks that audience's sends and new writes.

| Setting field | Environment variable | Where it comes from |
| --- | --- | --- |
| Phone number ID | `WHATSAPP_PHONE_NUMBER_ID` | Meta App Dashboard → Use cases → Customize → API Setup |
| WABA ID | `WHATSAPP_WABA_ID` | Meta Business Settings → WhatsApp accounts, or the `entry[0].id` of a test webhook |
| Access token | `WHATSAPP_ACCESS_TOKEN` | Meta Business Settings → Users → System users → Generate token |
| App secret | `WHATSAPP_APP_SECRET` | Meta App Dashboard → App settings → Basic → App Secret |
| Webhook verify token | `WHATSAPP_VERIFY_TOKEN` | A secret string you create; it must match in both your app and Meta |
| Graph version | `META_GRAPH_VERSION` | Default `v21.0`; Meta API Setup currently shows `v25.0` |

> **Graph version:** `v21.0` is scheduled for removal on 2027-01-21. The latest version is `v27.0` (November 2026). Set `v25.0` or `v27.0` for a long-lived setup.

## 2. Step-by-step credential setup

### Step 1: Create a Meta app and business portfolio

Testing does not require legal registration.

1. Open [Meta for Developers](https://developers.facebook.com/apps) and click **Create App**.
2. On the use-case screen, select **Connect with customers through WhatsApp** and click **Next**.
3. On the business step, select an existing Meta Business Portfolio or click **Create a business portfolio**. Enter your name, project name and email; document verification is not required for sandbox testing.
4. Complete the wizard to create the app.

### Step 2: Get `WHATSAPP_PHONE_NUMBER_ID` and add a test recipient

1. Open your app in Meta for Developers and go to **Use cases → Customize → API Setup**.
2. Connect or select the WhatsApp Business account when prompted.
3. Under **From**, select Meta's free test number (or your registered production number).
4. Copy the 15–16 digit **Phone number ID** shown below the number, or read it from the sample `curl` URL: `https://graph.facebook.com/v25.0/<PHONE_NUMBER_ID>/messages`.
5. For sandbox testing, click **Select a recipient number → Add phone number**, pick the country code (for example `+91`), enter your WhatsApp number and verify it with the 5-digit OTP.

Meta allows up to five verified test recipients per sandbox number.

### Step 3: Get `WHATSAPP_WABA_ID`

1. Open [Meta Business Suite Settings](https://business.facebook.com/settings) and select your Business Portfolio.
2. Go to **Accounts → WhatsApp accounts** (or **Messaging accounts**).
3. Open your WhatsApp Business Account and copy the 15–16 digit **Account ID** at the top of the details panel.

Alternative: trigger a test send in API Setup, expand the test webhook payload, and read `entry[0].id`.

### Step 4: Generate a permanent `WHATSAPP_ACCESS_TOKEN`

Do not use the temporary token from API Setup in production or staging; it expires after 24 hours.

1. In [Meta Business Suite Settings](https://business.facebook.com/settings), go to **Users → System users**.
2. Click **Add**, enter a name (for example `Admin`), set the role to **Admin**, and create the user.
3. Select the new system user and click **Assign assets**:
   - **Apps:** select your Meta app and turn **Manage app (Full access)** on.
   - **WhatsApp accounts:** select your WhatsApp Business Account and turn **Full access** on.
4. Click **Assign assets** or **Save**.
5. Click **Generate token** on the system user's profile:
   - Select your app and choose the expiration (for example **Never**).
   - Check `whatsapp_business_messaging` and `whatsapp_business_management`.
6. Click **Generate token** and copy the string immediately. Meta shows it only once.

### Step 5: Get `WHATSAPP_APP_SECRET`

1. Return to [Meta for Developers](https://developers.facebook.com/apps) and open your app.
2. In the left sidebar, click **App settings → Basic**.
3. Next to **App Secret**, click **Show**, confirm your Facebook password if prompted, and copy the secret.

The app secret is also used to verify the `X-Hub-Signature-256` header on every webhook delivery.

### Step 6: Create `WHATSAPP_VERIFY_TOKEN`

Choose any custom secret string, for example `rbm_wa_verify_981396`. Save the exact string in the application settings (**Webhook verify token**) and paste the same string into Meta's webhook form.

## 3. Save the credentials

### Option A: Admin UI

1. Open `/admin/whatsapp/accounts` and select the brand account to configure.
2. Open `/admin/whatsapp/settings`.
3. Enter **Phone number ID**, **WABA ID**, **Access token**, **App secret** and **Webhook verify token**.
4. Keep the Graph version at `v21.0`, or set `v25.0` or `v27.0`.
5. Click **Save**. Changes take effect immediately for that account; no API restart is needed.

### Option B: Environment file

Add these variables to `apps/api/.env.local` and restart the API server:

```dotenv
WA_GRAPH_MODE=live
META_GRAPH_VERSION=v21.0
WHATSAPP_PHONE_NUMBER_ID=<your-phone-number-id>
WHATSAPP_WABA_ID=<your-waba-id>
WHATSAPP_ACCESS_TOKEN=<your-permanent-system-user-token>
WHATSAPP_APP_SECRET=<your-app-secret>
WHATSAPP_VERIFY_TOKEN=<your-chosen-verify-token>
WHATSAPP_CREDENTIALS_KEY=<32-byte-base64-or-64-hex-key>
```

`WHATSAPP_CREDENTIALS_KEY` is required in production and encrypts stored credentials (AES-256-GCM). Never commit `.env.local`. Settings saved in the admin UI take precedence over environment values for that account.

## 4. Configure the webhook

Meta needs a public HTTPS URL to deliver incoming messages and Sent → Delivered → Read status updates.

1. Start the local API on port 3000 (`pnpm dev`).
2. In a separate terminal, expose port 3000 with one of these tunnels:

   **Option A — Cloudflare Quick Tunnel (no account, URL changes each restart):**

   ```powershell
   npx cloudflared tunnel --url http://localhost:3000
   ```

   Copy the generated `https://<random-subdomain>.trycloudflare.com` URL.

   **Option B — ngrok static domain (stable URL):**

   One-time: install with `winget install Ngrok.Ngrok`, get your authtoken from the ngrok dashboard, then run `ngrok config add-authtoken <YOUR_AUTHTOKEN>`. Requires ngrok 3.31.0+. Each day:

   ```bash
   NGROK_EXE=$(find "$LOCALAPPDATA/Microsoft/WinGet/Packages" -iname "ngrok.exe" 2>/dev/null | head -n 1)
   "$NGROK_EXE" http 3000 --url https://unsnap-blooper-retake.ngrok-free.dev
   ```

   Your public URL is always `https://unsnap-blooper-retake.ngrok-free.dev`, so the Meta Callback URL never needs updating. On PowerShell, call `curl.exe` instead of `curl`. Never commit the ngrok authtoken; regenerate it in the ngrok dashboard if it leaks.

3. Optional check before Meta: copy the account's `webhook_path` from `/admin/whatsapp/accounts` (it looks like `/whatsapp/webhook/<64 hex>`), then `curl.exe -i "http://localhost:3000/whatsapp/webhook/<your-key>?hub.mode=subscribe&hub.verify_token=rbm_wa_verify_981396&hub.challenge=12345"` should return `200` with body `12345` (swap in your own key and verify token). The legacy `/whatsapp/webhook` path without a key resolves the default account. Repeat against the public tunnel URL to confirm the tunnel works.
4. In Meta for Developers, open your app and go to **Use cases → Customize → Configuration** (or **WhatsApp → Configuration**).
5. Click **Edit** next to **Webhook** and set:
   - **Callback URL:** `<public URL>` + the account's `webhook_path`, for example `https://unsnap-blooper-retake.ngrok-free.dev/whatsapp/webhook/<your-key>` (the legacy default path `<public URL>/whatsapp/webhook` is still accepted for the default account)
   - **Verify token:** the exact verify token saved for that account (or `WHATSAPP_VERIFY_TOKEN` from Step 6)
6. Click **Verify and save**.
7. Click **Manage** next to **Webhook fields** and turn **messages** on.
8. Repeat for each brand account with its own key, verify token and Meta app subscription.

> **Development vs Live mode:** while the app is unpublished, GET verification and dashboard test payloads work, but real incoming messages and status callbacks are not delivered. Publish the app (Live) to receive real webhook events.

## 5. Common errors and fixes

| Error or issue | Cause | Resolution |
| --- | --- | --- |
| `131031` Business Account locked | Meta's automated trust filter locked a new, unverified Business Portfolio. | Go to [Business Support Home](https://business.facebook.com/business-support-home/), select the locked WhatsApp account and click **Request Review**, stating that it is a developer sandbox test account. Fill in basic business info and a website URL in Business Settings. |
| `131030` Recipient not in allowed list | Sending from a test number to an unverified phone number. | Add and OTP-verify the recipient's E.164 number (for example `+91...`) under API Setup → Recipient. |
| Webhook verify returns `403` | The verify token in Meta does not match `WHATSAPP_VERIFY_TOKEN`. | Make both values identical and save settings before clicking **Verify and save** in Meta. |
| `503 WHATSAPP_NOT_CONFIGURED` | One or more required credentials are missing from both database settings and `.env.local`. | Save all five credentials in that account's `/admin/whatsapp/settings` or `.env.local`. |
| `404 ACCOUNT_NOT_FOUND` on webhook | The keyed callback URL contains an unknown `webhook_key`, or no account is configured. | Copy the current `webhook_path` from `/admin/whatsapp/accounts`; keys cannot be chosen or rotated. |
| `409 ACCOUNT_INACTIVE` on send/webhook | The account exists but is deactivated. | Reactivate it on `/admin/whatsapp/accounts`; paused campaigns do not auto-resume. |
| Token stops working after 24 hours | The temporary token from API Setup was used instead of a System User token. | Generate a permanent token in Business Settings → System users (Step 4). |
| `ngrok: command not found` | WinGet Links folder not on `PATH`. | Use the `find` snippet above in Git Bash / UCRT64, or add `%LOCALAPPDATA%\Microsoft\WinGet\Links` to your User PATH. |
| `ERR_NGROK_121` | ngrok agent older than 3.31.0. | Run `"$NGROK_EXE" update` or install the latest binary from ngrok.com/download. |
| PowerShell prompts for `Uri:` on `curl -i` | `curl` is an alias for `Invoke-WebRequest` in PowerShell. | Use `curl.exe -i` instead. |

## Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-13 | First credential and webhook setup guide. |
| v1.1 | 2026-12-20 | Added ngrok static-domain tunnel option beside Cloudflare Quick Tunnel. |
| v1.2 | 2026-12-20 | Added multi-brand accounts (`W-D99`): per-account credentials and settings, keyed webhook paths, `WHATSAPP_CREDENTIALS_KEY`, account errors, and Accounts screen workflow. |
| v1.3 | 2026-12-21 | Clarified that audiences (`W-D100`) share their account's credentials, number and webhook; no separate Meta setup is needed per audience. |
