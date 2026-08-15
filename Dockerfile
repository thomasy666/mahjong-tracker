FROM node:22-bookworm-slim AS frontend-build

WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MAHJONG_DATABASE_URL=sqlite:////data/mahjong.db \
    MAHJONG_AVATARS_DIR=/data/avatars \
    MAHJONG_FRONTEND_DIR=/app/frontend/dist

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/ ./backend/
COPY static/ ./static/
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

RUN mkdir -p /data/avatars

WORKDIR /app/backend
EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
