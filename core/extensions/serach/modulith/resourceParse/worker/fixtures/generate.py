# Regenerates the attachment samples for the resource parse tests:
#   uv run --with openpyxl --with xlwt --with odfpy --with pandas --with python-pptx --with python-docx --with msoffcrypto-tool generate.py
# The samples are written by third-party writers on purpose, so the tests do not check the parser against its own assumptions.
import datetime
import zipfile
from copy import deepcopy
from pathlib import Path

import openpyxl
import pandas
import xlwt
from pptx import Presentation
from pptx.util import Inches

here = Path(__file__).parent

book = openpyxl.Workbook()
debit = book.active
debit.title = "Дебетовые"
debit.append(["Карта", "Обслуживание", "Кешбэк"])
debit.append(["Классик", "0 ₽", "кешбэк 1%"])
debit.append(["Выпуск", datetime.date(2026, 1, 2)])
debit["B3"].number_format = "DD.MM.YYYY"
debit.append(["многострочная", "первая\nвторая"])
debit.append(["Время", datetime.time(9, 30), datetime.datetime(2026, 1, 2, 14, 5), datetime.time(12, 30, 45)])
debit["B5"].number_format = "HH:MM"
debit["C5"].number_format = "DD.MM.YYYY HH:MM"
debit["D5"].number_format = "HH:MM:SS"
credit = book.create_sheet("Кредитные")
credit.append(["Золотая", "99 ₽", "creditmarker"])
hidden = book.create_sheet("Служебный")
hidden.append(["hiddensheetmarker"])
hidden.sheet_state = "hidden"
book.save(here / "tarify.xlsx")

legacy = xlwt.Workbook()
legacy.add_sheet("Лист1").write(0, 0, "legacyexcelmarker")
legacy.save(str(here / "tarify.xls"))

pandas.DataFrame([["odsmarker"]]).to_excel(here / "tarify.ods", engine="odf", header=False, index=False)

deck = Presentation()
blank = deck.slide_layouts[6]
for n in range(1, 12):
    slide = deck.slides.add_slide(blank)
    slide.shapes.add_textbox(Inches(1), Inches(1), Inches(4), Inches(1)).text_frame.text = f"slidemarker{n}"
    if n == 3:
        table = slide.shapes.add_table(1, 2, Inches(1), Inches(2), Inches(4), Inches(1)).table
        table.cell(0, 0).text = "tablemarker"
        group = slide.shapes.add_group_shape()
        group.shapes.add_textbox(Inches(1), Inches(4), Inches(4), Inches(1)).text_frame.text = "groupmarker"
    if n == 5:
        slide.shapes.add_textbox(Inches(1), Inches(2), Inches(4), Inches(1)).text_frame.text = "hiddenslidemarker"
        slide._element.set("show", "0")
    if n == 7:
        slide.shapes.add_textbox(Inches(1), Inches(2), Inches(4), Inches(1)).text_frame.text = "linebreakfirst\vlinebreaksecond"
# Show the slide stored as slide11.xml first, so file order and show order differ.
ids = deck.slides._sldIdLst
last = ids[-1]
ids.remove(last)
ids.insert(0, last)
deck.save(here / "obuchenie.pptx")

# The same deck with one slide that is not valid XML.
with zipfile.ZipFile(here / "obuchenie.pptx") as source, zipfile.ZipFile(here / "broken-slide.pptx", "w", zipfile.ZIP_DEFLATED) as target:
    for item in source.infolist():
        data = source.read(item.filename)
        target.writestr(item, b"<p:sld" if item.filename == "ppt/slides/slide2.xml" else data)

# The same deck with its hidden slide marked show="false", the other spelling of an xsd:boolean.
with zipfile.ZipFile(here / "obuchenie.pptx") as source, zipfile.ZipFile(here / "hidden-false.pptx", "w", zipfile.ZIP_DEFLATED) as target:
    for item in source.infolist():
        data = source.read(item.filename)
        target.writestr(item, data.replace(b'show="0"', b'show="false"') if item.filename == "ppt/slides/slide5.xml" else data)

# The same deck with a slide that unpacks to 30 MB but packs to a few kilobytes.
with zipfile.ZipFile(here / "obuchenie.pptx") as source, zipfile.ZipFile(here / "huge-slide.pptx", "w", zipfile.ZIP_DEFLATED) as target:
    for item in source.infolist():
        data = source.read(item.filename)
        target.writestr(item, data + b" " * (30 * 1024 * 1024) if item.filename == "ppt/slides/slide1.xml" else data)

# A workbook whose XML unpacks to 30 MB but packs to a few kilobytes, the way repetitive data packs.
with zipfile.ZipFile(here / "tarify.xlsx") as source, zipfile.ZipFile(here / "huge.xlsx", "w", zipfile.ZIP_DEFLATED) as target:
    for item in source.infolist():
        target.writestr(item, source.read(item.filename))
    target.writestr("xl/worksheets/padding.xml", b" " * (30 * 1024 * 1024))

# A small sheet with a 40 MB picture: pictures do not count towards the memory estimate.
with zipfile.ZipFile(here / "tarify.xlsx") as source, zipfile.ZipFile(here / "with-picture.xlsx", "w", zipfile.ZIP_DEFLATED) as target:
    for item in source.infolist():
        target.writestr(item, source.read(item.filename))
    target.writestr("xl/media/image1.png", b"\0" * (40 * 1024 * 1024))

# A document with headings, a table, a tab and a line break.
import docx
from docx.enum.text import WD_BREAK

document = docx.Document()
document.add_heading("Раздел", level=1)
document.add_paragraph("Текст абзаца")
document.add_heading("Подраздел", level=2)
table = document.add_table(rows=1, cols=2)
table.cell(0, 0).text = "ячейка1"
table.cell(0, 1).text = "ячейка2"
mixed = document.add_paragraph("до")
mixed.add_run().add_tab()
mixed.add_run("после")
mixed.add_run().add_break(WD_BREAK.LINE)
mixed.add_run("строка")
document.save(here / "otchet.docx")

# A workbook protected with a password: the parser cannot read it, search still finds it by name.
import msoffcrypto.format.ooxml

with open(here / "tarify.xlsx", "rb") as plain, open(here / "secret.xlsx", "wb") as encrypted:
    msoffcrypto.format.ooxml.OOXMLFile(plain).encrypt("password", encrypted)
