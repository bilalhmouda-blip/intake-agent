# deploy/migrate_sqlite_to_postgres.py
# Copy intakes and events from the SQLite file to Postgres (Supabase).
# Usage (on the server, as root): migrate_sqlite_to_postgres.py <sqlite-path> <postgres-url-file>
import sys
from datetime import timezone

from sqlalchemy import create_engine, func, insert, select, text

sys.path.insert(0, "/opt/intake-agent/backend")
from app.db import Base, Event, Intake  # noqa: E402

sqlite_path, url_file = sys.argv[1], sys.argv[2]
pg_url = open(url_file).read().strip().replace("postgresql://", "postgresql+psycopg://", 1)

src = create_engine(f"sqlite:///{sqlite_path}")
dst = create_engine(pg_url, pool_pre_ping=True)
Base.metadata.create_all(dst)


def utc(row: dict) -> dict:
    for k, v in row.items():
        if hasattr(v, "tzinfo") and v is not None and v.tzinfo is None:
            row[k] = v.replace(tzinfo=timezone.utc)
    return row


with src.connect() as s, dst.begin() as d:
    for model in (Intake, Event):
        t = model.__table__
        existing = d.execute(select(func.count()).select_from(t)).scalar()
        if existing:
            print(f"{t.name}: target already has {existing} rows, skipped")
            continue
        rows = [utc(dict(r)) for r in s.execute(select(t)).mappings()]
        if rows:
            d.execute(insert(t), rows)
        print(f"{t.name}: copied {len(rows)} rows")
    d.execute(text("SELECT setval(pg_get_serial_sequence('events','id'), COALESCE((SELECT MAX(id) FROM events), 1))"))

with dst.connect() as d:
    print("check:", d.execute(select(func.count()).select_from(Intake.__table__)).scalar(), "intakes,",
          d.execute(select(func.count()).select_from(Event.__table__)).scalar(), "events in Postgres")
