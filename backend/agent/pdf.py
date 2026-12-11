"""The finished trip as a real PDF (GET /agent/trips/{id}/pdf): cover, budget, flights, then day by day."""
from datetime import datetime

from fpdf import FPDF

INK, MUTED, ACCENT, LINE = (17, 20, 25), (110, 116, 125), (255, 90, 54), (225, 228, 232)
SLOT = {"morning": "Morning", "afternoon": "Afternoon", "evening": "Evening", "night": "Night"}
ICON = {"hotel": "Stay", "restaurant": "Eat", "activity": "Do", "flight": "Fly"}


def _t(s):
    """Core PDF fonts are Latin-1: swap the few symbols we use, drop anything else."""
    s = str(s or "").replace("→", "->").replace("–", "-").replace("—", "-").replace("’", "'").replace("•", "-")
    return s.encode("latin-1", "ignore").decode("latin-1")


def _money(n):
    return f"${float(n or 0):,.0f}"


def _when(iso):
    try:
        return datetime.fromisoformat(str(iso)).strftime("%a, %b %-d at %-I:%M %p")
    except ValueError:
        return ""


def _date(d):
    return datetime.fromisoformat(str(d)[:10]).strftime("%b %-d, %Y")


class TripPDF(FPDF):
    def footer(self):
        self.set_y(-14)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*MUTED)
        self.cell(0, 6, _t(f"Planned with Otto - OttoPilot    page {self.page_no()}"), align="C")


def build(it):
    t = it["trip"]
    pdf = TripPDF(format="Letter")
    pdf.set_auto_page_break(True, margin=18)
    pdf.set_margins(18, 18, 18)
    pdf.add_page()
    W = pdf.w - 36

    # ---- cover band ----
    pdf.set_fill_color(*INK)
    pdf.rect(0, 0, pdf.w, 62, "F")
    pdf.set_xy(18, 16)
    pdf.set_text_color(*ACCENT)
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(0, 5, "OTTOPILOT TRIP PLAN", new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 28)
    pdf.cell(0, 14, _t(f"{t['city']}{', ' + t['country'] if t.get('country') else ''}"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 11)
    pdf.cell(0, 6, _t(f"From {t.get('departing_from') or '-'}  |  {_date(t['start_date'])} - {_date(t['end_date'])}"
                      f"  |  {t.get('num_days') or len(it['days'])} days"), new_x="LMARGIN", new_y="NEXT")
    pdf.set_y(70)

    # ---- budget ----
    pdf.set_text_color(*INK)
    cols = [("Budget", it["budget"]), ("Planned", it["spent"]), ("Left over", it["remaining"])]
    bw = W / 3
    for i, (label, val) in enumerate(cols):
        x = 18 + i * bw
        pdf.set_xy(x, 70)
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(*MUTED)
        pdf.cell(bw, 5, label.upper())
        pdf.set_xy(x, 76)
        pdf.set_font("Helvetica", "B", 20)
        pdf.set_text_color(*(ACCENT if label == "Left over" else INK))
        pdf.cell(bw, 10, _money(val))
    pdf.set_y(90)
    by = it.get("by_type") or {}
    if by:
        pdf.set_font("Helvetica", "", 9)
        pdf.set_text_color(*MUTED)
        pdf.cell(0, 5, _t("  |  ".join(f"{k.title()}: {_money(v)}" for k, v in by.items())), new_x="LMARGIN", new_y="NEXT")
    if t.get("vibe"):
        pdf.ln(2)
        pdf.set_font("Helvetica", "", 9)
        pdf.multi_cell(W, 4.6, _t(t["vibe"].replace(" | ", "\n")), new_x="LMARGIN", new_y="NEXT")

    # ---- flights ----
    legs = [i for d in it["days"] for i in d["items"] if i["item_type"] == "flight"]
    if legs:
        _heading(pdf, "Flights")
        for f in legs:
            pdf.set_font("Helvetica", "B", 11)
            pdf.set_text_color(*INK)
            pdf.cell(W * 0.7, 6, _t(f["item_name"]))
            pdf.set_font("Helvetica", "B", 11)
            pdf.cell(W * 0.3, 6, _money(f["cost"]) if f["cost"] else "included", align="R", new_x="LMARGIN", new_y="NEXT")
            pdf.set_font("Helvetica", "", 9.5)
            pdf.set_text_color(*MUTED)
            pdf.cell(0, 5, _t(f"Departs {_when(f.get('departure_time'))}   Arrives {_when(f.get('arrival_time'))}"),
                     new_x="LMARGIN", new_y="NEXT")
            if f.get("description"):
                pdf.cell(0, 5, _t(f["description"]), new_x="LMARGIN", new_y="NEXT")
            pdf.ln(2)

    # ---- day by day ----
    start = datetime.fromisoformat(str(t["start_date"])[:10])
    for d in it["days"]:
        items = [i for i in d["items"] if i["item_type"] != "flight"]
        day_date = datetime.fromordinal(start.toordinal() + d["day_number"] - 1).strftime("%A, %b %-d")
        _heading(pdf, f"Day {d['day_number']}  -  {day_date}", right=f"{_money(d['spent'])}  |  {d.get('feel', '')}")
        if not items:
            pdf.set_font("Helvetica", "I", 10)
            pdf.set_text_color(*MUTED)
            pdf.cell(0, 6, "Rest day - nothing planned.", new_x="LMARGIN", new_y="NEXT")
            continue
        for i in items:
            if pdf.get_y() > pdf.h - 40:
                pdf.add_page()
            pdf.set_font("Helvetica", "B", 8)
            pdf.set_text_color(*ACCENT)
            pdf.cell(26, 6, _t(f"{ICON.get(i['item_type'], '').upper()}  {SLOT.get(i.get('time_of_day'), '')}"))
            pdf.set_font("Helvetica", "B", 11)
            pdf.set_text_color(*INK)
            pdf.cell(W - 26 - 24, 6, _t(i["item_name"]))
            pdf.cell(24, 6, _money(i["cost"]), align="R", new_x="LMARGIN", new_y="NEXT")
            pdf.set_x(18 + 26)
            pdf.set_font("Helvetica", "", 9)
            pdf.set_text_color(*MUTED)
            bits = [i.get("description"), i.get("address")]
            pdf.multi_cell(W - 26, 4.4, _t("  |  ".join(b for b in bits if b)), new_x="LMARGIN", new_y="NEXT")
            if i.get("link"):
                pdf.set_x(18 + 26)
                pdf.set_text_color(*ACCENT)
                pdf.cell(0, 4.4, "Book / more info", link=i["link"], new_x="LMARGIN", new_y="NEXT")
            pdf.ln(1.5)
    return bytes(pdf.output())


def _heading(pdf, text, right=""):
    if pdf.get_y() > pdf.h - 50:
        pdf.add_page()
    pdf.ln(5)
    pdf.set_font("Helvetica", "B", 14)
    pdf.set_text_color(*INK)
    w = pdf.w - 36
    pdf.cell(w * 0.65, 8, _t(text))
    pdf.set_font("Helvetica", "", 9)
    pdf.set_text_color(*MUTED)
    pdf.cell(w * 0.35, 8, _t(right), align="R", new_x="LMARGIN", new_y="NEXT")
    pdf.set_draw_color(*LINE)
    pdf.line(18, pdf.get_y(), pdf.w - 18, pdf.get_y())
    pdf.ln(3)


def text(it):
    """Plain-text itinerary (for SMS / email)."""
    t = it["trip"]
    out = [f"{t['city']}{', ' + t['country'] if t.get('country') else ''} - {_date(t['start_date'])} to {_date(t['end_date'])}",
           f"Budget {_money(it['budget'])}, planned {_money(it['spent'])}, {_money(it['remaining'])} left", ""]
    start = datetime.fromisoformat(str(t["start_date"])[:10])
    for d in it["days"]:
        day = datetime.fromordinal(start.toordinal() + d["day_number"] - 1).strftime("%a %b %-d")
        out.append(f"Day {d['day_number']} ({day})")
        for i in d["items"]:
            if i["item_type"] == "flight":
                out.append(f"  Flight: {i['item_name'].replace(' (there)', '').replace(' (back)', '')}, {_when(i.get('departure_time'))}")
            else:
                slot = SLOT.get(i.get("time_of_day"), "")
                out.append(f"  {slot + ': ' if slot else ''}{i['item_name']}{' - ' + _money(i['cost']) if i['cost'] else ''}")
        out.append("")
    out.append("Planned with Otto on OttoPilot")
    return "\n".join(out)
