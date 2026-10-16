"""App Building Dashboard — double-click entry point.

Used by the packaged exe (PyInstaller). Starts the local server and
opens the browser automatically. If the dashboard is already running,
just opens the browser and exits. Any startup error is printed and
the window stays open so the message can be read.
"""

import multiprocessing
import socket
import sys
import threading
import traceback
import webbrowser

PORT = 8080
URL = f"http://127.0.0.1:{PORT}"


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _safe_open(url: str) -> None:
    try:
        webbrowser.open(url)
    except Exception:
        print(f"  Open this address in your browser:  {url}")


def _pause() -> None:
    try:
        input("\nPress Enter to close this window...")
    except Exception:
        pass


def main() -> None:
    print()
    print("  App Building Dashboard")
    print(f"  URL:  {URL}")

    if port_in_use(PORT):
        print("  Dashboard is already running — opening the browser.")
        _safe_open(URL)
        return

    try:
        from main import app  # noqa: F401  (imported here so errors stay readable)
        import uvicorn

        # Data mode hint for the console.
        from main import _database_file_url

        if _database_file_url():
            data_mode = "cloud database (database.txt)"
        else:
            data_mode = "local file (dashboard.db)"

        print(f"  Data: {data_mode}")
        print("  Your browser will open in a few seconds.")
        print("  Keep this window open while using the dashboard.")
        print("  To stop: close this window (or press Ctrl+C).")
        print()

        threading.Timer(1.5, lambda: _safe_open(URL)).start()
        uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
    except Exception:
        print()
        print("  ================= DASHBOARD ERROR =================")
        traceback.print_exc()
        print("  ===================================================")
        print("  Copy the text above and send it to your AI assistant.")
    finally:
        _pause()


if __name__ == "__main__":
    multiprocessing.freeze_support()
    main()
