# SmartQueue API

Base URL: `/api`.

All staff endpoints require `Authorization: Bearer <accessToken>`.

## Queue and presence

- `POST /queue/token` — create a visit token.
- `POST /queue/call-next` — call the next eligible patient.
- `POST /queue/start` — start consultation.
- `POST /queue/complete` — complete consultation.
- `POST /queue/skip` — skip a called patient; accepts optional `reason`.
- `POST /queue/recall/:tokenId` — recall a skipped patient; accepts optional `reason`.
- `POST /queue/presence` — update presence status.
- `POST /queue/check-in/:qrSecret` — public secure digital check-in.
- `POST /queue/priority` — change priority category and reason.

## Doctor operations

- `GET /doctors/workload` — list doctor workload and availability.
- `POST /doctors/:doctorId/availability` — update availability status.
- `POST /doctors/:doctorId/schedule` — replace a doctor schedule.
- `POST /doctors/reassign` — authorized waiting-patient reassignment.

## Patient tracking and notifications

- `GET /track/:qrSecret` — public queue status.
- `PUT /track/:qrSecret/language` — persist locale (`en`, `te`, `hi`).
- `PUT /track/:qrSecret/preferences` — notification preferences.
- `POST /track/:qrSecret/devices` — register Web Push or FCM device.
- `GET /track/:qrSecret/vapid-key` — public Web Push key for the valid tracking link.
- `GET /track/:qrSecret/notifications` — notification history.
- `PUT /track/:qrSecret/notifications/:notificationId/read` — mark notification read.

## Staff administration

- `GET /users` — list staff.
- `POST /users` — create staff.
- `PUT /users/:id` — update staff.
- `DELETE /users/:id` — deactivate staff.
- `POST /users/:id/reset-password` — reset password.

## Queue settings

- `GET /settings/:doctorId`
- `PUT /settings/:doctorId`

Settings include fallback duration, daily numbering, token cap, recall policy, grace period, recall limit, mandatory check-in, priority fairness interval, and escalation threshold.