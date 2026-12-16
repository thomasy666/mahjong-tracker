from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from . import live
from .avatars import AVATARS_DIR
from .database import init_db
from .routers import players, rounds, game, admin, sessions, rules, people, ai
import os

init_db()

app = FastAPI(title="Mahjong Tracker API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("MAHJONG_CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(players.router)
app.include_router(rounds.router)
app.include_router(game.router)
app.include_router(admin.router)
app.include_router(sessions.router)
app.include_router(rules.router)
app.include_router(people.router)
app.include_router(ai.router)

# Serve avatars
os.makedirs(AVATARS_DIR, exist_ok=True)
app.mount("/static/avatars", StaticFiles(directory=AVATARS_DIR), name="avatars")

@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.get("/api/events")
def events():
    return StreamingResponse(
        live.subscribe(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )

frontend_dir = os.getenv(
    "MAHJONG_FRONTEND_DIR",
    os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"),
)
assets_dir = os.path.join(frontend_dir, "assets")
index_path = os.path.join(frontend_dir, "index.html")

if os.path.exists(assets_dir):
    app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

if os.path.exists(index_path):
    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str):
        frontend_root = os.path.abspath(frontend_dir)
        requested_path = os.path.abspath(os.path.join(frontend_root, full_path))
        inside_root = os.path.commonpath([frontend_root, requested_path]) == frontend_root
        if inside_root and os.path.isfile(requested_path):
            return FileResponse(requested_path)
        return FileResponse(index_path)
