# Expense Report Mobile Replica

This module adds a production-oriented mobile replica of your existing expense-report project.

## Module layout

- `frontend-mobile/` -> Expo + React Native client
- `backend-mobile/` -> FastAPI backend for mobile, Azure SQL ready

## Feature parity implemented

- Login / Register / persistent session
- Add expense, list expenses, delete expense
- Day-wise and month-wise summaries
- Monthly Excel export
- Splitwise connect/disconnect/status + OAuth callback path
- Splitwise equal-group sync from mobile add-expense flow

## Production-oriented architecture notes

- Backend uses SQLAlchemy models compatible with Azure SQL Server through `pyodbc`.
- Mobile auth token uses `expo-secure-store` rather than plain async storage.
- Backend CORS is env-configurable and should be restricted per environment.
- Mobile app uses deep-link capable scheme (`expensemobile://`) for OAuth callback in release builds.
- Expo EAS config (`frontend-mobile/eas.json`) included for store build flow.

## Manual dependency install commands (not executed)

### 1) Backend mobile

```bash
cd mobile-app/backend-mobile
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

### 2) Frontend mobile

```bash
cd mobile-app/frontend-mobile
npm install
cp .env.example .env
```

## Run locally after install

### Start backend

```bash
cd mobile-app/backend-mobile
source .venv/bin/activate
uvicorn app.main:app --reload --host 0.0.0.0 --port 8100
```

### Start Expo app

```bash
cd mobile-app/frontend-mobile
npm run start
```

## Azure SQL setup notes

Set `DATABASE_URL` in `backend-mobile/.env` to your Azure SQL database:

```env
DATABASE_URL=mssql+pyodbc://<db_user>:<db_password>@<server>.database.windows.net:1433/<db_name>?driver=ODBC+Driver+18+for+SQL+Server&Encrypt=yes&TrustServerCertificate=no&Connection+Timeout=30

```

Also ensure ODBC Driver 18 for SQL Server is installed on the host/container running backend.

## Splitwise OAuth Callback URLs

For this mobile app, there are two callback values involved:

- Splitwise app callback (configured in Splitwise developer app):
	`SPLITWISE_REDIRECT_URI=http://localhost:8100/splitwise/oauth/callback`
- Backend deep-link target after token exchange (`FRONTEND_MOBILE_URL` in backend `.env`):
	- Local Expo simulator/dev client: `exp://<YOUR_LOCAL_IP>:8081/--/oauth/callback`
	- Production app: `expensemobile://oauth/callback`

Example local backend env values:

```env
SPLITWISE_REDIRECT_URI=http://localhost:8100/splitwise/oauth/callback
FRONTEND_MOBILE_URL=exp://192.168.1.10:8081/--/oauth/callback
```

## Local Simulator Test Flow (Splitwise)

1. Start backend on `8100`.
2. Start Expo app on `8081`.
3. Set `FRONTEND_MOBILE_URL` to your machine LAN IP based Expo URL (`exp://<LAN-IP>:8081/--/oauth/callback`).
4. In Splitwise developer app, set callback URL exactly to `http://localhost:8100/splitwise/oauth/callback`.
5. Open app and sign in. First time, a pop-up asks to connect Splitwise.
6. Tap Login, complete Splitwise auth.
7. App should receive deep link and show "Successfully connected".
8. Open Add Expense and verify Splitwise sync controls are visible.

## Apple App Store readiness checklist

1. Set real iOS bundle identifier in `frontend-mobile/app.json`.
2. Add production app icon and splash assets.
3. Configure production API URL in `frontend-mobile/.env`.
4. Configure Splitwise OAuth redirect for production scheme: `expensemobile://oauth/callback`.
5. Prepare privacy policy and terms URLs in app metadata.
6. Build with EAS and submit from `frontend-mobile`.

## Notes

- This scaffold intentionally does not run dependency installation or app execution.
- The mobile form currently supports Splitwise equal-group sync; advanced friend/manual split UX can be added in a follow-up iteration.
