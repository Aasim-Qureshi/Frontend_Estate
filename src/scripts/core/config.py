"""Central configuration for the Python worker.

One place for the ValueTech backend address. Set VALUETECH_BACKEND_URL to point
the worker somewhere else (for example the remote server). The BACKEND_URL
value in .env belongs to an older setup and is deliberately ignored here.
"""
import os

BACKEND_URL = os.environ.get("VALUETECH_BACKEND_URL", "http://localhost:3000").rstrip("/")
API_BASE = f"{BACKEND_URL}/api"
