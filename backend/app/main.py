from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from .database import engine, Base
from .routers import players, rounds, game, admin, sessions
import os

Base.metadata.create_all(bind=engine)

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

# Serve avatars
avatars_dir = os.getenv(
    "MAHJONG_AVATARS_DIR",
    os.path.join(os.path.dirname(__file__), "..", "..", "static", "avatars"),
)
if os.path.exists(avatars_dir):
    app.mount("/static/avatars", StaticFiles(directory=avatars_dir), name="avatars")

@app.get("/api/health")
def health():
    return {"status": "ok"}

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
        requested_path = os.path.abspath(os.path.join(frontend_dir, full_path))
        frontend_root = os.path.abspath(frontend_dir)
        if requested_path.startswith(frontend_root) and os.path.isfile(requested_path):
            return FileResponse(requested_path)
        return FileResponse(index_path)
