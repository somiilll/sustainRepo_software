"""The OCR job process: extraction runs here, so large files do not slow or block the web app."""
from __future__ import annotations

import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[2]
log = logging.getLogger("ocr.worker")


def supervise() -> None:
    """Called by the web app: keeps one worker process running."""
    def keep_alive() -> None:
        while True:
            env = {**os.environ, "OCR_WORKER_PARENT": str(os.getpid())}
            code = subprocess.Popen([sys.executable, "-m", "modules.ocr_extraction.worker"], cwd=BACKEND, env=env).wait()
            log.warning("OCR worker stopped with code %s; starting it again", code)
            time.sleep(5)

    threading.Thread(target=keep_alive, daemon=True, name="ocr-worker-supervisor").start()


def main() -> None:
    from dotenv import load_dotenv
    load_dotenv(BACKEND / ".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
    parent = int(os.environ["OCR_WORKER_PARENT"])
    from app.logging import configure_logging
    from modules.ocr_extraction.router import run_queue
    configure_logging()
    run_queue()
    while os.getppid() == parent:      # the web app restarted or stopped: this worker goes with it
        time.sleep(2)
    os._exit(0)


if __name__ == "__main__":
    main()
