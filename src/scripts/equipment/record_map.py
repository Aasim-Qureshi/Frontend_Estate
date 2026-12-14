"""Equipment record access. Today: dummy data. Swap these two functions for
real DB calls (see realEstate/record_map.fetch_record) when data exists."""
import copy

from scripts.equipment.dummy_data import DUMMY_EQUIPMENT_RECORDS


def list_equipment_records() -> list:
    """All records, for the UI list."""
    return copy.deepcopy(DUMMY_EQUIPMENT_RECORDS)


async def fetch_equipment_record(record_id) -> dict:
    for rec in DUMMY_EQUIPMENT_RECORDS:
        if rec["id"] == str(record_id):
            return copy.deepcopy(rec)
    raise LookupError(f"Equipment record {record_id!r} not found")
