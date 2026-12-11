# ChargeSpot - Test Report (Sprints 1-3)

Automated test suite: `node tests/logic.test.js` (business rules) and browser run (`tests/e2e.py`, Playwright/Chromium).

## A. Business-rule tests (automated)

| Test ID | Use case | Test / expected result | Status |
|---|---|---|---|
| AUTH-01 | Register / Login / Role-based access | Driver can log in with email | Pass |
| AUTH-02 | Register / Login / Role-based access | Driver can log in with phone number | Pass |
| AUTH-03 | Register / Login / Role-based access | Wrong password is rejected with a generic message | Pass |
| AUTH-04 | Register / Login / Role-based access | Account locks after 5 failed attempts | Pass |
| AUTH-05 | Register / Login / Role-based access | Registration validates email, phone and password | Pass |
| AUTH-06 | Register / Login / Role-based access | New driver can register and is signed in | Pass |
| AUTH-07 | Register / Login / Role-based access | Drivers cannot call admin functions (role-based access) | Pass |
| AUTH-08 | Register / Login / Role-based access | Signed-out users cannot book | Pass |
| AUTH-09 | Register / Login / Role-based access | Passwords are never stored in plain text | Pass |
| SRCH-01 | Search and filter stations | Search returns stations sorted by distance | Pass |
| SRCH-02 | Search and filter stations | Filter by connector type | Pass |
| SRCH-03 | Search and filter stations | Filter by max price | Pass |
| SRCH-04 | Search and filter stations | Filter by distance | Pass |
| SRCH-05 | Search and filter stations | Text search matches name | Pass |
| SRCH-06 | Search and filter stations | Inactive and deleted stations are hidden from drivers | Pass |
| RES-01 | Reserve, modify, cancel reservation | Driver can reserve a compatible charger and gets a confirmation + fee payment | Pass |
| RES-02 | Reserve, modify, cancel reservation | Overlapping booking on the same charger is rejected (no double booking) | Pass |
| RES-03 | Reserve, modify, cancel reservation | Back-to-back booking (end == start) is allowed for another driver | Pass |
| RES-04 | Reserve, modify, cancel reservation | Same driver cannot hold two reservations at the same time | Pass |
| RES-05 | Reserve, modify, cancel reservation | Connector mismatch is rejected | Pass |
| RES-06 | Reserve, modify, cancel reservation | Past, off-grid and too-far start times are rejected | Pass |
| RES-07 | Reserve, modify, cancel reservation | Cannot book without a saved payment method | Pass |
| RES-08 | Reserve, modify, cancel reservation | Available slots hide booked times and past times | Pass |
| RES-09 | Reserve, modify, cancel reservation | Driver can modify an upcoming reservation (re-validated) | Pass |
| RES-10 | Reserve, modify, cancel reservation | Cancelling >= 30 min before start refunds the fee | Pass |
| RES-11 | Reserve, modify, cancel reservation | Cancelling inside the last 30 min keeps the fee | Pass |
| RES-12 | Reserve, modify, cancel reservation | A driver cannot see or cancel another driver's reservation | Pass |
| HOLD-01 | Automatic hold and release of charger | Charger shows Reserved around the start time and Available again after the grace period | Pass |
| SES-01 | Check in, charging session, cost and payment | Check-in is refused too early | Pass |
| SES-02 | Check in, charging session, cost and payment | Check-in starts a session, charger becomes Occupied | Pass |
| SES-03 | Check in, charging session, cost and payment | Energy and cost grow with time at the charger price | Pass |
| SES-04 | Check in, charging session, cost and payment | Driver ends the session: cost charged, receipt payment created, charger released | Pass |
| SES-05 | Check in, charging session, cost and payment | Session ends automatically when the reservation time is over | Pass |
| SES-06 | Check in, charging session, cost and payment | Session ends automatically when the battery is full | Pass |
| SES-07 | Check in, charging session, cost and payment | Invalid battery level is rejected | Pass |
| ADM-01 | Admin: manage stations, chargers, users | Admin can create, edit and delete a station (soft delete keeps history) | Pass |
| ADM-02 | Admin: manage stations, chargers, users | Station and charger input validation | Pass |
| ADM-03 | Admin: manage stations, chargers, users | Cannot delete a station that still has upcoming reservations | Pass |
| ADM-04 | Admin: manage stations, chargers, users | Taking a charger out of service cancels its reservations with a full refund | Pass |
| ADM-05 | Admin: manage stations, chargers, users | Admin can suspend a driver, who can then no longer sign in | Pass |
| ADM-06 | Admin: manage stations, chargers, users | Flag and resolve a charger | Pass |
| IOT-01 | IoT sensor status updates | Sensor PLUG_IN/PLUG_OUT toggles Occupied | Pass |
| IOT-02 | IoT sensor status updates | Sensor FAULT sets Out of Service, flags the charger and ends an active session | Pass |
| IOT-03 | IoT sensor status updates | Random sensor simulation never throws | Pass |
| REP-01 | Dashboard, reports and utilization | Dashboard statistics are consistent | Pass |
| REP-02 | Dashboard, reports and utilization | Daily / weekly / monthly reports and totals add up | Pass |
| REP-03 | Dashboard, reports and utilization | Utilization rates are percentages | Pass |
| REP-04 | Dashboard, reports and utilization | Reservation / cancellation trends cover 14 days | Pass |
| BAK-01 | Backup and recovery | Backup exports JSON and restores the same data | Pass |
| BAK-02 | Backup and recovery | Corrupt or foreign files are rejected without touching data | Pass |
| BAK-03 | Backup and recovery | Snapshots can be created and restored | Pass |
| SEC-01 | Data security and validation | HTML in user data is escaped when rendered | Pass |
| SEC-02 | Data security and validation | Card numbers are validated and only last four digits are stored | Pass |

## B. Browser (end-to-end) tests

| Test ID | Use case | Steps / expected result | Status |
|---|---|---|---|
| E2E-01 | Search stations | Open the site as a guest: station list appears (8 stations). | Pass |
| E2E-02 | Filter stations | Connector filter narrows results; text search "kafd" returns exactly 1 station. | Pass |
| E2E-03 | Map view | Map view shows a pin for every station. | Pass |
| E2E-04 | Login redirect | A guest pressing Reserve is sent to Sign in, then returned to the reserve page. | Pass |
| E2E-05 | Reserve slot | Driver picks a free slot, confirms and sees a booking code CS-######. | Pass |
| E2E-06 | My reservations | The new reservation appears in the upcoming list. | Pass |
| E2E-07 | Check in | Driver checks in (battery 25%) and the live session page opens. | Pass |
| E2E-08 | End session / receipt | Driver ends the session; payment receipt with total is shown. | Pass |
| E2E-09 | Payment method validation | An invalid card number shows an inline error. | Pass |
| E2E-10 | Role-based access | A driver opening #/admin is redirected away. | Pass |
| E2E-11 | Admin dashboard | Admin signs in and lands on the dashboard; all 7 admin pages render. | Pass |
| E2E-12 | Manage stations | Admin creates a station and a charger through the forms. | Pass |
| E2E-13 | Responsive layout | No horizontal scrolling at 390 px width. | Pass |
| E2E-14 | Runtime errors | No console errors during the whole run (http:// and file://). | Pass |

**Result:** 53/53 business-rule tests and all 17 browser checks (grouped above) passed.
