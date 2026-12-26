from datetime import date
from pathlib import Path

import segno
from fpdf import FPDF
from fpdf.enums import TableBordersLayout, TableCellFillMode
from fpdf.fonts import FontFace
from fpdf.pattern import LinearGradient

from . import clinic, signing
from .models import Medication, Prescription

HERE = Path(__file__).parent
LOGO = HERE / "images" / "logo.png"

# Same palette as styles/globals.css
TEAL = (10, 110, 136)
CYAN = (34, 184, 212)
GREEN = (15, 164, 106)
INK = (11, 58, 76)
SOFT = (84, 113, 124)
LINE = (196, 219, 228)
TINT = (231, 243, 247)
RED = (150, 32, 42)
RED_TINT = (253, 243, 243)

MARGIN = 18
QR_SIZE = 32


class UnsupportedText(ValueError):
    pass


def format_date(d: date) -> str:
    return f"{d:%B} {d.day}, {d.year}"


class Sheet(FPDF):
    def __init__(self, rx: Prescription):
        super().__init__(format="Letter")
        self.rx = rx
        self.seal = signing.seal(rx)
        self.add_font("Jakarta", "", HERE / "fonts" / "PlusJakartaSans-Regular.ttf")
        self.add_font("Jakarta", "B", HERE / "fonts" / "PlusJakartaSans-Bold.ttf")
        self.glyphs = set(self.fonts["jakarta"].cmap)
        self.set_margins(MARGIN, 14)
        self.c_margin = 0
        self.set_auto_page_break(True, 23)
        self.set_title("Medical prescription")
        self.set_author(self.clean(rx.prescriber.name))
        self.set_lang("en-US")

    def clean(self, text: str) -> str:
        for symbol, plain in (("≤", "<= "), ("≥", ">= "), ("→", "->"), ("\t", " ")):
            text = text.replace(symbol, plain)
        missing = {c for c in text if ord(c) not in self.glyphs and c != "\n"}
        letters = "".join(sorted(c for c in missing if c.isalpha()))
        if letters:
            raise UnsupportedText(f"The PDF font can't print these characters: {letters}")
        return "".join(c for c in text if c not in missing)

    def style(self, size: float, bold=False, color=INK):
        self.set_font("Jakarta", "B" if bold else "", size)
        self.set_text_color(*color)

    def write_text(self, text: str, size=10, bold=False, color=INK, line=5.2, width=0, align="L"):
        self.style(size, bold, color)
        self.multi_cell(width, line, self.clean(text), align=align, new_x="LEFT", new_y="NEXT")

    def rule(self, color=LINE, width=0.2):
        self.set_draw_color(*color)
        self.set_line_width(width)
        self.line(MARGIN, self.get_y(), self.w - MARGIN, self.get_y())

    def header(self):
        first = self.page_no() == 1
        height = 17 if first else 9
        with self.use_pattern(LinearGradient(0, 0, self.w, 0, colors=[TEAL, CYAN, GREEN])):
            self.rect(0, 0, self.w, 3.5, style="F")
        self.image(LOGO, x=MARGIN, y=10, h=height, alt_text=clinic.NAME)
        if first:
            self.set_y(11)
            for text, bold in ((clinic.NAME, True), (clinic.ADDRESS, False), (clinic.CITY, False), (clinic.PHONE, False)):
                self.style(8.5, bold, TEAL if bold else SOFT)
                self.cell(0, 4.2, text, align="R", new_x="LMARGIN", new_y="NEXT")
        else:
            self.set_y(12)
            self.style(8.5, color=SOFT)
            self.cell(0, 5, f"Prescription {self.seal.number}, continued", align="R")
        self.set_y(10 + height + 3)
        self.rule(TEAL, 0.6)
        self.ln(5)

    def footer(self):
        # A page can end in the middle of a list, with the margin moved
        margin = self.l_margin
        self.set_left_margin(MARGIN)
        self.set_y(-19)
        self.rule()
        self.ln(1.5)
        self.style(7.5, color=SOFT)
        top = self.get_y()
        name = self.rx.patient.name if len(self.rx.patient.name) <= 60 else f"{self.rx.patient.name[:57]}..."
        self.cell(0, 4, self.clean(f"Prescription {self.seal.number}  ·  {name}  ·  Valid until {format_date(self.rx.expires)}"))
        self.set_xy(self.w - MARGIN - 17, top)
        self.cell(17, 4, f"Page {self.page_no()} of {{nb}}", new_x="LMARGIN", new_y="NEXT")
        self.cell(0, 4, clinic.NOTICE)
        self.set_left_margin(margin)

    def banner(self):
        top = self.get_y()
        self.write_text("Medical prescription", 18, bold=True, color=TEAL, line=9)
        self.style(9, color=SOFT)
        self.cell(0, 5, f"No. {self.seal.number}")
        bottom = self.get_y() + 5
        for i, (label, day) in enumerate((("Issued", self.rx.date), ("Valid until", self.rx.expires))):
            self.set_xy(self.w - self.r_margin - 88 + i * 46, top + 1.5)
            self.style(8, color=SOFT)
            self.cell(42, 4.5, label, new_x="LEFT", new_y="NEXT")
            self.style(10, True)
            self.cell(42, 5.5, format_date(day))
        self.set_xy(self.l_margin, bottom)
        self.ln(4)

    def patient_box(self):
        patient = self.rx.patient
        fields = [
            ("Patient", patient.name),
            ("Date of birth", format_date(patient.birth_date) if patient.birth_date else ""),
            ("ID number", patient.document),
            ("Allergies", self.rx.allergies),
        ]
        fields = [(label, value) for label, value in fields if value]
        rows = [fields[i : i + 2] for i in range(0, len(fields), 2)]
        if self.rx.diagnosis:
            rows.append([("Diagnosis", self.rx.diagnosis)])

        self.set_draw_color(*TINT)
        with self.table(
            col_widths=(23, 70, 27, 60), line_height=5, padding=(1.2, 3), first_row_as_headings=False,
            borders_layout=TableBordersLayout.NONE, cell_fill_color=TINT, cell_fill_mode=TableCellFillMode.ALL,
            text_align="LEFT", v_align="TOP",
        ) as table:
            for fields in rows:
                row = table.row()
                for label, value in fields:
                    self.style(8.5, color=SOFT)
                    row.cell(label)
                    self.style(10, label in ("Patient", "Allergies"), RED if label == "Allergies" else INK)
                    row.cell(self.clean(value), colspan=3 if len(fields) == 1 else 1)

    def heading(self, label: str, needs=22):
        if self.will_page_break(needs):
            self.add_page()
        self.ln(3.5)
        self.write_text(label, 11, bold=True, color=TEAL, line=5.5)
        self.ln(0.8)

    def medications(self):
        self.heading("Medicines", needs=34)
        self.set_draw_color(*LINE)
        self.set_line_width(0.2)
        self.style(9.5)
        with self.table(
            col_widths=(10, 60, 80, 30), line_height=4.8, padding=(1.8, 2.5), v_align="TOP", borders_layout=TableBordersLayout.HORIZONTAL_LINES,
            headings_style=FontFace(emphasis="BOLD", size_pt=8.5, color=(255, 255, 255), fill_color=TEAL),
            text_align="LEFT",
        ) as table:
            head = table.row()
            for label in ("", "Medicine", "How to take it", "Duration"):
                head.cell(label)
            for number, med in enumerate(self.rx.medications, 1):
                row = table.row()
                self.style(9.5, True, TEAL)
                row.cell(str(number))
                self.style(10, True)
                row.cell(self.clean("\n".join(filter(None, (med.name, med.dose)))))
                self.style(9.5)
                row.cell(self.clean(directions(med)))
                row.cell(self.clean(med.duration))
        self.ln(1)

    def bullets(self, items: list[str], color=TEAL):
        margin = self.l_margin
        for item in items:
            if self.will_page_break(6):
                self.add_page()
            self.style(10, color=color)
            self.set_x(margin)
            self.cell(5, 5.2, "•")
            self.set_left_margin(margin + 5)
            self.write_text(item)
            self.set_left_margin(margin)
            self.ln(0.4)
        self.set_x(margin)

    def warnings(self, items: list[str]):
        self.heading("Seek care right away if you notice", needs=30)
        self.set_draw_color(*RED_TINT)
        with self.table(
            col_widths=(1,), line_height=5, padding=(0.4, 4), first_row_as_headings=False,
            borders_layout=TableBordersLayout.NONE, cell_fill_color=RED_TINT, cell_fill_mode=TableCellFillMode.ALL,
            text_align="LEFT",
        ) as table:
            for item in items:
                self.style(10, color=RED)
                table.row().cell(self.clean(f"•  {item}"))
        self.ln(1)

    def qr(self, x: float, y: float):
        matrix = [list(row) for row in segno.make(self.seal.url, error="l", micro=False).matrix_iter(border=0)]
        module = QR_SIZE / len(matrix)
        self.set_fill_color(0, 0, 0)
        for r, row in enumerate(matrix):
            start = None
            for c, dark in enumerate([*row, 0]):
                if dark and start is None:
                    start = c
                elif not dark and start is not None:
                    # A hair wider so viewers don't draw white lines between modules
                    self.rect(x + start * module, y + r * module, (c - start) * module + 0.01, module + 0.01, style="F")
                    start = None
        self.link(x, y, QR_SIZE, QR_SIZE, self.seal.url, alt_text="Verify this prescription")

    def closing(self):
        """QR code and signature, always on the same page."""
        if self.will_page_break(QR_SIZE + 7):
            self.add_page()
        self.ln(6)
        top = self.get_y()
        self.qr(self.l_margin, top)
        self.set_xy(self.l_margin + QR_SIZE + 5, top + 1)
        self.write_text("Scan to verify", 10, bold=True, color=TEAL, width=44)
        self.write_text(
            "Shows whether this prescription is authentic and still valid, and the medicines it was issued with.",
            8, color=SOFT, line=4.1, width=44,
        )

        width = 74
        left = self.w - self.r_margin - width
        who = self.rx.prescriber
        self.set_xy(left, top + 13)
        self.set_draw_color(*INK)
        self.set_line_width(0.3)
        self.line(left, self.get_y(), left + width, self.get_y())
        self.ln(1.5)
        self.set_x(left)
        self.write_text(who.name, 10, bold=True, line=4.8, width=width)
        for text in filter(None, (who.specialty, f"License {who.license}" if who.license else "", "Signature")):
            self.write_text(text, 8.5, color=SOFT, line=4.4, width=width)


def directions(med: Medication) -> str:
    how = ", ".join(filter(None, (med.route, med.frequency)))
    return "\n".join(filter(None, (how[:1].upper() + how[1:], med.instructions)))


def render(rx: Prescription) -> bytes:
    sheet = Sheet(rx)
    sheet.add_page()
    sheet.banner()
    sheet.patient_box()

    if rx.medications:
        sheet.medications()
    for label, items in (("Tests", rx.tests), ("Instructions", rx.instructions)):
        if any(items):
            sheet.heading(label)
            sheet.bullets([item for item in items if item])
    if rx.follow_up:
        sheet.heading("Follow-up")
        sheet.write_text(rx.follow_up)
    if any(rx.warning_signs):
        sheet.warnings([item for item in rx.warning_signs if item])

    sheet.closing()
    return bytes(sheet.output())
