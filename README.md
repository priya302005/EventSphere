# EventSphere

Discover live events in India, reserve tickets, review bookings and cancel before showtime. EventSphere uses React, Tailwind CSS, Vite, Express, Node.js TypeScript and PostgreSQL. Prices display in INR and event times use IST. Demo listings are fictional. Photographs come from Unsplash.

## Windows quick start

Install Node.js 24 LTS and Git for Windows. Open PowerShell in the project folder.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open http://127.0.0.1:3000. Express serves the compiled React app and API together. Rebuild after frontend changes. Press Ctrl+C to stop. The default embedded PostgreSQL engine (PGlite) writes to data/ and supports one server process. First launch seeds eight events. For a separate PostgreSQL server, set DATABASE_URL to a PostgreSQL connection string in a local .env before launch. Use a dedicated empty database. Set SEED=false to skip demo data. Set JWT_SECRET to a long random secret to retain sessions across restarts. Keep .env private.

## Try it

Select Book tickets, choose Create account, register and confirm a quantity. My bookings shows the saved total and cancellation status. Saved hearts are local to this browser. The public /preview catalog supports guest browsing. All /api event and booking routes require a bearer token issued by /api/auth/register or /api/auth/login.

To try admin tools locally, first register your own account. Stop the server. Run these commands with your registered email.

```powershell
$env:ADMIN_EMAIL = "your-email@example.com"
npm.cmd start
```

Sign in again and open Manage. The promotion persists. Use only trusted registered accounts. Events with booking history cannot be deleted. Edit changes metadata and price. Add seats increases inventory separately.

## Design and verification

The API stores prices as integer paise. A conditional PostgreSQL update and booking insert share one statement. If another request takes the last seats first, the update returns no rows and no booking is inserted. A cancellation changes only a confirmed booking and returns seats in the same statement. Total price remains fixed even if an admin later edits the price.

Run `npm.cmd test` for the isolated Supertest suite. For the optional browser test, start a fresh seeded app on port 3000, then run `python -m pip install playwright`, `python -m playwright install chromium` and `python smoke.py` in another terminal. This creates a test account and a cancelled booking. See [recorded results](report.txt). Tested on Linux using embedded PostgreSQL and Chromium.

![Event discovery](discover.png)
![Booking confirmation](booking.png)

## My AI Usage

OpenAI ChatGPT and Codex helped interpret the assessment, plan the stack and build the application. Codex generated the implementation, database queries, UI, tests, documentation and Git commits. It ran the test suite and inspected the rendered discovery page. The initial failing booking tests provided concrete checks for overbooking and duplicate cancellation. The automated checks covered the main booking flow but left Windows setup and external PostgreSQL for further review. Codex also implemented separate account pages and tested admin registration, sign-in and transaction access in Chromium. AI assistance accelerated implementation and made those verification gaps important to track.

See [prompts](prompts/) for the assessment conversation archive status.

## Razorpay test checkout and event posters

After registering an account, stop the app and create a local .env next to package.json. Set ADMIN_EMAIL to your registered email. Restart and sign in again. Under Manage, use Add event or Edit event to preview, replace or remove a JPEG, PNG or WebP up to 5 MB. The browser compresses it to JPEG and the database stores it with the event. No image service is needed.

For optional test payments, set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env with a fresh test pair. Never commit keys. Restart the app. Enable automatic payment capture in Razorpay. Use only test instruments. Leave both entries empty to use the original local booking flow. Free events skip payment. Paid orders require at least ₹1.

The server creates INR orders and holds seats for ten minutes. Subsequent requests release expired holds. Confirmation requires the owner's signed callback and a captured Razorpay payment matching the order and total. If verification fails, keep the tab open and retry verification before paying again. If checkout expires or the tab closes after payment, check the dashboard manually. This demo has no background webhook reconciliation or automatic refunds. Cancellation only restores inventory. Do not use for live transactions.

Codex implemented these additions and tested with simulated gateway responses. Real provider checkout requires local credentials. Redact credentials from the assessment conversation export.

## Account pages and transaction history

When signed out, select **Sign in** for attendees or **Admin** for organizers. Each page has a Create account link. Existing admins can sign in without an invitation. Use the sign-out icon if you are switching roles.

| Account | Sign in | Register |
|---|---|---|
| Attendee | /#/user/login | /#/user/signup |
| Admin | /#/admin/login | /#/admin/signup |

For a new admin on Windows, run this once in the project directory to print a random invitation setting.

```cmd
node -e "console.log('ADMIN_INVITE_CODE='+require('crypto').randomBytes(24).toString('hex'))"
notepad .env
```

Paste the printed line into .env, replacing any existing ADMIN_INVITE_CODE line. Keep your other settings. Restart the server. Open Admin → Create account and enter only the value after the equals sign in the invitation field. Use a new email. To disable new invitations, remove the setting and restart. The invitation is reusable until then. Keep it private. Existing registered accounts can also be promoted by the local server owner via ADMIN_EMAIL as described above. Only use a trusted, verified account for this setting.

Manage → Add event includes the poster upload. Transactions lists all EventSphere bookings and active holds, with newly expired holds archived from this version onward. Search by attendee email, event, payment or order ID and filter by status. A cancelled booking may still show a captured test payment. For gateway-only failed attempts, refunds or settlements, consult Razorpay. Previously deleted expired orders cannot be reconstructed.

![Admin login](admin-login.png)
![Transaction history with sample data](transactions.png)

## Event details and admission passes

Select Details on an event card, or open its title, for a dedicated page with directions, IST start time, availability and booking. Admins can add a description of up to 2,500 characters when creating or editing events.

![Event details](event-details.png)

My bookings offers Show QR and Download PDF for confirmed upcoming bookings. Each booking has one private link covering its entire group. Keep the code private. Anyone with it can see event details, ticket count, booking number and current validity. Cancellation or event start invalidates the pass, including previously downloaded copies. Verification checks status and does not record entry or prevent repeated scans.

The default QR link uses the local server on 127.0.0.1. For phone scanning, set PUBLIC_URL in .env to your reachable EventSphere origin, preferably an HTTPS deployment. Restart and download tickets again after changing the address. For temporary testing on a trusted home network, set HOST=0.0.0.0 and PUBLIC_URL=http://YOUR_PC_LAN_IP:3000, substituting your computer's LAN address. This makes the app reachable to other devices on that network. Restore the defaults after testing.

Codex implemented the event details and ticket features and tested browser downloads and QR verification with sample data.
