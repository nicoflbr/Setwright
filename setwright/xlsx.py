"""Reads and edits .xlsx files with the standard library only.

Edits touch nothing but the rows that changed: formatting, column widths, other sheets and unknown parts of the
file stay byte for byte. That way a plan kept in Excel can be edited in the app and in Excel alike.
"""
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from xml.sax.saxutils import escape, quoteattr, unescape

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"
_ROW = re.compile(r"<row\b([^>]*?)(?:/>|>(.*?)</row>)", re.S)
_CELL = re.compile(r"<c\b([^>]*?)(?:/>|>(.*?)</c>)", re.S)
_ATTR = re.compile(r'([\w:]+)="([^"]*)"')
_ILLEGAL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]")


class XlsxError(Exception):
    pass


def _tag(name):
    return "{%s}%s" % (MAIN, name)


def column_number(letters):
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n


def column_letters(number):
    letters = ""
    while number:
        number, rest = divmod(number - 1, 26)
        letters = chr(65 + rest) + letters
    return letters


def _cell_xml(ref, value, style):
    style = ' s="%s"' % style if style else ""
    if value is None or value == "":
        return '<c r="%s"%s/>' % (ref, style) if style else ""
    if isinstance(value, (int, float)):
        return '<c r="%s"%s><v>%s</v></c>' % (ref, style, repr(value))
    text = escape(_ILLEGAL.sub("", str(value)))
    return '<c r="%s"%s t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, style, text)


class Row:
    """A row to write: copied from an existing one (source), with some cells replaced (values: column -> value).

    Without a source the row is new and takes its cell styles from the row `like`.
    """

    def __init__(self, source=None, values=None, like=None):
        self.source, self.values, self.like = source, values or {}, like


class Workbook:
    def __init__(self, data):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                self.parts = {i.filename: z.read(i) for i in z.infolist() if not i.is_dir()}
            self._strings = self._read_strings()
            self.sheet_names()
        except (zipfile.BadZipFile, KeyError, ET.ParseError) as error:
            raise XlsxError("This is not a valid .xlsx file.") from error

    def to_bytes(self):
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            for name, data in self.parts.items():
                z.writestr(name, data)
        return out.getvalue()

    # ---------- reading ----------

    def _text(self, part):
        return self.parts[part].decode("utf-8-sig")

    def _read_strings(self):
        if "xl/sharedStrings.xml" not in self.parts:
            return []
        strings = []
        for item in ET.fromstring(self.parts["xl/sharedStrings.xml"]).findall(_tag("si")):
            texts = [t.text or "" for t in item.findall(_tag("t"))]
            for run in item.findall(_tag("r")):
                texts += [t.text or "" for t in run.findall(_tag("t"))]
            strings.append("".join(texts))
        return strings

    def _sheets(self):
        """[(name, part, hidden)] in the order of the tabs."""
        targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(self.parts["xl/_rels/workbook.xml.rels"])}
        found = []
        for sheet in ET.fromstring(self.parts["xl/workbook.xml"]).find(_tag("sheets")):
            target = targets[sheet.get("{%s}id" % REL)].lstrip("/")
            part = target if target.startswith("xl/") else "xl/" + target
            found.append((sheet.get("name"), part, sheet.get("state") in ("hidden", "veryHidden")))
        return found

    def sheet_names(self, hidden=False):
        return [name for name, _, is_hidden in self._sheets() if hidden or not is_hidden]

    def _part(self, sheet):
        for name, part, _ in self._sheets():
            if name == sheet:
                return part
        raise XlsxError("There is no sheet named %s." % sheet)

    def rows(self, sheet):
        """[(row number, {column letters: value})] of all rows with content. Numbers are floats, texts are stripped."""
        result, number = [], 0
        for row in ET.fromstring(self.parts[self._part(sheet)]).iter(_tag("row")):
            number = int(row.get("r") or number + 1)
            values, column = {}, 0
            for cell in row.findall(_tag("c")):
                letters = re.sub(r"\d", "", cell.get("r") or "") or column_letters(column + 1)
                column = column_number(letters)
                value = self._value(cell)
                if value not in (None, ""):
                    values[letters] = value
            if values:
                result.append((number, values))
        return result

    def _value(self, cell):
        kind, v = cell.get("t"), cell.find(_tag("v"))
        if kind == "inlineStr":
            return "".join(t.text or "" for t in cell.iter(_tag("t"))).strip()
        if v is None or v.text is None:
            return None
        if kind == "s":
            return self._strings[int(v.text)].strip()
        if kind in ("str", "e", "b"):
            return v.text.strip()
        try:
            return float(v.text)
        except ValueError:
            return v.text.strip()

    # ---------- editing ----------

    def write_rows(self, sheet, rows):
        """Replaces all rows of the sheet by `rows` (list of Row), numbered from 1."""
        part = self._part(sheet)
        xml = self._text(part)
        body = re.search(r"<sheetData\s*/>|<sheetData\b[^>]*>(.*?)</sheetData>", xml, re.S)
        if not body:
            raise XlsxError("The sheet %s has a layout that cannot be edited here. Please edit it in Excel." % sheet)
        old, last = {}, 0
        for attributes, content in _ROW.findall(body.group(1) or ""):
            attributes = dict(_ATTR.findall(attributes))
            last = int(attributes.get("r") or last + 1)
            old[last] = (attributes, self._split_cells(content))
        moved = {row.source: i for i, row in enumerate(rows, 1) if row.source}
        written = "".join(self._row_xml(i, row, old) for i, row in enumerate(rows, 1))
        head, tail = xml[:body.start()], xml[body.end():]
        columns = [column_number(c) for i, row in enumerate(rows, 1) for c in self._columns(row, old)] or [1]
        head = re.sub(r'<dimension ref="[^"]*"', '<dimension ref="A1:%s%d"' % (column_letters(max(columns)), max(1, len(rows))), head)
        tail = self._move_merged(tail, moved)
        tail = re.sub(r'(<hyperlink\b[^>]*?\bref=")([A-Z]+)(\d+)(")', lambda m: self._moved_ref(m, moved), tail)
        self.parts[part] = (head + "<sheetData>" + written + "</sheetData>" + tail).encode("utf-8")
        self._move_related(part, moved, last, len(rows))
        self._drop_calc_chain()

    @staticmethod
    def _split_cells(content):
        cells, column = {}, 0
        for attributes, inner in _CELL.findall(content or ""):
            attributes = dict(_ATTR.findall(attributes))
            letters = re.sub(r"\d", "", attributes.get("r", "")) or column_letters(column + 1)
            column = column_number(letters)
            cells[letters] = (attributes, inner)
        return cells

    @staticmethod
    def _columns(row, old):
        return set(row.values) | set(old.get(row.source, ({}, {}))[1])

    def _row_xml(self, number, row, old):
        attributes, cells = old.get(row.source or row.like, ({}, {}))
        fresh = row.source is None
        keep = {k: v for k, v in attributes.items() if k in ("s", "customFormat", "hidden", "outlineLevel")}
        if attributes.get("customHeight") == "1" or (not row.values and not fresh and "ht" in attributes):
            keep.update({k: attributes[k] for k in ("ht", "customHeight") if k in attributes})
        parts = []
        for letters in sorted(set(cells) | set(row.values), key=column_number):
            ref = "%s%d" % (letters, number)
            cell, inner = cells.get(letters, ({}, ""))
            if letters in row.values or fresh:
                parts.append(_cell_xml(ref, row.values.get(letters), cell.get("s")))
                continue
            if number != row.source:  # a formula would keep pointing at the old place: keep its result instead
                inner = re.sub(r"<f\b[^>]*?(?:/>|>.*?</f>)", "", inner or "", flags=re.S)
            extra = "".join(" %s=%s" % (k, quoteattr(unescape(v))) for k, v in cell.items() if k in ("s", "t"))
            parts.append('<c r="%s"%s>%s</c>' % (ref, extra, inner) if inner else '<c r="%s"%s/>' % (ref, extra))
        extra = "".join(' %s="%s"' % item for item in keep.items())
        return '<row r="%d"%s>%s</row>' % (number, extra, "".join(parts))

    @staticmethod
    def _moved_ref(match, moved):
        return "%s%s%d%s" % (match.group(1), match.group(2), moved.get(int(match.group(3)), int(match.group(3))), match.group(4))

    @staticmethod
    def _move_merged(xml, moved):
        def rebuild(block):
            refs = []
            for c1, r1, c2, r2 in re.findall(r'<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"', block.group(0)):
                top, bottom = moved.get(int(r1)), moved.get(int(r2))
                if top and bottom and bottom - top == int(r2) - int(r1):
                    refs.append('<mergeCell ref="%s%d:%s%d"/>' % (c1, top, c2, bottom))
            return '<mergeCells count="%d">%s</mergeCells>' % (len(refs), "".join(refs)) if refs else ""

        return re.sub(r"<mergeCells\b.*?</mergeCells>", rebuild, xml, flags=re.S)

    def _move_related(self, part, moved, old_last, new_last):
        """Comments and tables live in parts of their own and point at rows of the sheet."""
        folder, name = part.rsplit("/", 1)
        rels = "%s/_rels/%s.rels" % (folder, name)
        if rels not in self.parts:
            return
        for relation in ET.fromstring(self.parts[rels]):
            target = relation.get("Target") or ""
            related = "xl/" + target[3:] if target.startswith("../") else target.lstrip("/")
            if related not in self.parts:
                continue
            kind = (relation.get("Type") or "").rsplit("/", 1)[-1]
            if kind in ("comments", "threadedComment"):
                text = re.sub(r'(<(?:comment|threadedComment)\b[^>]*?\bref=")([A-Z]+)(\d+)(")',
                              lambda m: self._moved_ref(m, moved), self._text(related))
            elif kind == "table":
                text = re.sub(r'(\bref="[A-Z]+\d+:[A-Z]+)%d"' % old_last, r'\g<1>%d"' % new_last, self._text(related))
            else:
                continue
            self.parts[related] = text.encode("utf-8")

    def _drop_calc_chain(self):
        if self.parts.pop("xl/calcChain.xml", None) is None:
            return
        self._replace("[Content_Types].xml", r'<Override\b[^>]*calcChain[^>]*/>', "")
        self._replace("xl/_rels/workbook.xml.rels", r'<Relationship\b[^>]*calcChain[^>]*/>', "")

    def _replace(self, part, pattern, new, count=0):
        self.parts[part] = re.sub(pattern, lambda _: new, self._text(part), count=count, flags=re.S).encode("utf-8")

    def rename_sheet(self, old, new):
        def rename(match):
            attributes = dict(_ATTR.findall(match.group(0)))
            if unescape(attributes.get("name", ""), {"&quot;": '"', "&apos;": "'"}) != old:
                return match.group(0)
            return match.group(0).replace('name="%s"' % attributes["name"], "name=" + self._quoted(new))

        self._part(old)
        self.parts["xl/workbook.xml"] = re.sub(r"<sheet\b[^>]*>", rename, self._text("xl/workbook.xml")).encode("utf-8")

    @staticmethod
    def _quoted(text):
        return '"%s"' % escape(_ILLEGAL.sub("", text), {'"': "&quot;"})

    def copy_sheet(self, source, name, after=None):
        """Adds a sheet with the look of `source` (columns, styles, validation) and all of its rows."""
        xml = self._text(self._part(source))
        # Parts of its own (drawings, tables, comments, printer settings) belong to the original sheet.
        for element in ("tableParts", "legacyDrawing", "legacyDrawingHF", "drawing", "picture", "oleObjects", "controls",
                        "hyperlinks", "pageSetup", "extLst"):
            xml = re.sub(r"<%s\b[^>]*/>|<%s\b[^>]*[^/]>.*?</%s>" % (element, element, element), "", xml, flags=re.S)
        xml = re.sub(r' xr:uid="[^"]*"', "", xml)
        xml = re.sub(r' tabSelected="1"', "", xml)
        number = 1
        while "xl/worksheets/sheet%d.xml" % number in self.parts:
            number += 1
        part = "xl/worksheets/sheet%d.xml" % number
        self.parts[part] = xml.encode("utf-8")
        rels, book = self._text("xl/_rels/workbook.xml.rels"), self._text("xl/workbook.xml")
        rid = "rId%d" % (max([int(n) for n in re.findall(r'Id="rId(\d+)"', rels)] or [0]) + 1)
        sheet_id = max([int(n) for n in re.findall(r'sheetId="(\d+)"', book)] or [0]) + 1
        self._replace("xl/_rels/workbook.xml.rels", "</Relationships>",
                      '<Relationship Id="%s" Type="%s/worksheet" Target="worksheets/sheet%d.xml"/></Relationships>' % (rid, REL, number))
        self._replace("[Content_Types].xml", "</Types>", '<Override PartName="/%s" ContentType="%s"/></Types>' % (part, SHEET_TYPE))
        prefix = re.search(r'xmlns:(\w+)="%s"' % re.escape(REL), book)
        tag = '<sheet name=%s sheetId="%d" %s:id="%s"/>' % (self._quoted(name), sheet_id, prefix.group(1) if prefix else "r", rid)
        tags = list(re.finditer(r"<sheet\b[^>]*/>", book))
        names = [n for n, _, _ in self._sheets()]
        position = names.index(after or source)
        self._shift_local_names(position + 1, 1)
        book = self._text("xl/workbook.xml")
        tags = list(re.finditer(r"<sheet\b[^>]*/>", book))
        end = tags[position].end()
        self.parts["xl/workbook.xml"] = (book[:end] + tag + book[end:]).encode("utf-8")

    def delete_sheet(self, name):
        part, sheets = self._part(name), self._sheets()
        position = [n for n, _, _ in sheets].index(name)
        if len([1 for _, _, hidden in sheets if not hidden]) < 2:
            raise XlsxError("An Excel file needs at least one visible sheet.")
        book = self._text("xl/workbook.xml")
        tag = list(re.finditer(r"<sheet\b[^>]*/>", book))[position]
        rid = re.search(r':id="([^"]+)"', tag.group(0)).group(1)
        book = book[:tag.start()] + book[tag.end():]
        book = re.sub(r'<definedName\b[^>]*localSheetId="%d"[^>]*>.*?</definedName>' % position, "", book, flags=re.S)
        book = re.sub(r"<definedNames>\s*</definedNames>", "", book)
        book = re.sub(r' (?:activeTab|firstSheet)="\d+"', "", book)
        self.parts["xl/workbook.xml"] = book.encode("utf-8")
        self._shift_local_names(position + 1, -1)
        self._replace("xl/_rels/workbook.xml.rels", r'<Relationship\b[^>]*\bId="%s"[^>]*/>' % re.escape(rid), "")
        self._replace("[Content_Types].xml", r'<Override\b[^>]*PartName="/%s"[^>]*/>' % re.escape(part), "")
        folder, file = part.rsplit("/", 1)
        self.parts.pop(part)
        self.parts.pop("%s/_rels/%s.rels" % (folder, file), None)
        self._drop_calc_chain()

    def _shift_local_names(self, first, step):
        def shift(match):
            n = int(match.group(1))
            return 'localSheetId="%d"' % (n + step if n >= first else n)

        self.parts["xl/workbook.xml"] = re.sub(r'localSheetId="(\d+)"', shift, self._text("xl/workbook.xml")).encode("utf-8")


# ---------- a new file ----------

_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
_STYLES = _XML + (
    '<styleSheet xmlns="%s"><fonts count="3"><font><sz val="11"/><name val="Segoe UI"/></font>'
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Segoe UI"/></font>'
    '<font><b/><sz val="11"/><name val="Segoe UI"/></font></fonts>'
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    '<fill><patternFill patternType="solid"><fgColor rgb="FF111111"/></patternFill></fill>'
    '<fill><patternFill patternType="solid"><fgColor rgb="FFDCF0F8"/></patternFill></fill></fills>'
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>'
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>') % MAIN
HEADER_STYLE, BLOCK_STYLE, TEXT_STYLE = 1, 2, 3


def new_workbook(sheets):
    """Builds an .xlsx from [(name, column widths, rows, list for column A)]; rows are [(style, [values])]."""
    parts = {"[Content_Types].xml": None, "_rels/.rels": _XML + (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="%s/officeDocument" Target="xl/workbook.xml"/></Relationships>') % REL}
    tabs, relations, types = [], [], []
    for i, (name, widths, rows, choices) in enumerate(sheets, 1):
        columns = "".join('<col min="%d" max="%d" width="%s" customWidth="1"/>' % (n, n, w) for n, w in enumerate(widths, 1))
        body = "".join('<row r="%d">%s</row>' % (r, "".join(
            _cell_xml("%s%d" % (column_letters(c), r), v, style) for c, v in enumerate(values, 1)))
            for r, (style, values) in enumerate(rows, 1))
        validation = ('<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="A2:A500"><formula1>"%s"</formula1>'
                      '</dataValidation></dataValidations>' % ",".join(choices)) if choices else ""
        pane = '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' if choices else ""
        parts["xl/worksheets/sheet%d.xml" % i] = _XML + (
            '<worksheet xmlns="%s"><dimension ref="A1:%s%d"/><sheetViews><sheetView workbookViewId="0">%s</sheetView></sheetViews>'
            '<cols>%s</cols><sheetData>%s</sheetData>%s</worksheet>') % (MAIN, column_letters(len(widths)), len(rows), pane, columns, body, validation)
        tabs.append('<sheet name=%s sheetId="%d" r:id="rId%d"/>' % (Workbook._quoted(name), i, i))
        relations.append('<Relationship Id="rId%d" Type="%s/worksheet" Target="worksheets/sheet%d.xml"/>' % (i, REL, i))
        types.append('<Override PartName="/xl/worksheets/sheet%d.xml" ContentType="%s"/>' % (i, SHEET_TYPE))
    parts["xl/workbook.xml"] = _XML + '<workbook xmlns="%s" xmlns:r="%s"><bookViews><workbookView/></bookViews><sheets>%s</sheets></workbook>' % (MAIN, REL, "".join(tabs))
    parts["xl/_rels/workbook.xml.rels"] = _XML + (
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">%s'
        '<Relationship Id="rId%d" Type="%s/styles" Target="styles.xml"/></Relationships>') % ("".join(relations), len(sheets) + 1, REL)
    parts["xl/styles.xml"] = _STYLES
    parts["[Content_Types].xml"] = _XML + (
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>%s</Types>') % "".join(types)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in parts.items():
            z.writestr(name, text.encode("utf-8"))
    return out.getvalue()
