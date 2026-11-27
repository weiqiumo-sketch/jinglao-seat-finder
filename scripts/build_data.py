#!/usr/bin/env python3
"""Build the static seat lookup data from the supplied Excel workbook."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

import openpyxl


IMAGE_WIDTH = 7017
IMAGE_HEIGHT = 4963


def table_positions() -> dict[str, tuple[float, float]]:
    """Return table-number positions measured on the 300 dpi venue plan."""

    positions: dict[str, tuple[float, float]] = {}

    # Main playground: two facing columns, numbered from the stage outwards.
    for row in range(24):
        y = 1570 + row * 110
        positions[f"{65 + row:03d}"] = (1920, y)
        positions[f"{112 - row:03d}"] = (2030, y)

    # Tables along the road-side diagonal.
    positions.update(
        {
            "387": (4071, 3010),
            "388": (3974, 3056),
            "389": (3879, 3101),
            "390": (3784, 3148),
            "391": (3686, 3191),
            "392": (3590, 3235),
            "393": (3493, 3282),
            "397": (3559, 3419),
            "398": (3655, 3373),
            "399": (3752, 3328),
            "400": (3850, 3284),
            "401": (3944, 3238),
            "402": (4042, 3192),
            "440": (3897, 3387),
            "441": (3801, 3430),
            "442": (3704, 3477),
            "443": (3609, 3522),
            "444": (3515, 3570),
            "445": (3417, 3613),
            "446": (3320, 3659),
        }
    )
    return positions


def clean_text(value: object) -> str:
    if value is None:
        return ""
    return re.sub(r"\s+", "", str(value))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--xlsx", required=True, help="Path to the source workbook")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data" / "seating.js",
    )
    args = parser.parse_args()

    source = Path(args.xlsx).expanduser().resolve()
    workbook = openpyxl.load_workbook(source, read_only=False, data_only=True)
    sheet = workbook.active

    current_table = ""
    people: list[dict[str, object]] = []
    skipped_rows: list[int] = []

    for row_index in range(2, sheet.max_row + 1):
        table_value = sheet.cell(row_index, 1).value
        if table_value not in (None, ""):
            current_table = str(table_value).strip().zfill(3)

        seat_value = sheet.cell(row_index, 4).value
        name = clean_text(sheet.cell(row_index, 5).value)
        note = clean_text(sheet.cell(row_index, 6).value)

        if not name and seat_value in (None, ""):
            continue
        if not name or seat_value in (None, "") or not current_table:
            skipped_rows.append(row_index)
            continue

        try:
            seat = int(float(seat_value))
        except (TypeError, ValueError):
            skipped_rows.append(row_index)
            continue

        record: dict[str, object] = {
            "id": f"{current_table}-{seat:02d}-{len(people) + 1:04d}",
            "name": name,
            "t": current_table,
            "s": seat,
        }
        if note:
            record["note"] = note
        people.append(record)

    positions = table_positions()
    used_tables = sorted({str(person["t"]) for person in people})
    missing_positions = [table for table in used_tables if table not in positions]
    if missing_positions:
        raise ValueError(f"缺少台号坐标: {', '.join(missing_positions)}")

    tables: dict[str, dict[str, object]] = {}
    table_counts = Counter(str(person["t"]) for person in people)
    for table in used_tables:
        x, y = positions[table]
        tables[table] = {
            "x": round(x / IMAGE_WIDTH, 6),
            "y": round(y / IMAGE_HEIGHT, 6),
            "people": table_counts[table],
            "zone": "主操场席区" if 65 <= int(table) <= 112 else "临路席区",
        }

    duplicate_names = sorted(
        name
        for name, count in Counter(str(person["name"]) for person in people).items()
        if count > 1
    )
    payload = {
        "meta": {
            "event": "2026年敬老节",
            "team": "厦边小组3队",
            "people": len(people),
            "tables": len(used_tables),
            "duplicateNames": duplicate_names,
            "source": source.name,
            "imageWidth": IMAGE_WIDTH,
            "imageHeight": IMAGE_HEIGHT,
        },
        "gate": {
            "x": round(1560 / IMAGE_WIDTH, 6),
            "y": round(4585 / IMAGE_HEIGHT, 6),
        },
        "tables": tables,
        "people": sorted(
            people,
            key=lambda person: (str(person["t"]), int(person["s"]), str(person["name"])),
        ),
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    content = "window.SEATING_DATA = "
    content += json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    content += ";\n"
    args.output.write_text(content, encoding="utf-8")

    print(f"已生成: {args.output}")
    print(f"人员: {len(people)}，台号: {len(used_tables)}，重名: {len(duplicate_names)}")
    if skipped_rows:
        print(f"有内容但未导入的行: {skipped_rows}")


if __name__ == "__main__":
    main()
