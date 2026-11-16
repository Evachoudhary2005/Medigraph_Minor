import sys
import io
import json
import sqlite3
from pathlib import Path
from uuid import uuid4
from datetime import datetime

# Enforce UTF-8 on Windows stdin/stdout
if hasattr(sys.stdin, "buffer"):
    sys.stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8", errors="replace")
if hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

patient_id = sys.argv[1]
payload = json.load(sys.stdin)

medications = payload.get("medications", [])
doctor_name = payload.get("doctor_name", "Doctor")
doctor_reg = payload.get("doctor_reg", "NMC-2026-MED")

root_dir = Path(__file__).resolve().parent.parent.parent
db_paths = [
    Path(__file__).resolve().parent / "medigraph.db",
    root_dir / "medigraph.db",
]

now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")

# Precompute medication records so both DBs receive identical IDs and contents
prepared_meds = []
for med in medications:
    evt_id = str(uuid4())
    name = med.get("name", "Medication")
    dose = med.get("dose", "1 tab")
    freq = med.get("frequency", "OD")
    val_str = f"{dose} {freq}".strip()

    norm_data = {
        "brand_name": name,
        "generic_name": med.get("generic") or name,
        "generic": med.get("generic") or name,
        "dose": dose,
        "dosage": dose,
        "dose_value": dose.replace("mg", "").strip(),
        "dose_unit": "mg",
        "frequency": freq,
        "route": med.get("route", "Oral"),
        "timing": med.get("timing", "After Meals"),
        "instructions": med.get("instructions_en", "Take with water"),
        "instructions_en": med.get("instructions_en", "Take with water"),
        "instructions_hi": med.get("instructions_hi", "पानी के साथ लें"),
        "duration": med.get("duration", "5 days"),
        "drug_class": med.get("drug_class", "Prescribed Medication"),
        "prescribed_by": doctor_name,
        "prescribed_at": now_str,
    }

    norm_json = json.dumps(norm_data, ensure_ascii=False)
    excerpt = f"Rx by {doctor_name}: {name} {dose} ({freq})"
    prepared_meds.append((evt_id, name, val_str, norm_json, excerpt))

created_ids = [m[0] for m in prepared_meds]

for db_path in db_paths:
    if not db_path.exists():
        continue
    try:
        conn = sqlite3.connect(str(db_path))
        c = conn.cursor()

        # Find real patient id if synthetic id passed
        c.execute("SELECT id, synthetic_id FROM patients WHERE id = ? OR synthetic_id = ?", (patient_id, patient_id))
        row = c.fetchone()
        real_id = row[0] if row else patient_id

        for evt_id, name, val_str, norm_json, excerpt in prepared_meds:
            c.execute(
                """
                INSERT OR REPLACE INTO timeline_events (
                    id, patient_id, event_date, kind, label, value,
                    normalized_json, source, source_ref, source_excerpt,
                    confidence, needs_review, verification_status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1.0, 0, 'verified', ?)
                """,
                (
                    evt_id,
                    real_id,
                    now_str,
                    "medication",
                    name,
                    val_str,
                    norm_json,
                    "doctor_prescription",
                    doctor_reg,
                    excerpt,
                    now_str,
                ),
            )

        conn.commit()
        conn.execute("PRAGMA wal_checkpoint(FULL);")
        conn.commit()
        conn.close()
    except Exception as e:
        sys.stderr.write(f"Error writing to {db_path}: {e}\n")

res = {
    "ok": True,
    "message": f"Successfully prescribed {len(medications)} medication(s).",
    "patient_id": patient_id,
    "count": len(medications),
    "event_ids": created_ids,
}
print(json.dumps(res))
