#!/usr/bin/env python3
"""Extract the InTouch tag catalog from the workbook using only Python's stdlib."""

import argparse
import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree


NAMESPACE = {
    "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    "relationships": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "package": "http://schemas.openxmlformats.org/package/2006/relationships",
}
FIELDS = [
    "Nama Tag",
    "Komentar",
    "Tipe Tag",
    "Tipe Data",
    "Sumber",
    "Alarm Group",
    "Item I/O",
    "Min (EU)",
    "Max (EU)",
    "Min Raw",
    "Max Raw",
    "Panjang Maks Pesan",
    "Nilai Awal (Pesan)",
]


def column_name(cell_reference):
    return re.match(r"[A-Z]+", cell_reference).group(0)


def read_cell_value(cell, shared_strings):
    inline = cell.find("main:is", NAMESPACE)
    if inline is not None:
        return "".join(part.text or "" for part in inline.findall(".//main:t", NAMESPACE))
    value = cell.find("main:v", NAMESPACE)
    if value is None or value.text is None:
        return ""
    if cell.attrib.get("t") == "s":
        return shared_strings[int(value.text)]
    return value.text


def extract_records(workbook_path):
    with zipfile.ZipFile(workbook_path) as workbook:
        workbook_xml = ElementTree.fromstring(workbook.read("xl/workbook.xml"))
        relationships_xml = ElementTree.fromstring(
            workbook.read("xl/_rels/workbook.xml.rels")
        )
        relationships = {
            relation.attrib["Id"]: relation.attrib["Target"]
            for relation in relationships_xml.findall("package:Relationship", NAMESPACE)
        }

        shared_strings = []
        if "xl/sharedStrings.xml" in workbook.namelist():
            strings_xml = ElementTree.fromstring(workbook.read("xl/sharedStrings.xml"))
            shared_strings = [
                "".join(part.text or "" for part in item.findall(".//main:t", NAMESPACE))
                for item in strings_xml.findall("main:si", NAMESPACE)
            ]

        sheets = workbook_xml.findall("main:sheets/main:sheet", NAMESPACE)
        sheet = next((item for item in sheets if item.attrib["name"] == "Semua Tag"), None)
        if sheet is None:
            raise ValueError("Workbook tidak memiliki sheet 'Semua Tag'.")

        target = relationships[sheet.attrib[f"{{{NAMESPACE['relationships']}}}id"]]
        sheet_path = (Path("xl") / target).as_posix() if not target.startswith("/") else target.lstrip("/")
        if not sheet_path.startswith("xl/"):
            sheet_path = f"xl/{sheet_path}"
        sheet_xml = ElementTree.fromstring(workbook.read(sheet_path))
        rows = sheet_xml.findall(".//main:sheetData/main:row", NAMESPACE)
        if not rows:
            raise ValueError("Sheet 'Semua Tag' kosong.")

        header_cells = {
            column_name(cell.attrib["r"]): read_cell_value(cell, shared_strings)
            for cell in rows[0].findall("main:c", NAMESPACE)
        }
        columns = {header: column for column, header in header_cells.items()}
        missing = [field for field in FIELDS if field not in columns]
        if missing:
            raise ValueError(f"Kolom wajib tidak ditemukan: {', '.join(missing)}")

        records = []
        for row in rows[1:]:
            cell_values = {
                column_name(cell.attrib["r"]): read_cell_value(cell, shared_strings)
                for cell in row.findall("main:c", NAMESPACE)
            }
            values = [cell_values.get(columns[field], "") for field in FIELDS]
            if values[0].strip():
                records.append(values)
        return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path, help="Path to tagname_InTouch.xlsx")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("src/data/tagDatabase.json"),
        help="Output JSON path (default: src/data/tagDatabase.json)",
    )
    arguments = parser.parse_args()

    records = extract_records(arguments.workbook)
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    arguments.output.write_text(
        json.dumps(records, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Imported {len(records):,} tags into {arguments.output}")


if __name__ == "__main__":
    main()
