"""LinSuMi V4 library functional smoke tests (no AI)."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

FIXTURE = Path(tempfile.mkdtemp(prefix="linsumi-lib-smoke-"))
RESULTS = []


def record(name, ok, detail=""):
    RESULTS.append({"name": name, "ok": ok, "detail": detail})


def test_excel():
    import openpyxl
    from openpyxl.chart import BarChart, Reference

    p = FIXTURE / "book.xlsx"
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Data"
    ws["A1"], ws["B1"] = "X", "Y"
    ws["A2"], ws["B2"] = 1, 10
    ws["A3"], ws["B3"] = 2, 20
    ws2 = wb.create_sheet("Calc")
    ws2["A1"] = "=Data!B2+Data!B3"
    ws2["A1"].number_format = "0.00"
    chart = BarChart()
    chart.add_data(Reference(ws, min_col=2, min_row=1, max_row=3), titles_from_data=True)
    ws.add_chart(chart, "D2")
    wb.save(p)
    wb2 = openpyxl.load_workbook(p)
    assert wb2.sheetnames == ["Data", "Calc"]
    assert str(wb2["Calc"]["A1"].value).startswith("=")
    record("excel.workbook", True, "multi-sheet formula preserved")


def test_word():
    from docx import Document
    from docx.shared import Inches

    p = FIXTURE / "doc.docx"
    doc = Document()
    doc.add_heading("Smoke", 1)
    doc.add_paragraph("Paragraph one.")
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "a"
    doc.save(p)
    doc2 = Document(p)
    record("word.docx", len(doc2.paragraphs) >= 2 and len(doc2.tables) == 1)


def test_pdf():
    import fitz
    from reportlab.pdfgen import canvas

    p1 = FIXTURE / "a.pdf"
    c = canvas.Canvas(str(p1))
    c.drawString(100, 750, "LinSuMi PDF smoke")
    c.save()
    p2 = FIXTURE / "merged.pdf"
    doc = fitz.open()
    doc.insert_pdf(fitz.open(p1))
    doc.save(p2)
    doc.close()
    text = fitz.open(p2)[0].get_text()
    record("pdf.merge_text", "LinSuMi" in text, text[:40])


def test_pptx():
    from pptx import Presentation

    p = FIXTURE / "deck.pptx"
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])
    slide.shapes.title.text = "Title"
    prs.save(p)
    prs2 = Presentation(p)
    record("powerpoint.pptx", len(prs2.slides) == 1)


def test_image():
    from PIL import Image

    src = FIXTURE / "src.png"
    out = FIXTURE / "out.jpg"
    Image.new("RGB", (120, 80), color=(10, 20, 30)).save(src)
    im = Image.open(src)
    im = im.resize((60, 40))
    im.convert("RGB").save(out, "JPEG")
    im2 = Image.open(out)
    record("image.convert", im2.size == (60, 40))


def test_data():
    import pandas as pd

    csv = FIXTURE / "data.csv"
    csv.write_text("g,v\na,1\na,2\nb,3\n", encoding="utf-8")
    df = pd.read_csv(csv)
    agg = df.groupby("g")["v"].sum().to_dict()
    record("data.aggregate", agg.get("a") == 3 and agg.get("b") == 3)


def test_git():
    # LocalService cannot rely on a user's PATH or global Git identity.
    git = os.environ.get("LINSUMI_SMOKE_GIT") or "git"
    repo = FIXTURE / "repo"
    repo.mkdir()
    subprocess.check_call([git, "init"], cwd=repo, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    (repo / "f.txt").write_text("x", encoding="utf-8")
    subprocess.check_call([git, "add", "f.txt"], cwd=repo)
    # Identity/signature are limited to this throwaway commit; no global config writes.
    subprocess.check_call([
        git, "-c", "user.name=LinSuMi Smoke", "-c", "user.email=smoke@localhost",
        "-c", "commit.gpgsign=false", "commit", "-m", "smoke",
    ], cwd=repo, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    diff = subprocess.check_output([git, "status", "--porcelain"], cwd=repo, text=True)
    record("git.repo", diff.strip() == "")


def main():
    tests = [test_excel, test_word, test_pdf, test_pptx, test_image, test_data, test_git]
    for fn in tests:
        try:
            fn()
        except Exception as e:
            record(fn.__name__, False, str(e)[:200])
    failed = [r for r in RESULTS if not r["ok"]]
    print(json.dumps({"fixture": str(FIXTURE), "results": RESULTS, "pass": not failed}, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
