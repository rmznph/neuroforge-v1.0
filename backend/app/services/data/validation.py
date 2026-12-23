"""Check a preprocessing configuration against the dataset profile."""

from typing import Any

from app.schemas.preparation import Issue, PreparationConfig

MAX_ONE_HOT = 100
MAX_CLASSES = 1000
MANY_CLASSES = 20
IMBALANCE_RATIO = 10


def check_config(config: PreparationConfig, profile: dict[str, Any]) -> list[Issue]:
    issues: list[Issue] = []
    columns = {column["name"]: column for column in profile["columns"]}

    def error(message: str, column: str | None = None) -> None:
        issues.append(Issue(severity="error", message=message, column=column))

    def warn(message: str, column: str | None = None) -> None:
        issues.append(Issue(severity="warning", message=message, column=column))

    target = columns.get(config.target)
    if target is None:
        error("Выберите целевой столбец.")
    elif config.task == "regression":
        if target["kind"] != "numeric":
            error("Для регрессии целевой столбец должен быть числовым.", config.target)
        elif target["unique"] < 2:
            error("В целевом столбце только одно значение, предсказывать нечего.", config.target)
    elif target["unique"] < 2:
        error("Для классификации нужны хотя бы два класса.", config.target)
    elif target["unique"] > MAX_CLASSES:
        error(
            f"В целевом столбце {target['unique']} разных значений. Это похоже на регрессию.",
            config.target,
        )
    else:
        if target["unique"] > MANY_CLASSES:
            warn(f"Классов много: {target['unique']}. Проверьте тип задачи.", config.target)
        else:
            counts = [item["count"] for item in target["top_values"]]
            if max(counts) > IMBALANCE_RATIO * min(counts):
                warn("Классы сильно различаются по размеру.", config.target)
    if target and target["missing"]:
        warn(f"Строк без целевого значения: {target['missing']}. Они удалятся.", config.target)

    if not config.features:
        error("Выберите хотя бы один признак.")
    names = [feature.name for feature in config.features]
    for name in {name for name in names if names.count(name) > 1}:
        error("Признак указан дважды.", name)

    for feature in config.features:
        column = columns.get(feature.name)
        if column is None:
            error("Такого столбца нет в датасете.", feature.name)
            continue
        if feature.name == config.target:
            error("Целевой столбец не может быть признаком.", feature.name)
        if column["unique"] == 0:
            error("Столбец пустой, исключите его.", feature.name)
        elif column["unique"] == 1:
            warn("Во всех заполненных строках одно значение.", feature.name)
        if feature.missing == "constant" and feature.fill_value is None:
            error("Укажите значение для заполнения пропусков.", feature.name)
        if feature.missing == "drop_rows" and column["missing"] > profile["rows"] / 2:
            warn("Удалится больше половины строк.", feature.name)
        if feature.kind == "numeric":
            if column["kind"] != "numeric":
                error("В столбце есть нечисловые значения.", feature.name)
        elif feature.encoding == "one_hot" and column["unique"] > MAX_ONE_HOT:
            error(
                f"Для One-Hot слишком много значений: {column['unique']}. "
                "Выберите Label Encoding или исключите столбец.",
                feature.name,
            )
        elif feature.encoding == "label" and column["unique"] > 2:
            warn("Label Encoding задаёт порядок, которого в данных может не быть.", feature.name)

    if config.split.validation == 0:
        warn("Без валидационной выборки не получится заметить переобучение.")
    return issues
