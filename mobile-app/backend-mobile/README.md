# Backend Mobile (FastAPI + Azure SQL)

Production-oriented backend for the mobile Expense Report app.

## Highlights

- FastAPI API surface matching the existing web app behavior.
- Azure SQL-ready persistence with SQLAlchemy + `pyodbc`.
- Session-token authentication.
- Daily/monthly summaries and Excel export endpoint.
- Optional Splitwise OAuth and API proxy endpoints.

## Run locally

1. Copy `.env.example` to `.env` and set your Azure SQL values.
2. Create virtual environment and install dependencies manually.
3. Start service:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8100
```

API docs: `http://localhost:8100/docs`

## Production notes

- Run behind a reverse proxy (Azure App Service, Azure Container Apps, or AKS ingress).
- Use managed secret storage (Azure Key Vault) for `.env` values in production.
- Restrict `CORS_ORIGINS` to known mobile schemes/origins only.
- Add proper database migrations (Alembic) before first production rollout.
