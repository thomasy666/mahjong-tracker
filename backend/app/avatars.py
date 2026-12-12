"""Avatar file storage."""

import os
import shutil
import uuid

AVATARS_DIR = os.getenv(
    "MAHJONG_AVATARS_DIR",
    os.path.join(os.path.dirname(__file__), "..", "..", "static", "avatars"),
)

MAX_AVATAR_BYTES = 5 * 1024 * 1024

# The stored extension comes from the file's actual content, never from the
# client's filename, so only real images are ever served from the avatars dir.
_SIGNATURES: list[tuple[bytes, str]] = [
    (b"\x89PNG\r\n\x1a\n", ".png"),
    (b"\xff\xd8\xff", ".jpg"),
    (b"GIF87a", ".gif"),
    (b"GIF89a", ".gif"),
]


def detect_image_extension(content: bytes) -> str | None:
    for signature, ext in _SIGNATURES:
        if content.startswith(signature):
            return ext
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return ".webp"
    return None


def save_avatar(content: bytes, ext: str) -> str:
    os.makedirs(AVATARS_DIR, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(AVATARS_DIR, filename), "wb") as f:
        f.write(content)
    return filename


def copy_avatar(filename: str | None) -> str | None:
    """Duplicate an avatar, so each player owns (and can delete) their own file."""
    if not filename or os.path.basename(filename) != filename:
        return None
    new_name = f"{uuid.uuid4().hex}{os.path.splitext(filename)[1]}"
    try:
        shutil.copyfile(os.path.join(AVATARS_DIR, filename), os.path.join(AVATARS_DIR, new_name))
    except FileNotFoundError:
        return None
    return new_name


def delete_avatar(filename: str | None) -> None:
    if not filename:
        return
    # Only plain filenames we generated; never follow a path.
    if os.path.basename(filename) != filename:
        return
    try:
        os.remove(os.path.join(AVATARS_DIR, filename))
    except FileNotFoundError:
        pass
