#!/bin/sh
# Start da API no Render: aplica migrations (role neondb_owner) e sobe o uvicorn.
set -e
uv run --no-dev alembic upgrade head
exec uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
  --proxy-headers --forwarded-allow-ips="*"
