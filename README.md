# SmartQueue — QR-Based Smart Hospital Queue Management System

> Eliminate physical queues. Patients scan a QR code and wait comfortably until their turn.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-brightgreen)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-18-blue)](https://react.dev)
[![MySQL](https://img.shields.io/badge/MySQL-8-orange)](https://mysql.com)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-4-black)](https://socket.io)

---

## Table of Contents

- [Overview](#overview)
- [Current Implementation Status](#current-implementation-status)
- [Target Features](#target-features)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Database Setup](#database-setup)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [Test Accounts](#test-accounts)
- [API Documentation](#api-documentation)
- [Project Structure](#project-structure)
- [Privacy & Security](#privacy--security)
- [Running Tests](#running-tests)
- [Troubleshooting](#troubleshooting)

---

## Overview

SmartQueue is a full-stack hospital queue management system designed to help patients — especially elderly people, pregnant women, and people with disabilities — avoid physically standing in long queues.

**How it works:**
1. A receptionist registers a patient and assigns them to a doctor's queue.
2. The system generates a unique token number and QR code for the visit.
3. The patient receives a printed or digital QR ticket.
4. The patient scans the QR code at any time to view their live queue position and estimated wait time.
5. The doctor calls patients in order. Priority patients are served first.
6. Real-time Socket.IO updates keep everyone informed.

**No cameras, CCTV, IoT, or hardware required.** QR scanning uses the patient's smartphone camera only to read the code.

---

## Current Implementation Status

The current working vertical slice includes staff login with rotating refresh tokens, patient registration, doctor/department selection, transaction-safe token numbering, configurable daily numbering, persistent QR tickets, public patient tracking, priority-aware ordering, doctor queue actions, configurable recalled-token expiry, live Socket.IO queue/display updates, a public waiting-room screen, admin queue settings, and database-backed analytics.

The remaining requested modules are not yet implemented: user/doctor/department administration, Web Push, and the complete multilingual translation workflow. Existing components for these areas are starter assets and should not be treated as operational features.

## Target Features

- Role-based staff authentication and authorization
- Opaque QR tracking links containing no patient information
- Real-time queue status, priority ordering, and coarse estimated wait times
- Patient registration and printed/downloadable QR tickets
- Public waiting-room display without patient names or other PII
- Admin queue analytics and per-doctor queue settings
- Requested future scope: staff and directory management, push notifications, and expanded localization

---

## Architecture

```
                    +-----------------------+
                    |   React Frontend       |
                    | (Vite + Tailwind CSS)  |
                    |  Port: 5173            |
                    +----------+------------+
                               |
                    HTTP REST + Socket.IO
                               |
                    +----------v------------+
                    |   Express Backend      |
                    |   (Node.js)            |
                    |   Port: 5000           |
                    +----------+------------+
                               |
                    mysql2 connection pool
                               |
                    +----------v------------+
                    |      MySQL 8           |
                    |  Database: smartqueue  |
                    +------------------------+
```

### Database relationships and queue consistency

- `users` has one optional `doctors` profile; staff-auth refresh sessions are stored as hashed, revocable rows in `refresh_tokens`.
- `doctors` and `departments` are many-to-many through `doctor_departments`. Each doctor has one `queue_settings` row.
- `patients`, `doctors`, and `departments` are referenced by each `queue_tokens` visit. A token has a unique random QR secret and a unique `(doctor_id, token_number, token_date)` key.
- `token_sequences` is keyed by `(doctor_id, token_date)`. Token creation locks that sequence row and inserts the token in one MySQL transaction.
- A `queue_tokens` row has at most one `consultations` row, while patient notifications and priority changes are linked to the token; priority audit rows also record the staff user.

The schema bootstrap uses `CREATE ... IF NOT EXISTS` and does not drop existing databases/tables. It is not a migration runner: apply reviewed migrations when changing an existing deployment.

---

## Prerequisites

- Node.js 18.0 or higher
- npm 8.0 or higher
- MySQL 8.0 or higher (running locally or remote)
- Git

---

## Installation

### 1. Clone the Repository

```bash
git clone <repository-url>
cd smartqueue
```

### 2. Install Backend Dependencies

```bash
cd backend
npm install
```

### 3. Install Frontend Dependencies

```bash
cd ../frontend
npm install
```

---

## Database Setup

### 1. Create the Database and Schema

```bash
mysql -u root -p < database/schema.sql
```

Or inside MySQL shell:
```sql
source /path/to/smartqueue/database/schema.sql
```

### 2. Load Seed Data

```bash
mysql -u root -p smartqueue < database/seed.sql
```

`seed.sql` is development-only and truncates existing application rows. Never run it against production data.

### 3. Set Real Password Hashes

The seed data contains placeholder hashes. Run this to set real bcrypt hashes:

```bash
cd backend
cp .env.example .env
# Edit .env with your database credentials, then:
npm run seed:hash
```

Passwords set:
- admin@smartqueue.com -> Admin@123
- reception@smartqueue.com -> Reception@123
- dr.sharma@smartqueue.com -> Doctor@123
- dr.patel@smartqueue.com -> Doctor@123
- dr.rao@smartqueue.com -> Doctor@123

---

## Configuration

### Backend (backend/.env)

Copy backend/.env.example to backend/.env:

```env
NODE_ENV=development
PORT=5000

# MySQL
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_password
DB_NAME=smartqueue

# JWT (use long random strings - at least 32 chars)
JWT_SECRET=your_very_long_jwt_secret
JWT_EXPIRES_IN=8h
JWT_REFRESH_SECRET=your_refresh_secret_different_from_jwt
JWT_REFRESH_EXPIRES_IN=7d

# Frontend URL (for CORS and QR code URLs)
FRONTEND_URL=http://localhost:5173

# Web Push - generate with: npx web-push generate-vapid-keys
VAPID_PUBLIC_KEY=your_vapid_public_key
VAPID_PRIVATE_KEY=your_vapid_private_key
VAPID_EMAIL=mailto:admin@yourhospital.com
```

**Generate VAPID keys:**
```bash
npx web-push generate-vapid-keys
```

### Frontend (frontend/.env)

Copy frontend/.env.example to frontend/.env:

```env
VITE_APP_NAME=SmartQueue
VITE_HOSPITAL_NAME=City General Hospital
```

In development, the Vite proxy handles API and Socket.IO requests automatically. No VITE_API_URL needed.

---

## Running the Application

### Development Mode

Terminal 1 (Backend):
```bash
cd backend
npm run dev
```
Server: http://localhost:5000

Terminal 2 (Frontend):
```bash
cd frontend
npm run dev
```
App: http://localhost:5173

### Production

```bash
# Build frontend
cd frontend && npm run build

# Start backend
cd ../backend && npm start
```

---

## Test Accounts

After running npm run seed:hash:

| Role         | Email                      | Password      |
|:-------------|:---------------------------|:--------------|
| Admin        | admin@smartqueue.com       | Admin@123     |
| Receptionist | reception@smartqueue.com   | Reception@123 |
| Doctor       | dr.sharma@smartqueue.com   | Doctor@123    |
| Doctor       | dr.patel@smartqueue.com    | Doctor@123    |
| Doctor       | dr.rao@smartqueue.com      | Doctor@123    |

Public pages (no login):
- Patient tracking: http://localhost:5173/track
- Waiting room display: http://localhost:5173/display/{doctorId}

---

## API Documentation

Base URL: http://localhost:5000/api

Staff endpoints require `Authorization: Bearer <accessToken>`. Successful responses use `{ "success": true, "data": ... }`.

### Authentication

POST /auth/login
```json
{ "email": "admin@smartqueue.com", "password": "Admin@123" }
```
Returns: { accessToken, refreshToken, user: { id, name, email, role } }

`POST /auth/refresh` accepts `{ "refreshToken": "..." }`, rotates the refresh session, and returns new access and refresh tokens. `POST /auth/logout` revokes active refresh sessions for the authenticated staff account. `GET /auth/me` returns the authenticated staff member.

### Directory and patient endpoints

- `GET /departments` — public list of active departments (IDs, names, descriptions)
- `GET /doctors` — list doctors and their department assignments (staff only)
- `GET /doctors/:doctorId/queue` — today's queue; patient names are staff-only
- `POST /patients` — receptionist/admin registration; fields: `full_name`, `age`, `gender`, `contact_number`, optional `address`
- `GET /patients?search=` and `GET /patients/:id` — staff-only patient lookup

### Queue endpoints

- `POST /queue/token` — receptionist/admin; body: `patient_id`, `doctor_id`, `department_id`, optional `priority_category` and `priority_reason`; returns stable QR image and tracking URL
- `GET /queue/token/:qrSecret` or `GET /track/:qrSecret` — public, rate-limited status and patient notifications; `qrSecret` is a 64-character random hex value
- `POST /queue/call-next` — doctor/admin; body: `doctor_id`
- `POST /queue/start`, `/queue/complete`, `/queue/skip` — doctor/admin; body includes `token_id`; completion optionally accepts `notes`
- `POST /queue/recall/:tokenId` — doctor/admin; returns skipped patient to the end of the queue
- `POST /queue/pause` and `/queue/resume` — doctor/admin; body: `doctor_id`
- `POST /queue/priority` — receptionist/admin; body: `token_id`, optional `priority_category` and `reason`; changes are audited
- `POST /queue/cancel/:tokenId` — receptionist/admin
- `GET /queue/display/:doctorId` — public display data; contains token numbers only
- `PUT /track/:qrSecret/notifications/:notificationId/read` — mark a notification read using the token's secure link

### Admin reporting and queue settings

- `GET /analytics/summary`, `/analytics/doctors`, `/analytics/weekly`, `/analytics/peak-hours` — admin-only reports over up to 31 calendar days; omit dates for the latest seven days
- `GET /settings/:doctorId` — admin-only settings for a doctor queue
- `PUT /settings/:doctorId` — update `fallback_duration_minutes` (1–60), `daily_reset`, `max_tokens_per_day` (1–500), and `recall_wait_minutes` (1–60)

When `daily_reset` is false, queue token numbers continue across dates while daily issuance limits remain in effect. Recalled patients who remain waiting past `recall_wait_minutes` are automatically marked skipped by a once-per-minute server job and may be recalled by staff again. User administration, doctor/department mutation, Web Push, and complete multilingual translation remain planned.

---

## Socket.IO Events

Connect to: http://localhost:5000

Client emits:
- join:token { qrSecret } - Subscribe to token updates
- join:doctor { doctorId } - Subscribe to doctor queue
- join:display { doctorId } - Subscribe to waiting room display
- leave:room { room } - Leave a joined room

Server emits:
- queue:updated { doctorId, tokens } - Staff queue changed; tracking secrets are omitted
- token:status { ... } - Status changed for a subscribed opaque tracking token
- display:updated { current_token, next_tokens } - Public waiting-room display changed

---

## Project Structure

```
smartqueue/
|-- backend/
|   |-- src/
|   |   |-- config/       # Environment and MySQL pool
|   |   |-- controllers/  # HTTP handlers
|   |   |-- middleware/   # Authentication, roles, validation, limits, errors
|   |   |-- routes/       # Express routers
|   |   |-- services/     # Queue operations, QR, estimates, notifications, sockets
|   |   |-- sockets/      # Socket.IO room authorization
|   |   |-- utils/        # API errors, crypto and async wrapper
|   |   `-- server.js     # HTTP/Socket.IO entry point
|   |-- tests/            # Jest unit and API-baseline tests
|   `-- scripts/          # Development password hash helper
|
|-- frontend/
|   `-- src/
|       |-- App.jsx       # Routes and role guards
|       |-- components/   # Layout, accessible UI, queue and QR widgets
|       |-- contexts/     # Auth, Socket.IO and in-app notification state
|       |-- pages/        # Admin overview/analytics/settings, receptionist, doctor, patient, display
|       |-- services/     # Axios API and Socket.IO clients
|       `-- utils/        # Formatters and English/Telugu/Hindi translation scaffold
|
`-- database/
    |-- schema.sql        # MySQL tables, indexes and relationships
    `-- seed.sql          # Development data (users, doctors, patients, tokens)
```

---

## Privacy and Security

- No PII in QR codes: QR codes contain only an opaque 64-hex random secret
- No patient data on public displays: Waiting room shows only token numbers
- bcrypt password hashing with 10 rounds
- JWT short-lived access tokens (15m default) and hashed, rotating refresh sessions (7d default)
- Rate limiting: 100 req/15min for API, 10 req/15min for auth endpoints
- Express-validator checks on implemented mutation and public tracking endpoints
- Priority audit log: every priority change logged with reason and staff ID
- Priority policy: emergency cases follow clinical triage, NOT automatic system escalation
- Helmet.js HTTP security headers

---

## Running Tests

```bash
cd backend
npm test
```

Coverage includes:
- `api.test.js`: health response, staff/admin route protection, malformed public token rejection
- `auth.test.js`: access-token claims
- `analytics.test.js`: default, reversed, and overlong date ranges
- `token.test.js`: opaque tracking secret and QR URL privacy
- `position.test.js` and `priority.test.js`: active queue order and explicit priority
- `estimate.test.js`: fallback, historical average, and rounded estimate behavior

Run with coverage:
```bash
npm run test:coverage
```

---

## Troubleshooting

**MySQL connection failed:**
- Windows: net start MySQL80
- Linux: sudo service mysql start
- Verify DB_PASSWORD in backend/.env

**QR code scan goes nowhere:**
- Check FRONTEND_URL in backend/.env matches your frontend URL
- QR encodes: {FRONTEND_URL}/track/{qrSecret}

**Socket.IO not updating:**
- Verify backend is on port 5000
- Check browser console for WebSocket errors
- Vite proxy in vite.config.js handles /socket.io in development

**Login fails after seeding:**
- Run: cd backend && npm run seed:hash
- This sets real bcrypt hashes for all test accounts

**Push notifications not working:**
- Generate VAPID keys: npx web-push generate-vapid-keys
- Paste keys into backend/.env
- Push notifications require HTTPS in production

---

Built for accessible, equitable healthcare.
