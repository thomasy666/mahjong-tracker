"""Live notifications over Server-Sent Events.

Sync endpoints broadcast to async streams: each stream has an asyncio.Queue
bound to the event loop it runs on. Subscribers are guarded by a lock because
endpoints may run in other threads.
"""

import asyncio
import threading

HEARTBEAT_SECONDS = 25
_QUEUE_SIZE = 32

_lock = threading.Lock()
_subscribers: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]] = set()


def _put(queue: asyncio.Queue[str], topic: str) -> None:
    if queue.full():
        try:
            queue.get_nowait()
        except asyncio.QueueEmpty:
            pass
    try:
        queue.put_nowait(topic)
    except asyncio.QueueFull:
        pass


def notify(topic: str) -> None:
    """Tell every subscriber something changed. Safe from any thread."""
    with _lock:
        subscribers = list(_subscribers)
    for loop, queue in subscribers:
        try:
            loop.call_soon_threadsafe(_put, queue, topic)
        except RuntimeError:
            # The subscribing loop is already closed.
            pass


async def subscribe():
    """Yield SSE events for changes, plus keep-alives while nothing happens."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[str] = asyncio.Queue(maxsize=_QUEUE_SIZE)
    entry = (loop, queue)
    with _lock:
        _subscribers.add(entry)
    try:
        yield ": connected\n\n"
        while True:
            try:
                topic = await asyncio.wait_for(queue.get(), timeout=HEARTBEAT_SECONDS)
            except asyncio.TimeoutError:
                yield ": ping\n\n"
            else:
                yield f"data: {topic}\n\n"
    finally:
        with _lock:
            _subscribers.discard(entry)


def reset() -> None:
    """Drop all subscribers (used between tests)."""
    with _lock:
        _subscribers.clear()
