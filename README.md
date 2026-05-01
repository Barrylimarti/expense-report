# Expense Report

A full-stack personal expense tracker with Splitwise integration.  
Track daily/monthly expenses, export to Excel, and sync splits directly to Splitwise.

---

## Prerequisites

| Tool | Version |
|------|---------|
| Python | 3.10+ |
| Node.js | 18+ |
| npm | 9+ |

---

## Project Structure

```
expense-report/
├── backend/      # FastAPI + SQLite
└── frontend/     # React + Vite
```

---

## 1. Backend Setup

```bash
cd backend
```

### Create & activate a virtual environment

```bash
python3 -m venv venv
source venv/bin/activate          # macOS / Linux
# venv\Scripts\activate           # Windows
```

### Install dependencies

```bash
pip install -r requirements.txt
```

### Configure environment variables

Create a `.env` file inside `backend/`:

```bash
touch .env
```

Add the following — only `SPLITWISE_*` vars are needed if you want Splitwise integration:

```env
# Splitwise OAuth (optional — skip if you don't need Splitwise)
SPLITWISE_CLIENT_ID=your_client_id
SPLITWISE_CLIENT_SECRET=your_client_secret
SPLITWISE_REDIRECT_URI=http://localhost:8000/splitwise/oauth/callback

# Frontend URL (used for OAuth redirect after login)
FRONTEND_URL=http://localhost:5173
```

> **Getting Splitwise credentials**: Go to https://secure.splitwise.com/apps/new, create an app, and set the **Callback URL** to `http://localhost:8000/splitwise/oauth/callback`.

### Start the backend

```bash
uvicorn main:app --reload --port 8000
```

The API will be available at **http://localhost:8000**.  
Interactive docs: **http://localhost:8000/docs**

---

## 2. Frontend Setup

Open a new terminal:

```bash
cd frontend
```

### Install dependencies

```bash
npm install
```

### Start the dev server

```bash
npm run dev
```

The app will be available at **http://localhost:5173**.

---

## 3. Using the App

1. **Register / Log in** with any username and password (stored locally in SQLite).
2. **Add expenses** using the form on the left sidebar.
3. **Export** the current month to Excel using the **Export Excel** button.
4. **Splitwise integration** (optional):
   - Click **SW — Not connected** in the sidebar.
   - Click **Login with Splitwise** and authorize the app.
   - Once connected, use the **"You pay as"** dropdown to select which Splitwise member represents you (important if the Splitwise account belongs to someone else).
   - When adding an expense, toggle **Also split on Splitwise** and pick a group or friends.

---

## 4. Building for Production

```bash
# Frontend
cd frontend
npm run build       # outputs to frontend/dist/

# Backend — serve with a production ASGI server
cd backend
uvicorn main:app --host 0.0.0.0 --port 8000
```

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `ModuleNotFoundError` | Make sure the virtual environment is activated before running uvicorn |
| Backend CORS errors | Ensure the frontend runs on port 5173 (or update `allow_origins` in `main.py`) |
| Splitwise OAuth not working | Check that `SPLITWISE_CLIENT_ID` and `SPLITWISE_CLIENT_SECRET` are set in `backend/.env` |
| `expenses.db` not found | The database is created automatically on first backend startup — no manual setup needed |
