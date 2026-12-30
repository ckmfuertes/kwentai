import json
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+asyncpg://postgres:postgres@localhost:5432/kwentai",
)
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("GEMINI_API_KEY", "dummy")
os.environ.setdefault("GEMINI_PRIMARY_MODEL", "gemini-2.5-flash")
os.environ.setdefault("GEMINI_FALLBACK_MODEL", "gemini-2.5-flash-lite")
os.environ.setdefault("DEV_AUTO_PROVISION_ACTIVE_PROFILE", "false")

from app.main import app  # noqa: E402


def main() -> None:
    output_path = BACKEND_DIR / "openapi.json"
    schema = app.openapi()
    output_path.write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote OpenAPI schema to {output_path}")


if __name__ == "__main__":
    main()
