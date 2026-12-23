"""Reading, profiling and preprocessing of tabular data. Knows nothing of HTTP or the database."""


class DataError(Exception):
    """The data cannot be processed. The message is shown to the user."""
