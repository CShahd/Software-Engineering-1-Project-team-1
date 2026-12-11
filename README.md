# ChargeSpot - Smart EV Charging Station Locator and Booking System

CS 1350 Software Engineering 1 - Project Phase 3 (first release).
Plain **HTML + CSS + JavaScript**, no build step and no server. Data is stored in the browser (localStorage) so the app works as a self-contained demo.

## Run it
* Double-click `index.html` (Chrome / Edge / Firefox), **or** serve the folder: `python3 -m http.server 8000` then open http://localhost:8000
* Tests: `node tests/logic.test.js` (needs Node 20+). Results are in `TEST_REPORT.md`.

## Demo accounts
| Role | Sign in | Password |
|---|---|---|
| Driver | driver@demo.sa | Driver@123 |
| System admin | admin@chargespot.sa | Admin@123 |

Admin > Backup > "Reset to demo data" restores the sample network at any time.

## Demo script (5 minutes)
1. As **driver**: search -> filter by connector -> open a station -> Reserve (pick a slot, pay the booking fee) -> confirmation.
2. My reservations -> **Demo: jump to start** -> Check in -> live session -> End session -> receipt.
3. Sign out, sign in as **admin**: dashboard, Stations (add a charger), IoT simulator (send *Fault* to a charger: it is flagged, bookings refunded), Reports (daily/weekly/monthly, CSV export), Backup.

## Phase 1 backlog coverage
| Area | Implemented |
|---|---|
| Station and charger management (PB-01..06) | Create/edit/delete (archived), connector/AC-DC/power/price per charger, live status Available/Occupied/Reserved/Out of Service, history in Admin > Records |
| Driver account (PB-07..10) | Register, login (email or phone), profile, vehicles (plate, connector, battery), saved card (last 4 digits only), history |
| Reservation module (PB-11..18) | Search + filter (distance, connector, price, availability, time), reserve a charger and time window, no double booking, automatic hold and release after 15 min, modify/cancel with refund rule, check-in, automatic session end, cost from energy, confirmation + receipt |
| Admin dashboard (PB-19..23) | Stats, occupancy, utilization, reservation/cancellation trends, user accounts (suspend), flagged / out-of-service chargers |
| Reporting (PB-24..25) | Daily, weekly, monthly usage and revenue, utilization per station/charger, CSV export |
| Security (PB-26..32) | Roles (driver/admin) enforced in the service layer, PBKDF2 password hashing, lockout after 5 failures, input validation, integrity checks, JSON backup/restore + snapshots |
| IoT / platform (PB-27..29) | Sensor simulator (plug in/out, fault, restore) updates status live |

## Business rules
* Slots are 30-minute aligned, 30-120 min long, up to 7 days ahead. A charger cannot be double-booked; a driver cannot hold two overlapping bookings; the vehicle connector must match the charger.
* Booking fee SAR 5.00. Cancel/modify >= 30 min before start: full refund. Later: fee kept. No-show (no check-in within 15 min of start): charger released, fee kept. Charger fault / admin cancel: full refund.
* Charging is billed by energy: `kWh = min(power x 0.92 x hours, battery room)` x price per kWh at check-in.

## Honest limitations
* No real backend, payment gateway or hardware: the "database" is the browser, payments are simulated, IoT is simulated. A real deployment needs a server API and database (the `js/services.js` layer is where it would be replaced).
* Passwords are hashed in the browser, which is fine for a demo but not a substitute for server-side authentication.
* Distances use straight-line (haversine) distance; the map is a schematic drawn from coordinates (no tiles / API key).
* The "Demo: jump to start" button and demo clock exist for presentations; set `demoTools:false` in `index.html` to hide the button.

## Files
`index.html` - page shell - `css/style.css` - `js/util.js` helpers - `js/db.js` storage + seed data - `js/services.js` all business rules - `js/ui.js` components, charts, map - `js/driver.js`, `js/admin.js` pages - `js/app.js` router - `tests/` automated tests.

## Publishing the first release on GitHub (Phase 3 item 3)
```
git init && git add . && git commit -m "ChargeSpot first release"
git branch -M main && git remote add origin <your-repo-url> && git push -u origin main
```
Add every team member (and the instructor) as collaborators, optionally enable GitHub Pages (Settings > Pages > main / root) so the client can open a link, and create a Release (tag v1.0).
