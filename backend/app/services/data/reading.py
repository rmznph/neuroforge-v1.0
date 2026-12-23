"""Turn an uploaded file into a clean DataFrame.

Afterwards every column is either numeric (int or float, without infinities) or
holds only strings and missing values.
"""

import io
import json
import re
import zipfile
from collections.abc import Callable
from typing import Any

import numpy as np
import pandas as pd

from app.services.data import DataError

MAX_COLUMNS = 1000
MAX_CELLS = 50_000_000
# XLSX and NPZ are ZIP archives: a small file may unpack into gigabytes.
MAX_UNPACKED_BYTES = 300 * 1024 * 1024

ZIP_SIGNATURE = b"PK\x03\x04"
ARCHIVE_FORMATS = {"xlsx", "npz"}


def check_signature(file_format: str, head: bytes) -> None:
    """Reject a file whose first bytes do not match its extension."""
    if not head:
        raise DataError("Файл пустой.")
    is_text = b"\x00" not in head
    if file_format in ARCHIVE_FORMATS:
        matches = head.startswith(ZIP_SIGNATURE)
    else:
        matches = is_text and not head.startswith(ZIP_SIGNATURE)
    if not matches:
        raise DataError(f"Содержимое файла не похоже на {file_format.upper()}.")


def _decode(content: bytes) -> str:
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        # Excel on a Russian Windows saves CSV in this encoding.
        return content.decode("cp1251", errors="replace")


def _delimiter(text: str) -> str:
    header = text.lstrip("\r\n").partition("\n")[0]
    unquoted = re.sub(r'"[^"]*"', "", header)
    return max([",", ";", "\t", "|"], key=unquoted.count)


def _read_text_table(content: bytes, delimiter: str | None) -> pd.DataFrame:
    text = _decode(content)
    delimiter = delimiter or _delimiter(text)
    frame = pd.read_csv(io.StringIO(text), sep=delimiter, low_memory=False, index_col=False)
    if delimiter != ",":
        for position in range(frame.shape[1]):
            column = frame.iloc[:, position]
            if not pd.api.types.is_numeric_dtype(column):
                frame.isetitem(position, _parse_decimal_commas(column))
    return frame


def _parse_decimal_commas(column: pd.Series) -> pd.Series:
    present = column.dropna().astype(str)
    if present.empty or not present.str.fullmatch(r"\s*[-+]?\d+(,\d+)?\s*").all():
        return column
    return pd.to_numeric(column.astype("object").str.replace(",", ".", regex=False))


def _check_archive(content: bytes) -> None:
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        if sum(entry.file_size for entry in archive.infolist()) > MAX_UNPACKED_BYTES:
            raise DataError("После распаковки файл слишком большой.")


def _read_xlsx(content: bytes) -> pd.DataFrame:
    _check_archive(content)
    return pd.read_excel(io.BytesIO(content), engine="openpyxl")


def _read_json(content: bytes) -> pd.DataFrame:
    data = json.loads(_decode(content))
    is_rows = isinstance(data, list) and all(isinstance(row, dict) for row in data)
    is_columns = isinstance(data, dict) and all(isinstance(v, list) for v in data.values())
    if not data or not (is_rows or is_columns):
        raise DataError("JSON должен быть списком объектов или объектом со списками значений.")
    return pd.DataFrame(data)


def _read_npz(content: bytes) -> pd.DataFrame:
    _check_archive(content)
    columns: dict[str, np.ndarray] = {}
    # Without pickle, loading the file cannot run code.
    with np.load(io.BytesIO(content), allow_pickle=False) as arrays:
        for name in arrays.files:
            array = arrays[name]
            if array.ndim == 1:
                columns[name] = array
            elif array.ndim == 2 and array.shape[1] <= MAX_COLUMNS:
                columns.update({f"{name}_{i}": array[:, i] for i in range(array.shape[1])})
            else:
                raise DataError(f"Массив «{name}» должен быть одномерным или таблицей.")
    if len({len(values) for values in columns.values()}) > 1:
        raise DataError("В массивах NPZ разное количество строк.")
    return pd.DataFrame(columns)


READERS: dict[str, Callable[[bytes], pd.DataFrame]] = {
    "csv": lambda content: _read_text_table(content, None),
    "tsv": lambda content: _read_text_table(content, "\t"),
    "xlsx": _read_xlsx,
    "json": _read_json,
    "npz": _read_npz,
}


def _clean_text(value: Any) -> str:
    # PostgreSQL stores neither NUL characters nor lone surrogates.
    return str(value).encode("utf-8", "replace").decode().replace("\x00", "").strip()


def number_to_text(value: float) -> str:
    """Name of a number used as a category: 1 and 1.0 are the same."""
    return str(int(value)) if float(value).is_integer() else str(value)


def _clean_column(column: pd.Series) -> pd.Series:
    if pd.api.types.is_complex_dtype(column):
        raise DataError(f"Столбец «{column.name}» содержит комплексные числа.")
    if pd.api.types.is_numeric_dtype(column) and not pd.api.types.is_bool_dtype(column):
        if pd.api.types.is_integer_dtype(column) and not column.hasnans:
            return column.astype("int64" if column.max() < 2**63 else "float64")
        return column.astype("float64").replace([np.inf, -np.inf], np.nan)

    values = column.astype("object")
    present = values.dropna()
    if present.map(lambda value: isinstance(value, dict | list)).any():
        raise DataError(f"Столбец «{column.name}» содержит вложенные данные.")
    text = present.map(_clean_text)
    text = text[text != ""]
    return text.reindex(values.index).astype("object").where(lambda s: s.notna(), None)


def _clean_names(names: pd.Index) -> list[str]:
    result: list[str] = []
    for position, name in enumerate(names, start=1):
        base = _clean_text(name)[:200]
        if not base or base.startswith("Unnamed: "):
            base = f"column_{position}"
        unique, suffix = base, 2
        while unique in result:
            unique, suffix = f"{base}_{suffix}", suffix + 1
        result.append(unique)
    return result


def read_table(content: bytes, file_format: str) -> pd.DataFrame:
    try:
        frame = READERS[file_format](content)
    except DataError:
        raise
    except Exception as error:
        raise DataError(f"Не удалось прочитать файл как {file_format.upper()}: {error}") from error

    if frame.shape[1] > MAX_COLUMNS:
        raise DataError(f"В файле больше {MAX_COLUMNS} столбцов.")
    if frame.size > MAX_CELLS:
        raise DataError("В таблице слишком много значений.")
    frame.columns = pd.Index(_clean_names(frame.columns))
    frame = pd.DataFrame({name: _clean_column(frame[name]) for name in frame.columns})
    frame = frame.dropna(how="all").reset_index(drop=True)
    if frame.empty:
        raise DataError("В файле нет строк с данными.")
    return frame
