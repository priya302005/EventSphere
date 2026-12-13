# EventSphere

Discover live events in India, reserve tickets, review bookings and cancel before showtime. EventSphere uses React, Tailwind CSS, Vite, Express, Node.js TypeScript and PostgreSQL. Prices display in INR and event times use IST. Demo listings are fictional. Photographs come from Unsplash.

## Project layout

| Folder | Contents |
| --- | --- |
| [frontend/src](frontend/src) | React pages, components, checkout client and styles |
| [frontend/public](frontend/public) | Event images and generated Tailwind CSS |
| [backend/src](backend/src) | Express server, APIs, database logic, payments, email and PDF generation |
| [backend/tests](backend/tests) | Automated backend tests |
| [tests](tests) | Browser smoke test for the complete application |

Run all npm commands from the repository root. Both folders share one package.json and lockfile. Keep your private .env and existing data/ directory at the root. The build writes to frontend/dist/ and Express serves it alongside the API.

## Windows quick start

Install Node.js 24 LTS and Git for Windows. Open PowerShell in the project folder.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open http://127.0.0.1:3000. Express serves the compiled React app and API together. Rebuild after frontend changes. Press Ctrl+C to stop. The default embedded PostgreSQL engine (PGlite) writes to data/ and supports one server process. First launch seeds 50 fictional events. Existing demo databases receive 42 additional events once. The upgrade preserves existing edits and skips conflicting event codes. For a separate PostgreSQL server, set DATABASE_URL to a PostgreSQL connection string in a local .env before launch. Use a dedicated empty database. Set SEED=false to skip demo data. Set JWT_SECRET to a long random secret to retain sessions across restarts. Keep .env private.

## Try it

Select Book tickets, choose Create account, register and confirm a quantity. My bookings shows the saved total and cancellation status. Saved hearts are local to this browser. The public /preview catalog supports guest browsing. All /api event and booking routes require a bearer token issued by /api/auth/register or /api/auth/login.

To try admin tools locally, first register your own account. Stop the server. Run these commands with your registered email.

```powershell
$env:ADMIN_EMAIL = "your-email@example.com"
npm.cmd start
```

Sign in again and open Manage events. The promotion persists. Use only trusted registered accounts. Events with booking history cannot be deleted. Edit changes metadata and price. Add seats increases inventory separately.

## Design and verification

The API stores prices as integer paise. A conditional PostgreSQL update and booking insert share one statement. If another request takes the last seats first, the update returns no rows and no booking is inserted. A cancellation changes only a confirmed booking and returns seats in the same statement. Total price remains fixed even if an admin later edits the price.

Run `npm.cmd test` for the isolated Supertest suite. For the optional browser test, start a fresh seeded app on port 3000, then run `python -m pip install playwright`, `python -m playwright install chromium` and `python tests/smoke.py` in another terminal. This creates a test account and a cancelled booking. See [recorded results](report.txt). Tested on Linux using embedded PostgreSQL and Chromium.

![Event discovery](discover.png)
![Booking confirmation](booking.png)

## My AI Usage

OpenAI ChatGPT and Codex helped interpret the assessment, plan the stack and build the application. Codex generated the implementation, database queries, UI, tests, documentation and Git commits. It ran the test suite and inspected the rendered discovery page. The initial failing booking tests provided concrete checks for overbooking and duplicate cancellation. The automated checks covered the main booking flow but left Windows setup and external PostgreSQL for further review. Codex also implemented separate account pages and tested admin registration, sign-in and transaction access in Chromium. AI assistance accelerated implementation and made those verification gaps important to track.

See [prompts](prompts/) for the assessment conversation archive status.

## Razorpay test checkout and event posters

After registering an account, stop the app and create a local .env next to package.json. Set ADMIN_EMAIL to your registered email. Restart and sign in again. Under Manage events, use Add event or Edit event to preview, replace or remove a JPEG, PNG or WebP up to 5 MB. The browser compresses it to JPEG and the database stores it with the event. No image service is needed.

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

Manage events → Add event includes the poster upload. Transactions lists all EventSphere bookings and active holds, with newly expired holds archived from this version onward. Search by attendee email, event, payment or order ID and filter by status. A cancelled booking may still show a captured test payment. For gateway-only failed attempts, refunds or settlements, consult Razorpay. Previously deleted expired orders cannot be reconstructed.

![Admin login](admin-login.png)
![Transaction history with sample data](transactions.png)

## Event details and admission passes

Select Details on an event card, or open its title, for a dedicated page with directions, IST start time, availability and booking. Admins can add a description of up to 2,500 characters when creating or editing events.

![Event details](event-details.png)

My bookings offers Show QR and Download PDF for confirmed upcoming bookings. Each booking has one private link covering its entire group. Keep the code private. Anyone with it can see event details, ticket count, booking number and current validity. Cancellation or event start invalidates the pass, including previously downloaded copies. Public verification checks status only. Admin check-in records entry and prevents repeated admission.

The default QR link uses the local server on 127.0.0.1. For phone scanning, set PUBLIC_URL in .env to your reachable EventSphere origin, preferably an HTTPS deployment. Restart and download tickets again after changing the address. For temporary testing on a trusted home network, set HOST=0.0.0.0 and PUBLIC_URL=http://YOUR_PC_LAN_IP:3000, substituting your computer's LAN address. This makes the app reachable to other devices on that network. Restore the defaults after testing.

Codex implemented the event details and ticket features and tested browser downloads and QR verification with sample data.

## Smart waitlist

Choose a sold-out event such as Future by Design. Select Join waitlist, choose the group size and confirm. My bookings shows the current position. One active entry per person per event is allowed. Joining is free.

In another browser profile, sign in as an admin. Under Manage events, check the waiting group and offer counts and use Add seats. The first waiting group that fits gets an offer. A larger skipped group retains its place. A database trigger allocates seats within the same update that releases them, including cancellations, added seats and expired checkout holds. External PostgreSQL deployments should use version 14 or later.

Signed-in users receive an in-app notification on the next poll (every 10 seconds). Waitlist alerts are in-app only. Claim tickets before the ten-minute countdown ends or the event starts. An offer covers the whole requested group. Starting Razorpay checkout exchanges the offer for the usual payment hold. Leaving or letting an offer expire releases the seats. Expiry is processed on API or catalog requests, including polling.

![An attendee claiming a two-seat waitlist offer](waitlist.png)

Codex implemented the catalog update, allocation rules and UI, and checked the two-account workflow in Chromium. Tests cover offer ownership, duplicate claims, expiry, cancellations, payment handoff and seeding.

## Organizer dashboard

Admin sign-in opens Dashboard. Use Manage events to search and edit the upcoming catalog or Transactions to inspect booking and payment records. Attendee view switches to personal browsing, saved events, profile and bookings. Select Dashboard to return without logging out.

![Organizer dashboard with local test data](dashboard.png)

The admin-only GET /api/admin/dashboard reads a single database snapshot. Counts cover all registered accounts (including admins) and events. Ticket totals and the top five events use confirmed bookings. Waitlist figures count groups. Low availability lists upcoming events with at most ten seats available and links directly to Add seats.

The payment chart groups recorded Razorpay test captures by booking day in IST over 7 or 30 calendar days. Local bookings are excluded. Captured payments include cancelled bookings because cancellation releases seats without issuing a refund. These figures do not reconcile gateway refunds or settlements. Data refreshes every minute, on admin changes and on demand.

Codex helped implement and test reporting, separate navigation, mobile layouts and the attendee switch.

## Email and account recovery

Optional Gmail setup uses EMAIL_USER (full address) and EMAIL_PASS (a new Google app password, never the account password) in the local .env. Enable two-step verification and generate a dedicated app password if Google permits it. Revoke exposed app passwords immediately. Do not include credentials in screenshots, logs, commits or the prompts archive. Set PUBLIC_URL to the trusted app origin used for QR and recovery links. For a local test on the same PC use http://127.0.0.1:3000. Restart after configuration changes.

New confirmed bookings trigger a best-effort message to the account email with the group PDF. Delivery failure does not undo a booking. The app has no persistent mail retry queue. Without email configuration, tickets remain downloadable and account recovery is unavailable. Forgot password is available on both login pages. Single-use links expire after 15 minutes. A successful reset revokes existing login tokens. Use the avatar in attendee view to edit display name and city. Role and account email stay fixed.

## Entry, reports and booking tools

- Admin → Check-in accepts a photo or screenshot of a QR code or its verification link. Verify the event, then admit the entire group once. Only confirmed tickets before the scheduled start are eligible. Checked-in bookings cannot be cancelled. Public scans never admit guests.
- Admin → Transactions → Export CSV downloads the filtered rows, including customer emails. Store these reports securely. CSV timestamps are UTC and amounts are INR.
- My bookings → Add to Google Calendar opens a prefilled calendar entry. The event model has no end time, so adjust the one-hour estimate before saving.
- Razorpay test checkout shows remaining reservation time. If dismissed, resume the existing order in the same browser tab before the deadline. The server enforces expiry.
- Use the moon or sun icon to save your theme preference on this device.

![EventSphere in dark mode](dark-mode.png)

Codex implemented these features and ran browser and backend checks. Email tests used local message capture with no external delivery. Payment tests used a simulated gateway.
