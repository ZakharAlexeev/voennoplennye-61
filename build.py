"""
Сборка данных сайта из Excel-таблицы.

Запуск:  python build.py

Что делает:
  1. Читает листы «Карточки» (сведения о людях по единому образцу),
     «Лагеря» и «Перемещения». Лист «Сравнение» — рабочий, на сайт не идёт.
  2. Вырезает скрытые фрагменты {{ … }} и печатает их список.
  3. Проверяет данные (ТЗ, раздел 3.4) и печатает ошибки и предупреждения.
  4. Если ошибок нет — записывает data/people.json и data/camps.json.

Путь к таблице берётся из build_config.json (этот файл не публикуется).

Необязательные параметры:
  python build.py --check                — только проверить, ничего не записывать
  python build.py --xlsx ДРУГАЯ.xlsx     — взять другую таблицу
  python build.py --out data-test        — записать в другую папку (пробная сборка)
"""

import json
import re
import sys
from pathlib import Path

try:
    import openpyxl
except ImportError:
    print("Не установлена библиотека openpyxl. Выполните:  pip install openpyxl")
    sys.exit(1)

# Чтобы русские буквы не ломали вывод в консоли Windows
try:
    sys.stdout.reconfigure(errors="replace")
except AttributeError:
    pass

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
CONFIG_FILE = ROOT / "build_config.json"
DEFAULT_XLSX = "D:/NPK/Военнопленные/Документы/Работа/Данные_сайта.xlsx"

# Область карты для проверки координат (ТЗ 3.4)
LAT_RANGE = (44, 57)
LON_RANGE = (5, 40)

CAMP_TYPES = [
    "место пленения", "пересыльный лагерь", "шталаг", "офлаг", "лагерь",
    "рабочая команда", "госпиталь / лазарет", "тюрьма", "место работ",
    "место освобождения", "выход к своим",
]
ROLES = ["пленение", "лагерь", "освобождение", "выход к своим"]

# ---------------------------------------------------------------------------
# Образец карточки человека.
# Каждая графа: (поле в JSON, заголовок столбца в листе «Карточки», подпись на сайте).
# Порядок разделов и граф здесь = порядок на сайте (закладки листа).
# ---------------------------------------------------------------------------
SECTIONS = [
    ("origin", "Исходные данные", [
        ("birthYear", "Год рождения", "Год рождения"),
        ("birthPlace", "Место рождения", "Место рождения"),
        ("rank", "Звание", "Звание"),
        ("position", "Должность", "Должность"),
        ("unit", "Часть", "Часть"),
        ("party", "Партийность", "Партийность"),
        ("prewar", "Служба до войны", "Служба до войны"),
    ]),
    ("capture", "Пленение", [
        ("captureDate", "Дата пленения", "Дата"),
        ("capturePlace", "Место пленения", "Место"),
        ("captureCircumstances", "Обстоятельства пленения", "Обстоятельства"),
    ]),
    # В этот раздел сайт добавляет путь из листа «Перемещения»
    ("camps", "Лагеря и работа", [
        ("labor", "Работа в плену", "Работа в плену"),
        ("escapes", "Побеги и наказания", "Побеги и наказания"),
    ]),
    ("liberation", "Освобождение", [
        ("liberationDate", "Дата освобождения", "Дата"),
        ("liberatedBy", "Кем освобождён", "Кем освобождён"),
        ("liberationPlace", "Место освобождения", "Место"),
        ("liberationCircumstances", "Обстоятельства освобождения", "Обстоятельства"),
        ("handedOver", "Передан советской стороне", "Передан советской стороне"),
    ]),
    ("filtration", "Фильтрация", [
        ("filtrationWhere", "Фильтрация: где и когда", "Где и когда"),
        ("filtrationResult", "Фильтрация: итог", "Итог"),
    ]),
    ("army", "Служба в КА", [
        ("armyService", "Служба в КА: части и сроки", "Части и сроки"),
        ("demobilization", "Демобилизация", "Демобилизация"),
    ]),
    ("postwar", "После войны", [
        ("postwarHome", "Место жительства после войны", "Место жительства"),
        ("postwarJob", "Работа после войны", "Работа"),
    ]),
    ("awards", "Признание", [
        ("awards", "Награды", "Награды"),
    ]),
    ("discrepancies", "Разночтения", [
        ("discrepancies", "Разночтения в документах", "Разночтения в документах"),
    ]),
    # Источники — списки, каждая строка ячейки отдельно
    ("sources", "Источники", [
        ("sources", "Архивные шифры", "Архивные шифры"),
        ("pamyatNaroda", "Память народа", "«Память народа»"),
    ]),
]
LIST_FIELDS = {"sources", "pamyatNaroda"}
# Что читается и проверяется, но на сайт не идёт (решение автора, 06.12.2026):
# источники у людей и мест и подписи к фото мест; с 07.12.2026 — и «Разночтения».
HIDDEN_SECTIONS = {"sources", "discrepancies"}
HIDDEN_PERSON_FIELDS = {"sources", "pamyatNaroda", "discrepancies"}
HIDDEN_CAMP_FIELDS = {"sources", "photoCredit"}

# Общая начальная точка пути у всех (решение автора 08.12.2026): нить начинается
# в Пензе. Без номера, в графу 5 не входит, в таблице её нет — задаётся только здесь.
START = {"name": "Пенза", "lat": 53.2007, "lon": 45.0046}


def cc_credit(camp):
    """Подпись под фото — только для снимков под лицензией CC (её требует лицензия;
    решение автора 08.12.2026). Из столбца K берётся «Фото: автор, CC …» и ссылка
    на Викисклад; у снимков в общественном достоянии подписи нет."""
    text = camp.get("photoCredit") or ""
    m = re.search(r"Фото:\s*(.+?,\s*CC [A-Z-]+ \d\.\d)", text)
    if not (camp.get("photo") and m):
        return {}
    url = re.search(r"https?://\S+", text)
    return {"photoCredit": f"Фото: {m.group(1)}", "photoUrl": url.group(0) if url else None}
# Служебные столбцы листа «Карточки»
SERVICE_COLUMNS = {"n": "№", "name": "ФИО", "photo": "Фото"}

# Столбцы листа «Лагеря» (ТЗ 3.2)
CAMP_COLUMNS = {
    "A": "id", "B": "name", "C": "altNames", "D": "type", "E": "location",
    "F": "lat", "G": "lon", "H": "description", "I": "photo", "J": "sources",
    "K": "photoCredit",   # подпись к фото: что на снимке, автор, лицензия, ссылка
}
# Столбцы листа «Перемещения» (ТЗ 3.3)
MOVE_COLUMNS = {"A": "person", "B": "order", "C": "camp", "D": "period",
                "E": "role", "F": "note"}

# ---------------------------------------------------------------------------
# Журнал сообщений
# ---------------------------------------------------------------------------
errors = []     # из-за них JSON не записывается
warnings = []   # не мешают сборке
hidden = []     # вырезанные фрагменты {{ … }}


def error(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


# ---------------------------------------------------------------------------
# Обработка текста
# ---------------------------------------------------------------------------
EMPTY_VALUES = {"", "-", "—", "–"}
HIDDEN_RE = re.compile(r"\{\{.*?\}\}", re.S)


def clean_text(value, where):
    """Приводит ячейку к строке: вырезает {{ … }}, чистит пробелы.
    Возвращает None, если сведений нет («-», «—», пусто)."""
    if value is None:
        return None
    text = value if isinstance(value, str) else str(value)

    # Скрытые фрагменты: запоминаем и вырезаем
    for m in HIDDEN_RE.finditer(text):
        hidden.append((where, m.group(0)))
    text = HIDDEN_RE.sub(" ", text)
    # Незакрытые скобки — почти наверняка опечатка; публиковать опасно
    if "{{" in text or "}}" in text:
        error(f"{where}: непарные скобки {{{{ }}}} — проверьте, где начинается и заканчивается скрытый фрагмент.")
        text = text.replace("{{", "").replace("}}", "")

    # Переносы строк сохраняем как абзацы, лишние пробелы убираем
    lines = [re.sub(r"[ \t\u00a0]+", " ", ln).strip() for ln in text.replace("\r", "").split("\n")]
    # Пробел перед знаком препинания мог остаться после вырезания
    lines = [re.sub(r" +([.,;:)])", r"\1", ln) for ln in lines if ln.strip()]
    text = "\n".join(lines).strip()
    return None if text in EMPTY_VALUES else text


def split_lines(text):
    """Ячейка «каждое с новой строки» → список."""
    return [ln.strip() for ln in text.split("\n") if ln.strip()] if text else []


def join(*parts, sep=", "):
    """Склеивает непустые части; None, если всё пусто."""
    parts = [p for p in parts if p]
    if not parts:
        return None
    if sep != ". ":
        return sep.join(parts)
    # Склейка предложений: не ставим вторую точку после «г.», «обл.» и т. п.
    out = parts[0]
    for p in parts[1:]:
        out += (" " if out.endswith(".") else ". ") + p
    return out


# Транслитерация для id (ТЗ 3.1: zabrodin, kiryanov)
TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "shch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


def translit(word):
    return "".join(TRANSLIT.get(ch, ch) for ch in word.lower() if ch.isalnum() or ch == "-")


def split_name(full):
    """«Забродин Александр Николаевич» → фамилия, имя-отчество, «Забродин А. Н.»."""
    parts = full.split(None, 1)
    surname, given = parts[0], (parts[1] if len(parts) > 1 else "")
    initials = " ".join(p[0] + "." for p in given.split() if p)
    return {"surname": surname, "given": given,
            "short": f"{surname} {initials}".strip()}


def to_number(value):
    """Число из ячейки; допускает запятую как десятичный разделитель."""
    if value is None or (isinstance(value, str) and value.strip() in EMPTY_VALUES):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).strip().replace(",", "."))
    except ValueError:
        return "bad"


# ---------------------------------------------------------------------------
# Чтение листов
# ---------------------------------------------------------------------------
def read_rows(ws, columns, first_row, stop_column):
    """Читает строки листа начиная с first_row до первой пустой ячейки
    в столбце stop_column. Возвращает список (номер строки, {буква: значение})."""
    rows = []
    r = first_row
    while ws[f"{stop_column}{r}"].value not in (None, ""):
        rows.append((r, {c: ws[f"{c}{r}"].value for c in columns}))
        r += 1
    return rows


def read_people(ws):
    """Лист «Карточки»: строка 1 — заголовки граф, далее по человеку в строке.
    Столбцы ищутся по заголовку, поэтому их порядок в таблице не важен."""
    headers = {}
    for cell in ws[1]:
        if cell.value:
            headers[re.sub(r"\s+", " ", str(cell.value)).strip()] = cell.column

    fields = dict(SERVICE_COLUMNS)
    for _key, _title, graphs in SECTIONS:
        for field, header, _label in graphs:
            fields[field] = header
    for field, header in fields.items():
        if header not in headers:
            (error if field in ("n", "name") else warn)(
                f"«Карточки»: нет столбца «{header}» — графа будет пустой у всех.")

    people = []
    r = 2
    while headers.get("ФИО") and ws.cell(r, headers["ФИО"]).value not in (None, ""):
        where = f"«Карточки», строка {r}"
        p = {}
        for field, header in fields.items():
            col = headers.get(header)
            p[field] = clean_text(ws.cell(r, col).value, f"{where}, «{header}»") if col else None
        for field in LIST_FIELDS:
            p[field] = split_lines(p[field])
        try:
            p["n"] = int(float(p["n"]))
        except (TypeError, ValueError):
            error(f"{where}: номер (столбец «№») должен быть числом, сейчас {p['n']!r}.")
        p.update(split_name(p["name"]))
        p["id"] = translit(p["surname"])

        # Строки листа «Сведения» и описи собираются из граф образца
        p["summary"] = {
            "birth": join(p["birthYear"], p["birthPlace"]),
            "rank": join(p["rank"], p["position"], p["unit"]),
            "capture": join(join(p["captureDate"], p["capturePlace"]),
                            p["captureCircumstances"], sep=". "),
            "liberation": join(p["liberationDate"], p["liberatedBy"], p["liberationPlace"]),
        }

        for url in p["pamyatNaroda"]:
            if not re.match(r"^https?://", url):
                error(f"{where}, «Память народа»: «{url}» — не похоже на ссылку (должна начинаться с http).")
        if p["photo"] and not (ROOT / "img" / "people" / p["photo"]).exists():
            warn(f"{where}: фото «{p['photo']}» не найдено в img/people/ — будет показано место для фотокарточки.")
        p["route"] = []
        people.append(p)
        r += 1

    # id должны быть уникальными
    seen = {}
    for p in people:
        if p["id"] in seen:
            new_id = f"{p['id']}-{p['n']}"
            warn(f"Одинаковая фамилия в латинице «{p['id']}» у {seen[p['id']]} и {p['name']}: второму дан id «{new_id}».")
            p["id"] = new_id
        seen[p["id"]] = p["name"]
    return people


def read_camps(ws):
    camps = []
    for r, row in read_rows(ws, CAMP_COLUMNS, 2, "A"):
        where = f"«Лагеря», строка {r}"
        c = {f: clean_text(row[col], f"{where}, столбец {col}") for col, f in CAMP_COLUMNS.items()}
        c["id"] = str(row["A"]).strip()
        if not re.fullmatch(r"[a-z0-9_-]+", c["id"]):
            error(f"{where}: id «{c['id']}» — только строчные латинские буквы, цифры, «_» и «-».")
        if not c["name"]:
            error(f"{where}: не заполнено название (столбец B).")
        if c["type"] not in CAMP_TYPES:
            error(f"{where}: тип «{c['type']}» не из списка. Допустимо: {', '.join(CAMP_TYPES)}.")
        c["altNames"] = [s.strip() for s in (c["altNames"] or "").split(";") if s.strip()]
        c["sources"] = split_lines(c["sources"])

        lat, lon = to_number(row["F"]), to_number(row["G"])
        if lat == "bad" or lon == "bad":
            error(f"{where}: координаты не число (F={row['F']!r}, G={row['G']!r}).")
            lat = lon = None
        elif (lat is None) != (lon is None):
            error(f"{where}: заполнена только одна координата из двух.")
            lat = lon = None
        elif lat is not None:
            if not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1]):
                hint = " Похоже, широта и долгота перепутаны местами." if (
                    LAT_RANGE[0] <= lon <= LAT_RANGE[1] and LON_RANGE[0] <= lat <= LON_RANGE[1]) else ""
                error(f"{where}: координаты {lat}, {lon} вне области карты "
                      f"(широта {LAT_RANGE[0]}–{LAT_RANGE[1]}, долгота {LON_RANGE[0]}–{LON_RANGE[1]}).{hint}")
        c["lat"], c["lon"] = lat, lon
        if c["photo"] and not (ROOT / "img" / "camps" / c["photo"]).exists():
            warn(f"{where}: фото «{c['photo']}» не найдено в img/camps/.")
        if c["photo"] and not c["photoCredit"]:
            warn(f"{where}: у фото «{c['photo']}» нет подписи (столбец K) — для снимков под лицензией CC автор и лицензия обязательны.")
        c["people"] = []
        camps.append(c)

    ids = [c["id"] for c in camps]
    for dup in sorted({i for i in ids if ids.count(i) > 1}):
        error(f"«Лагеря»: id «{dup}» встречается несколько раз.")
    return camps


def read_moves(ws, people, camps):
    by_name = {p["name"]: p for p in people}
    camp_ids = {c["id"] for c in camps}

    for r, row in read_rows(ws, MOVE_COLUMNS, 2, "A"):
        where = f"«Перемещения», строка {r}"
        person_name = re.sub(r"\s+", " ", str(row["A"])).strip()
        person = by_name.get(person_name)
        if not person:
            error(f"{where}: человека «{person_name}» нет в листе «Карточки» (ФИО должно совпадать буква в букву).")
            continue
        order = to_number(row["B"])
        if order in (None, "bad") or order != int(order):
            error(f"{where}: номер точки (столбец B) должен быть целым числом, сейчас {row['B']!r}.")
            continue
        camp = str(row["C"] or "").strip()
        if camp not in camp_ids:
            error(f"{where}: лагеря с id «{camp}» нет в листе «Лагеря».")
            continue
        role = clean_text(row["E"], f"{where}, столбец E")
        if role not in ROLES:
            error(f"{where}: роль «{role}» не из списка. Допустимо: {', '.join(ROLES)}.")
            continue
        person["route"].append({
            "order": int(order),
            "camp": camp,
            "period": clean_text(row["D"], f"{where}, столбец D"),
            "role": role,
            "note": clean_text(row["F"], f"{where}, столбец F"),
        })


# ---------------------------------------------------------------------------
# Проверки после чтения
# ---------------------------------------------------------------------------
def check_and_link(people, camps):
    camp_by_id = {c["id"]: c for c in camps}
    for p in people:
        p["route"].sort(key=lambda x: x["order"])
        orders = [x["order"] for x in p["route"]]
        if not orders:
            warn(f"{p['name']}: нет ни одной точки пути (на сайте: «Сведения о лагерях не сохранились»).")
            continue
        dups = sorted({o for o in orders if orders.count(o) > 1})
        if dups:
            error(f"{p['name']}: повторяются номера точек пути: {', '.join(map(str, dups))}.")
        missing = sorted(set(range(1, max(orders) + 1)) - set(orders))
        if missing:
            error(f"{p['name']}: пропущены номера точек пути: {', '.join(map(str, missing))}.")
        for x in p["route"]:
            camp_by_id[x["camp"]]["people"].append(
                {"id": p["id"], "name": p["name"], "period": x["period"], "order": x["order"]})

    for c in camps:
        if not c["people"]:
            warn(f"Лагерь «{c['name']}» ({c['id']}) не встречается ни у одного человека.")
        c["people"].sort(key=lambda x: (x["name"], x["order"]))


def assert_no_hidden(obj, path):
    """Последняя страховка: в JSON не должно остаться фигурных скобок {{ }}."""
    # проверяем сами строки, а не текст JSON: в нём «}}» бывает просто концом
    # вложенного объекта
    def strings(x):
        if isinstance(x, str):
            yield x
        elif isinstance(x, dict):
            for k, v in x.items():
                yield k
                yield from strings(v)
        elif isinstance(x, list):
            for v in x:
                yield from strings(v)
    if any("{{" in s or "}}" in s for s in strings(obj)):
        error(f"{path}: в готовых данных остались скобки {{{{ }}}} — JSON не записан.")


# ---------------------------------------------------------------------------
def main():
    args = sys.argv[1:]
    check_only = "--check" in args
    xlsx = DEFAULT_XLSX
    if CONFIG_FILE.exists():
        xlsx = json.loads(CONFIG_FILE.read_text(encoding="utf-8")).get("xlsx", DEFAULT_XLSX)
    if "--xlsx" in args and args.index("--xlsx") + 1 < len(args):
        xlsx = args[args.index("--xlsx") + 1]
    xlsx = Path(xlsx)
    # --out ПАПКА — записать JSON не в data/, а в другую папку (например, data-test/
    # для пробной сборки; сайт откроет её по адресу index.html?data=data-test)
    out_dir = DATA_DIR
    if "--out" in args and args.index("--out") + 1 < len(args):
        out_dir = ROOT / args[args.index("--out") + 1]
    print(f"Таблица: {xlsx}")
    if not xlsx.exists():
        print("ОШИБКА: таблица не найдена. Проверьте путь в build_config.json.")
        sys.exit(1)

    wb = openpyxl.load_workbook(xlsx, data_only=True)
    if "Карточки" not in wb.sheetnames:
        print("ОШИБКА: в таблице нет листа «Карточки» (сведения о людях по образцу).")
        sys.exit(1)

    people = read_people(wb["Карточки"])

    camps = []
    if "Лагеря" in wb.sheetnames:
        camps = read_camps(wb["Лагеря"])
    else:
        warn("Листа «Лагеря» нет — на карте не будет меток.")
    if "Перемещения" in wb.sheetnames:
        read_moves(wb["Перемещения"], people, camps)
    else:
        warn("Листа «Перемещения» нет — у людей не будет путей.")

    check_and_link(people, camps)

    # Образец карточки идёт в JSON вместе с людьми: подписи граф задаются только здесь
    schema = [{"key": key, "title": title,
               "fields": [{"key": f, "label": label} for f, _h, label in graphs]}
              for key, title, graphs in SECTIONS if key not in HIDDEN_SECTIONS]
    people = [{k: v for k, v in p.items() if k not in HIDDEN_PERSON_FIELDS} for p in people]
    camps = [{**{k: v for k, v in c.items() if k not in HIDDEN_CAMP_FIELDS}, **cc_credit(c)} for c in camps]
    people_out = {"sections": schema, "people": people, "start": START}

    assert_no_hidden(people_out, "people.json")
    assert_no_hidden(camps, "camps.json")

    # --- Отчёт ---
    print()
    print(f"Скрытые фрагменты {{{{ }}}} (на сайт не попадут): {len(hidden)}")
    for where, frag in hidden:
        print(f"  • {where}: {frag}")

    if warnings:
        print()
        print(f"Предупреждения: {len(warnings)}")
        for w in warnings:
            print(f"  ! {w}")
    if errors:
        print()
        print(f"ОШИБКИ: {len(errors)}")
        for e in errors:
            print(f"  ✗ {e}")
        print()
        print("Данные НЕ записаны. Исправьте таблицу и запустите python build.py ещё раз.")
        sys.exit(1)

    on_map = sum(1 for c in camps if c["lat"] is not None)
    print()
    print("Итог:")
    print(f"  людей: {len(people)}")
    print(f"  лагерей и мест в справочнике: {len(camps)}")
    print(f"  точек на карте: {on_map}, без координат: {len(camps) - on_map}")
    print(f"  точек пути у людей: {sum(len(p['route']) for p in people)}")

    if check_only:
        print()
        print("Проверка пройдена (режим --check, файлы не записаны).")
        return

    out_dir.mkdir(exist_ok=True)
    for name, obj in (("people", people_out), ("camps", camps)):
        text = json.dumps(obj, ensure_ascii=False, indent=1)
        (out_dir / f"{name}.json").write_text(text, encoding="utf-8")
        # то же самое скриптом: сайт, открытый двойным щелчком по index.html (file://),
        # JSON прочитать не может, а файл .js подключает (js/data.js)
        (out_dir / f"{name}.js").write_text(
            "/* Собрано build.py из таблицы. Руками не править. */\n"
            f"(window.SITE_DATA = window.SITE_DATA || {{}})[{json.dumps(name)}] =\n{text};\n",
            encoding="utf-8")
    print(f"Записано: {out_dir.relative_to(ROOT).as_posix()}/people.json, camps.json (+ .js)")


if __name__ == "__main__":
    main()
