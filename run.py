"""App Building Dashboard — double-click entry point.

Used by the packaged exe (PyInstaller). Starts the local server and
opens the browser automatically. If the dashboard is already running,
just opens the browser and exits.
"""

import multiprocessing
import socket
import sys
import threading
import webbrowser

import uvicorn

from main import app

PORT = 8080
URL = f"http://127.0.0.1:{PORT}"


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


def main() -> None:
    if port_in_use(PORT):
        print(f"Dashboard is already running — opening {URL}")
        try:
            webbrowser.open(URL)
        except Exception:
            pass
        return

    if os.path.isfile("database.txt") or (
        getattr(sys, "frozen", False)
        and os.path.isfile(os.path.join(os.path.dirname(sys.executable), "database.txt"))
    ):
        data_mode = "cloud database (database.txt)"
    else:
        data_mode = "local file (dashboard.db)"

    print()
    print("  App Building Dashboard")
    print(f"  Starting at:  {URL}")
    print(f"  Data: {data_mode}")
    print("  Your browser will open in a few seconds.")
    print("  Keep this window open while using the dashboard.")
    print("  To stop: close this window (or press Ctrl+C).")
    print()

    threading.Timer(1.5, lambda: _safe_open(URL)).start()
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


def _safe_open(url: str) -> None:
    try:
        webbrowser.open(url)
    except Exception:
        print(f"  Open this address in your browser:  {url}")


if __name__ == "__main__":
    multiprocessing.freeze_support()
    main()
