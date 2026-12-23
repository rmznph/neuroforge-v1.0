import io
import json

import numpy as np
import pandas as pd
import pytest

from app.services.data import DataError, reading
from app.services.data.reading import check_signature, read_table


def npz(**arrays):
    buffer = io.BytesIO()
    np.savez(buffer, **arrays)
    return buffer.getvalue()


def xlsx(frame):
    buffer = io.BytesIO()
    frame.to_excel(buffer, index=False)
    return buffer.getvalue()


FRAME = pd.DataFrame({"size": [1.5, 2.0], "color": ["red", "blue"]})


@pytest.mark.parametrize(
    ("file_format", "content"),
    [
        ("csv", b"size,color\n1.5,red\n2,blue\n"),
        ("csv", b"size;color\n1,5;red\n2,0;blue\n"),
        ("tsv", b"size\tcolor\n1.5\tred\n2\tblue\n"),
        ("json", b'[{"size": 1.5, "color": "red"}, {"size": 2, "color": "blue"}]'),
        ("json", b'{"size": [1.5, 2], "color": ["red", "blue"]}'),
        ("xlsx", xlsx(FRAME)),
        ("npz", npz(size=np.array([1.5, 2.0]), color=np.array(["red", "blue"]))),
    ],
)
def test_every_format_gives_the_same_table(file_format, content):
    check_signature(file_format, content)
    frame = read_table(content, file_format)
    assert frame["size"].tolist() == [1.5, 2.0]
    assert frame["color"].tolist() == ["red", "blue"]


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "cp1251"])
def test_russian_text(encoding):
    frame = read_table("город,класс\nКазань,да\n".encode(encoding), "csv")
    assert frame.to_dict("records") == [{"город": "Казань", "класс": "да"}]


def test_delimiter_inside_quotes_is_ignored():
    frame = read_table(b'"a, b, c";d\n1;2\n', "csv")
    assert list(frame.columns) == ["a, b, c", "d"]


def test_npz_matrix_becomes_columns():
    frame = read_table(npz(X=np.ones((3, 2)), y=np.arange(3)), "npz")
    assert list(frame.columns) == ["X_0", "X_1", "y"]


def test_values_are_normalised():
    frame = read_table(b"a,b,c\ninf,True,x\n1, ,\n,,\n2,False,NA\n", "csv")
    assert len(frame) == 3  # The empty row is gone.
    assert frame["a"].isna().tolist() == [True, False, False]
    assert frame["b"].where(frame["b"].notna(), None).tolist() == ["True", None, "False"]
    assert frame["c"].notna().tolist() == [True, False, False]


def test_column_names_are_unique_and_not_empty():
    frame = read_table(b"a,,a,a.1\n1,2,3,4\n", "csv")
    assert len(set(frame.columns)) == 4
    assert "column_2" in frame.columns


def test_text_can_be_stored_in_postgresql():
    frame = read_table(json.dumps([{"a": "x\x00y"}, {"a": "\ud800"}]).encode(), "json")
    assert frame["a"].tolist() == ["xy", "?"]


@pytest.mark.parametrize(
    ("file_format", "content"),
    [
        ("csv", b""),
        ("csv", b"a,b\n"),
        ("json", b"{broken"),
        ("json", b"[1, 2]"),
        ("json", b'[{"a": {"b": 1}}]'),
        ("json", b"[" * 100_000),
        ("xlsx", b"PK\x03\x04 not an archive"),
        ("npz", npz(a=np.zeros((2, 2, 2)))),
        ("npz", npz(a=np.zeros(2), b=np.zeros(3))),
        ("npz", npz(a=np.array([1j, 2]))),
    ],
)
def test_bad_content_is_a_data_error(file_format, content):
    with pytest.raises(DataError):
        read_table(content, file_format)


def test_pickled_arrays_are_refused():
    buffer = io.BytesIO()
    np.savez(buffer, a=np.array([{"code": 1}], dtype=object), allow_pickle=True)
    with pytest.raises(DataError):
        read_table(buffer.getvalue(), "npz")


def test_archive_bomb_is_refused(monkeypatch):
    monkeypatch.setattr(reading, "MAX_UNPACKED_BYTES", 1000)
    with pytest.raises(DataError, match="распаковки"):
        read_table(npz(a=np.zeros(10_000)), "npz")


@pytest.mark.parametrize(
    ("file_format", "head"),
    [("csv", b"PK\x03\x04"), ("csv", b"MZ\x00\x01"), ("xlsx", b"a,b\n"), ("csv", b"")],
)
def test_signature_must_match_extension(file_format, head):
    with pytest.raises(DataError):
        check_signature(file_format, head)
