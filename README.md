# SmartQueue — QR-Based Smart Hospital Queue Management

SmartQueue is a hardware-free hospital queue system that gives patients a QR-based
tracking link and helps receptionists, doctors, and administrators manage
outpatient queues in real time.

---

## 1. Problem

Hospital outpatient queues often create:

- Long physical waiting lines.
- Uncertain waiting times.
- Patients missing their turn when they leave the waiting area.
- Poor support for elderly, pregnant, disabled, or mobility-limited patients.
- Conflicting queue actions from multiple staff members.
- No reliable distinction between a registered patient and a patient who has arrived.
- Limited visibility of doctor availability and workload.
- Difficulty for patients who do not understand English.
- Weak audit trails for priority, presence, no-show, and reassignment decisions.

SmartQueue addresses these problems without cameras, CCTV, sensors, IoT devices,
or other hospital hardware. The patient only needs a QR ticket or tracking link.

---

## 2. Proposed Solution

SmartQueue provides:

- QR-based patient tracking with opaque random tracking secrets.
- Staff authentication with JWT, bcrypt, rotating refresh tokens, and role checks.
- Transaction-safe token allocation and queue state transitions.
- Dynamic waiting-time estimates using weighted doctor and department history.
- Estimated time ranges, update timestamps, and delay disclaimers.
- Patient presence check-in, absence tracking, grace periods, recall limits, and audit logs.
- Configurable priority fairness and general-patient escalation.
- Doctor availability states, schedules, workload reporting, and authorized reassignment.
- Database-backed notification history and channel preferences.
- Optional Web Push, FCM, and SMS provider adapters.
- English, Telugu, and Hindi patient-facing localization.
- Staff user administration APIs.
- Public waiting-room displays containing token numbers only.
- Printed and downloadable QR tickets.

### Current implementation status

The core modules are implemented in code. The optional external channels are
provider adapters and require real credentials:

- Web Push requires VAPID keys and browser support.
- FCM requires provider credentials and endpoint configuration.
- SMS requires an SMS gateway endpoint and API key.

The automated suite currently covers unit/API-baseline behavior. It does not
replace live MySQL concurrency testing, browser end-to-end testing, or production
security/deployment validation.

---

## 3. Architecture

```text
React Frontend (Vite)
        |
        | HTTP REST + Socket.IO
        v
Express / Node.js Backend
        |
        | mysql2 connection pool
        v
MySQL 8 Database
```

### Main backend areas

```text
backend/
  src/
    config/       Environment and MySQL pool
    controllers/  HTTP request handlers
    middleware/   Authentication, roles, validation, rate limits, errors
    routes/       Express route definitions
    services/     Queue, estimate, presence, notification, availability logic
    sockets/      Socket.IO room authorization
    utils/        API errors, crypto, async wrappers
    server.js     HTTP and Socket.IO entry point
  tests/          Jest unit and API-baseline tests
```

### Main frontend areas

```text
frontend/
  src/
    components/   Layout, queue, QR, and UI components
    contexts/     Authentication, Socket.IO, notifications
    i18n/         English, Telugu, and Hindi resources
    pages/        Patient, receptionist, doctor, and admin pages
    services/     Axios API and Socket.IO clients
```

### Database design

- `users` stores staff accounts and roles.
- `refresh_tokens` stores hashed, rotating refresh sessions.
- `patients` stores patient records created by authorized staff.
- `doctors` and `departments` are linked through `doctor_departments`.
- `queue_tokens` stores visit-specific token, priority, queue, and presence state.
- `token_sequences` supports race-safe token allocation.
- `consultations` stores start time, completion time, duration, and notes.
- `notifications` stores channel, delivery status, attempts, deduplication, and read state.
- `presence_logs`, `no_show_logs`, `queue_audit_logs`, and
  `doctor_availability_logs` preserve operational audit history.
- `doctor_reassignments` preserves authorized reassignment history.
- `doctor_schedules` stores configured working schedules.
- `patient_language_preferences` stores patient locale preferences.
- `notification_preferences` and `notification_devices` store channel preferences.

### Queue consistency

- Critical queue operations use MySQL transactions.
- Queue sequence rows and queue tokens are locked where necessary.
- Queue state transitions are validated on the backend.
- Transient deadlocks and lock wait failures are retried.
- Socket.IO updates are emitted after database commits.
- The public display and patient tracking page expose only approved fields.

---

## 4. Technology Stack

### Frontend

- React 18
- Vite 5
- React Router
- Axios
- Tailwind CSS
- Socket.IO Client
- react-i18next / i18next
- html5-qrcode
- jsPDF
- Recharts

### Backend

- Node.js 18+
- Express.js
- MySQL 8 with `mysql2`
- JWT and bcrypt
- Socket.IO
- Express Validator
- Helmet and CORS
- Express Rate Limit
- node-cron
- qrcode
- web-push
- Winston/Morgan logging
- Jest and Supertest

### Database

- MySQL 8
- InnoDB
- `utf8mb4`
- Foreign keys, unique constraints, indexes, and transactions

---

## 5. Steps for Running the Project

### 5.1 Prerequisites

Install:

- Node.js 18 or newer
- npm
- MySQL 8
- Git

Start MySQL before starting the backend.

### 5.2 Install dependencies

```powershell
cd C:\Users\bhona\smartqueue\backend
npm install

cd ..\frontend
npm install
```

### 5.3 Configure the backend

```powershell
cd ..\backend
Copy-Item .env.example .env
```

Edit `backend\.env`:

```env
NODE_ENV=development
PORT=5000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=smartqueue

JWT_SECRET=your_long_random_access_secret
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=your_different_long_random_refresh_secret
JWT_REFRESH_EXPIRES_IN=7d

FRONTEND_URL=http://localhost:5173
```

Use two different long random values for the JWT secrets.

### 5.4 Prepare MySQL

#### Fresh database

```powershell
cd C:\Users\bhona\smartqueue
Get-Content -Raw .\database\schema.sql |
  & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
```

#### Existing database

Back up the database first:

```powershell
& "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe" `
  -u root -p smartqueue > C:\Users\bhona\smartqueue\smartqueue-backup.sql
```

Apply the versioned migration:

```powershell
Get-Content -Raw .\database\migrations\001_phase2_improvements.sql |
  & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p smartqueue
```

Do not run `schema.sql` or `seed.sql` against an existing database that must
preserve records.

### 5.5 Load development seed data

Only use this on a fresh development database:

```powershell
Get-Content -Raw .\database\seed.sql |
  & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p smartqueue

cd .\backend
npm run seed:hash
```

The seed script truncates application tables. Never run it against production.

### 5.6 Configure the frontend

```powershell
cd ..\frontend
Copy-Item .env.example .env
```

For development, leave API and Socket.IO URLs empty so Vite uses its proxy:

```env
VITE_API_URL=
VITE_SOCKET_URL=
VITE_APP_NAME=SmartQueue
VITE_HOSPITAL_NAME=City General Hospital
```

### 5.7 Start the backend

Terminal 1:

```powershell
cd C:\Users\bhona\smartqueue\backend
npm run dev
```

Backend:

```text
http://localhost:5000
```

Health check:

```text
http://localhost:5000/api/health
```

### 5.8 Start the frontend

Terminal 2:

```powershell
cd C:\Users\bhona\smartqueue\frontend
npm run dev
```

Frontend:

```text
http://localhost:5173
```

### 5.9 Test accounts

After running `npm run seed:hash`:

| Role | Email | Password |
|---|---|---|
| Admin | admin@smartqueue.com | Admin@123 |
| Receptionist | reception@smartqueue.com | Reception@123 |
| Doctor | dr.sharma@smartqueue.com | Doctor@123 |
| Doctor | dr.patel@smartqueue.com | Doctor@123 |
| Doctor | dr.rao@smartqueue.com | Doctor@123 |

### 5.10 Main URLs

- Login: `http://localhost:5173/login`
- Patient tracking: `http://localhost:5173/track`
- Waiting-room display: `http://localhost:5173/display/1`
- Receptionist: `http://localhost:5173/receptionist`
- Doctor: `http://localhost:5173/doctor`
- Admin: `http://localhost:5173/admin`

Replace `1` in the display URL with a real doctor ID.

---

## 6. Other Project-Related Information

### 6.1 Core workflows

1. Receptionist registers a patient.
2. The system creates a token and QR tracking link.
3. The patient checks in through reception or the secure tracking link.
4. The doctor calls the next eligible patient.
5. The doctor starts and completes the consultation.
6. The patient sees updated status and estimated waiting range.
7. The public display shows only the current and next token numbers.

### 6.2 API documentation

Base URL:

```text
http://localhost:5000/api
```

Staff endpoints require:

```text
Authorization: Bearer <accessToken>
```

Important endpoint groups:

- `/auth` — login, refresh, logout, current staff
- `/users` — administrator staff management
- `/departments` — active department directory
- `/doctors` — doctor directory, queue, availability, schedule, workload, reassignment
- `/patients` — patient registration and staff-only lookup
- `/queue` — token creation, queue actions, presence, priority, and public display
- `/track` — public tracking, language, notification preferences, and devices
- `/notifications` — staff notification history
- `/settings` — per-doctor queue policy
- `/analytics` — administrator reports

Successful responses use:

```json
{
  "success": true,
  "data": {}
}
```

### 6.3 Notification channels

Notification records are stored in MySQL and include:

- Event type
- Channel
- Delivery status
- Attempt count
- Last error
- Deduplication key
- Locale
- Delivery time
- Retry time
- Read state

The notification retry job runs every five minutes.

Optional environment variables:

```env
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_EMAIL=mailto:admin@yourhospital.com

FCM_SERVER_KEY=
FCM_ENDPOINT=https://fcm.googleapis.com/fcm/send

SMS_ENDPOINT=
SMS_API_KEY=
```

### 6.4 Security and privacy

- QR codes contain only opaque random tracking secrets.
- Patient names and phone numbers are not placed inside QR codes.
- Passwords use bcrypt.
- Access tokens are short-lived.
- Refresh sessions are hashed and rotated.
- Server-side authorization is used for staff operations.
- Public tracking validates the tracking secret on every request.
- CORS, Helmet, validation, and rate limiting are configured.
- Sensitive queue operations are audit logged.
- The public waiting-room display contains token numbers only.

### 6.5 Testing

Backend tests:

```powershell
cd C:\Users\bhona\smartqueue\backend
npm test
```

Frontend lint:

```powershell
cd C:\Users\bhona\smartqueue\frontend
npm run lint
```

Frontend production build:

```powershell
cd C:\Users\bhona\smartqueue\frontend
npm run build
```

The current tests cover:

- Authentication claims
- API protection
- Analytics date validation
- QR secret privacy
- Queue ordering
- Priority fairness
- Waiting-time estimation
- Presence transitions
- Transaction retry behavior

Not yet verified:

- Real MySQL concurrent registration at 10/50 simultaneous requests
- Browser end-to-end workflows
- Real Web Push, FCM, and SMS delivery
- Production HTTPS and monitoring
- Production backup/restore and rollback
- Appointment scheduling
- Multi-hospital tenant isolation

### 6.6 Troubleshooting

**Access denied for MySQL user**

Update `backend\.env`:

```env
DB_PASSWORD=your_actual_mysql_password
```

**Too many requests**

The backend uses in-memory rate limiting. Restart the backend during development,
or wait for the configured window to expire.

**QR scan does not open tracking**

Confirm `FRONTEND_URL` in `backend\.env` matches the frontend URL.

**Socket.IO does not update**

- Confirm the backend is running on port 5000.
- Confirm Vite proxy configuration is active.
- Check browser console errors.

**Notification channel not working**

- Configure the relevant provider variables.
- For Web Push, generate VAPID keys.
- For SMS and FCM, confirm the provider accepts the request format used by
  `notificationService.js`.

---

Built for accessible, equitable healthcare.
