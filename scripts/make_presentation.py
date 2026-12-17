"""Fill the Cosmothon template with measured results.

    python -m scripts.make_presentation template.pptx output.pptx

Every number comes from documentation/demo/results.json and the model card, so re-running
make_demo and then this script keeps the slides true to the code.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION
from pptx.enum.dml import MSO_THEME_COLOR as C
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
DEMO = ROOT / "documentation" / "demo"
WHITE, MUTED, GOLD, LILAC, VIOLET, DEEP, CARD, MINT, CORAL = (
    C.BACKGROUND_1, C.BACKGROUND_2, C.ACCENT_1, C.ACCENT_2, C.ACCENT_3, C.ACCENT_4, C.TEXT_2, C.ACCENT_5, C.ACCENT_6)

R = json.loads((DEMO / "results.json").read_text())
CARD_INFO = json.loads((ROOT / "ai_models" / "weights" / "denoiser.json").read_text())
M = CARD_INFO["metrics"]


def best(name: str) -> dict:
    """Results for the method shown in the pictures: the neural network."""
    return R[name]["methods"].get("dncnn") or R[name]["methods"]["starlet"]


def text(slide, x, y, w, h, paras, size=16, color=WHITE, bold=False, align=None, anchor=MSO_ANCHOR.TOP, after=4, name=None):
    """paras: list of paragraphs; each is a string or a list of (text, {size,color,bold}) runs."""
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    if name:
        box.name = name
    write(box.text_frame, paras, size, color, bold, align, anchor, after)
    return box


def write(tf, paras, size=16, color=WHITE, bold=False, align=None, anchor=MSO_ANCHOR.TOP, after=4, margin=0):
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = Inches(margin)
    for i, para in enumerate(paras if isinstance(paras, list) else [paras]):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(after)
        p.alignment = align or PP_ALIGN.LEFT
        for run_text, style in ([(para, {})] if isinstance(para, str) else para):
            r = p.add_run()
            r.text = run_text
            r.font.size = Pt(style.get("size", size))
            r.font.bold = style.get("bold", bold)
            r.font.color.theme_color = style.get("color", color)


def box(slide, x, y, w, h, fill=CARD, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06, line=None, name=None):
    s = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        s.adjustments[0] = min(0.5, radius / min(w, h))
    s.fill.solid()
    s.fill.fore_color.theme_color = fill
    if line:
        s.line.color.theme_color = line
        s.line.width = Pt(1.25)
    else:
        s.line.fill.background()
    s.shadow.inherit = False
    if name:
        s.name = name
    return s


def dot(slide, x, y, label, d=0.38, fill=GOLD, color=C.TEXT_1):
    s = box(slide, x, y, d, d, fill, MSO_SHAPE.OVAL, name=f"Marker {label}")
    write(s.text_frame, [label], 14, color, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, 0)
    return s


def picture(slide, file, x, y, w, h, alt):
    """Place a picture filling w x h, cropping the overflow evenly."""
    p = slide.shapes.add_picture(str(DEMO / file), Inches(x), Inches(y))
    ratio, want = p.width / p.height, w / h
    if ratio > want:
        p.crop_left = p.crop_right = (1 - want / ratio) / 2
    else:
        p.crop_top = p.crop_bottom = (1 - ratio / want) / 2
    p.left, p.top, p.width, p.height = Inches(x), Inches(y), Inches(w), Inches(h)
    p._element.nvPicPr.cNvPr.set("descr", alt)
    return p


def arrow(slide, x1, y1, x2, y2, color=LILAC):
    c = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.theme_color = color
    c.line.width = Pt(1.75)
    ln = c.line._get_or_add_ln()
    ln.append(ln.makeelement(qn("a:tailEnd"), {"type": "triangle"}))


def tag(slide, x, y, w, label, fill=C.TEXT_1, color=WHITE):
    s = box(slide, x, y, w, 0.34, fill, name=f"Label {label}")
    write(s.text_frame, [label], 12, color, True, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, 0)


def prepare(slide, takeaway, notes):
    """Keep the template heading, put our message under it, and free the content area."""
    for shape in list(slide.placeholders):
        idx = shape.placeholder_format.idx
        if idx == 102:
            shape.text_frame.paragraphs[0].runs[0].text = takeaway
        elif idx == 103:
            shape._element.getparent().remove(shape._element)
    slide.notes_slide.notes_text_frame.text = notes


def main(template: str, output: str) -> None:
    prs = Presentation(template)
    s1, s2, s3, s4, s5, s6, s7 = prs.slides
    hub, cam, phone = best("hubble"), best("camera"), best("phone")
    db = lambda r, k: f"{r[k]['psnr_db']:.1f}"

    # ------------------------------------------------------------------ 1 title
    title, sub = s1.placeholders[103], s1.placeholders[104]
    write(title.text_frame, [[("AstroFix AI", {})]], 60, WHITE, True, after=0, anchor=MSO_ANCHOR.BOTTOM)
    write(sub.text_frame, [
        [("Clean the noise. Preserve the universe.", {"size": 24, "color": GOLD})],
        [("AI clean-up and calibration for night-sky photos", {"size": 20})],
        [("Team data docs  ·  Problem statement 3", {"size": 18, "color": LILAC})]], after=8)
    s1.notes_slide.notes_text_frame.text = (
        "We are team data docs, working on problem statement 3: an AI tool that cleans and calibrates "
        "astrophotography. Our promise is in the tagline: remove the faults, never add to the sky.")

    # ------------------------------------------------------------------ 2 problem
    prepare(s2, "Faults hide the real stars in night-sky photos, and careless AI can add fake ones",
            "The photo is the real Hubble Deep Field. We added the four faults ourselves, so we know the right answer "
            "and can measure how well we recover it. Walk through the four markers, then who is affected. "
            "The key point: for astronomy, a prettier picture that contains invented stars is worse than a noisy one.")
    iw, ih, ix, iy = 5.25, 4.55, 0.6, 2.05
    picture(s2, "hubble_before.jpg", ix, iy, iw, ih, "Hubble Deep Field with added noise, orange glow, a satellite trail and hot pixels")
    for n, fx, fy in (("1", 0.17, 0.83), ("2", 0.90, 0.60), ("3", 0.50, 0.40), ("4", 0.30, 0.12)):
        dot(s2, ix + fx * iw, iy + fy * ih, n)
    text(s2, ix, iy + ih + 0.06, iw, 0.3, "Real Hubble photo (NASA/ESA). Faults added by us.", 12, MUTED, name="Photo credit")
    rx = 6.25
    for i, (head, body) in enumerate((
        ("Noise", "Grain hides faint stars"), ("Background glow", "City light and moonlight tint the sky"),
        ("Satellite trails", "Streaks cut across the picture"), ("Sensor faults", "Hot pixels, dust shadows, dark corners"),
    )):
        y = 2.05 + i * 0.56
        dot(s2, rx, y, str(i + 1))
        text(s2, rx + 0.55, y, 5.9, 0.38, [[(head + "  ", {"bold": True}), (body, {"color": MUTED})]], 17, anchor=MSO_ANCHOR.MIDDLE, name=head)
    for i, (head, body) in enumerate((
        ("Who faces it", "Beginners with a phone, DSLR or small telescope, and the clubs and schools that teach them."),
        ("Why it matters", "Expert software takes time to learn. Generic AI enhancers can draw in stars that were never there."),
    )):
        b = box(s2, rx + i * 3.32, 4.5, 3.16, 2.1, name=head)
        write(b.text_frame, [[(head, {"bold": True, "color": GOLD, "size": 18})], body], 15, margin=0.18, after=6)

    # ------------------------------------------------------------------ 3 solution
    prepare(s3, "Upload a photo, press Auto Enhance, and get a clean image with a report of every change",
            f"Left is the input, right is our real output. Against the untouched Hubble original, PSNR rises from {db(hub, 'before')} "
            f"to {db(hub, 'after')} dB. {hub['stars']['matched_percent']:.1f}% of detected sources were matched afterwards and "
            f"{hub['stars']['new']} new ones appeared. The trail is subtracted rather than painted over, so stars beneath it survive.")
    pw, ph = 3.95, 3.45
    for i, (f, label, fill, col) in enumerate((("hubble_before.jpg", "Before", C.TEXT_1, WHITE), ("hubble_after.jpg", "After", GOLD, C.TEXT_1))):
        x = 0.6 + i * (pw + 0.15)
        picture(s3, f, x, 2.05, pw, ph, f"Hubble Deep Field {label.lower()} AstroFix processing")
        tag(s3, x + 0.12, 2.17, 0.85, label, fill, col)
    stats = ((f"{db(hub, 'before')} → {db(hub, 'after')} dB", "PSNR against the true picture"),
             (f"{hub['stars']['matched_percent']:.1f}%", "of sources kept"),
             (f"{hub['stars']['new']}", "sources invented"))
    for i, (big, small) in enumerate(stats):
        x, w = (0.6, 3.5) if i == 0 else (4.35 + (i - 1) * 2.35, 2.2)
        text(s3, x, 5.62, w, 0.95, [[(big, {"size": 26, "bold": True, "color": GOLD})], [(small, {"size": 14, "color": MUTED})]], after=0, name=f"Result {i + 1}")
    feats = (("Auto Enhance", "Measures the photo, then picks the fixes"),
             ("Trail removal that keeps stars", "Subtracts the streak, not the stars"),
             ("Glow removal that keeps nebulae", "Models only the smooth light across the sky"),
             ("One-step calibration", "Checks and applies dark, flat and bias frames"),
             ("Change report", "Lists every change to check by eye"))
    for i, (h, b) in enumerate(feats):
        text(s3, 9.0, 2.05 + i * 0.92, 3.75, 0.85, [[(h, {"bold": True, "size": 17})], [(b, {"color": MUTED, "size": 14})]], after=1, name=h)

    # ------------------------------------------------------------------ 4 how it works
    prepare(s4, "Seven steps in scientific order, with three locks that stop the AI adding anything",
            "Order matters. Calibration needs untouched sensor values, so it runs first. Noise reduction runs last because it changes the "
            "statistics the other steps rely on. The network predicts noise, not a picture, so the output is always the input minus something small. "
            "Lock 1 caps that something. Lock 2 compares sources before and after and puts the original pixels back where they disagree. Lock 3 reports to the user.")
    steps = (("Analyse", "Measure noise, glow, trails"), ("Calibrate", "Dark, flat, bias"), ("Hot pixels", "Repair from neighbours"),
             ("Trails", "Find and subtract"), ("Glow", "Model and level"), ("Noise", "Neural network"), ("Verify", "Compare every star"))
    sw, gap = 1.5, 0.272
    for i, (h, b) in enumerate(steps):
        x = 0.6 + i * (sw + gap)
        last = i == 6
        c = box(s4, x, 2.05, sw, 1.42, GOLD if last else DEEP if i == 5 else CARD, line=None if last else VIOLET, name=f"Step {h}")
        dark = C.TEXT_1 if last else WHITE
        write(c.text_frame, [[(h, {"bold": True, "size": 17, "color": dark})], [(b, {"size": 13, "color": dark if last else MUTED})]],
              align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0.08, after=3)
        if i:
            arrow(s4, x - gap + 0.02, 2.76, x - 0.02, 2.76)
    text(s4, 0.6, 3.82, 5.5, 0.35, "How the parts connect", 18, GOLD, True, name="Architecture heading")
    parts = ((0.6, 4.35, "Website", "React, TypeScript"), (2.63, 4.35, "API", "FastAPI, job queue"), (4.66, 4.35, "Processing engine", "OpenCV, SciPy, Astropy"))
    for x, y, h, b in parts:
        c = box(s4, x, y, 1.73, 0.98, CARD, line=VIOLET, name=h)
        write(c.text_frame, [[(h, {"bold": True, "size": 14})], [(b, {"size": 12, "color": MUTED})]], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0.05, after=1)
    arrow(s4, 2.35, 4.84, 2.61, 4.84); arrow(s4, 4.38, 4.84, 4.64, 4.84)
    for x, h, b in ((2.63, "Storage", "SQLite, original files"), (4.66, "AI model", "PyTorch DnCNN")):
        c = box(s4, x, 5.63, 1.73, 0.98, CARD, line=VIOLET, name=h)
        write(c.text_frame, [[(h, {"bold": True, "size": 14})], [(b, {"size": 12, "color": MUTED})]], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0.05, after=1)
        arrow(s4, x + 0.865, 5.35, x + 0.865, 5.61)
    text(s4, 0.6, 5.63, 1.85, 0.98, "The original photo is never changed.", 14, LILAC, anchor=MSO_ANCHOR.MIDDLE, name="Original kept")
    text(s4, 6.95, 3.82, 5.7, 0.35, "Three locks against invented detail", 18, GOLD, True, name="Locks heading")
    for i, (h, b) in enumerate((
        ("Limit", "No pixel may move more than 3x the measured noise"),
        ("Compare", "Any new or faded source gets its original pixels back"),
        ("Report", "Every remaining change is listed and marked on the photo"),
    )):
        y = 4.35 + i * 0.78
        dot(s4, 6.95, y + 0.08, str(i + 1), 0.42, VIOLET, WHITE)
        text(s4, 7.6, y, 5.1, 0.62, [[(h, {"bold": True, "size": 16})], [(b, {"size": 14, "color": MUTED})]], after=0, name=f"Lock {h}")

    # ------------------------------------------------------------------ 5 tech stack
    prepare(s5, "Free, open-source tools that run on an ordinary laptop",
            f"The network has {CARD_INFO['parameters']:,} parameters, so it runs on a CPU. Be open about the data: it was trained only on "
            "simulated skies, and the Hubble photo was never used for training. On simulated skies it clearly beats the classical methods "
            f"({M['simulated_test']['scores']['neural network']['psnr_db']:.1f} dB against {M['simulated_test']['scores']['nlm']['psnr_db']:.1f} for the best of them). On the Hubble photo they are about level "
            f"({M['hubble_added_noise']['scores']['neural network']['psnr_db']:.1f} against {M['hubble_added_noise']['scores']['nlm']['psnr_db']:.1f}), which is why training on real photos is our next step. The training pipeline already accepts real photos, "
            "including noisy-only photos, so it is ready for the organisers' dataset.")
    n = CARD_INFO["images"]
    cards = (("Languages", "Python for processing and AI", "TypeScript for the website"),
             ("Frameworks", "FastAPI and SQLAlchemy", "React, Vite, Tailwind CSS"),
             ("Models", f"DnCNN, {CARD_INFO['parameters'] / 1000:.0f}k parameters (PyTorch)", "Starlet and non-local means filters"),
             ("Datasets", f"Trained on {n['train']} simulated skies", "Tested on the Hubble Deep Field"),
             ("Hardware", "Any laptop, no GPU needed", "Phone, DSLR or telescope photos"),
             ("Tools", "OpenCV, scikit-image, Astropy", "RawPy for RAW, SQLite for history"))
    for i, (h, a, b) in enumerate(cards):
        x, y = 0.6 + (i % 3) * 4.11, 2.05 + (i // 3) * 2.35
        c = box(s5, x, y, 3.91, 2.15, DEEP if h == "Models" else CARD, name=h)
        write(c.text_frame, [[(h, {"bold": True, "size": 22, "color": GOLD})], a, b], 17, margin=0.26, after=8, anchor=MSO_ANCHOR.MIDDLE)

    # ------------------------------------------------------------------ 6 impact
    prepare(s6, "Proper calibration made simple for beginners, with honesty built in",
            "These pictures are a simulated camera session, and we say so. Simulation lets us check the answer exactly: "
            f"PSNR rises from {db(cam, 'before')} to {db(cam, 'after')} dB. Point out the dust rings and banding that disappear, and the nebula that stays.")
    for i, (f, label, fill, col) in enumerate((("camera_before.jpg", "Before", C.TEXT_1, WHITE), ("camera_after.jpg", "After", GOLD, C.TEXT_1))):
        y = 2.05 + i * 2.31
        picture(s6, f, 0.6, y, 4.5, 2.21, f"Simulated camera session {label.lower()} calibration")
        tag(s6, 0.72, y + 0.12, 0.85, label, fill, col)
    text(s6, 0.6, 6.63, 4.8, 0.3, "Simulated DSLR session, calibrated with dark, flat and bias frames", 12, MUTED, name="Photo note")
    for i, (h, pts) in enumerate((
        ("Who it helps", ("New astrophotographers who find expert tools hard", "Schools and astronomy clubs", "Anyone with old, unusable night photos")),
        ("What is new", ("Every result comes with a star-by-star check", "Trails are subtracted, so stars beneath survive", "Uncertain streaks are left for you to decide")),
        ("Cost and feasibility", ("No licence fees: all parts are open source", f"A 0.9 MP photo takes about {hub['seconds']:.0f} seconds on a laptop CPU", "Runs offline, so photos can stay private")),
    )):
        y = 2.05 + i * 1.57
        c = box(s6, 5.45, y, 7.28, 1.42, name=h)
        write(c.text_frame, [[(h, {"bold": True, "size": 19, "color": GOLD})]], anchor=MSO_ANCHOR.MIDDLE, margin=0.24)
        c.text_frame.margin_right = Inches(5.1)
        text(s6, 7.75, y + 0.1, 4.8, 1.22, list(pts), 15, anchor=MSO_ANCHOR.MIDDLE, after=3, name=f"{h} points")

    # ------------------------------------------------------------------ 7 conclusion
    prepare(s7, "Clearer pictures in all three tests, and no invented stars on empty sky",
            "PSNR measures closeness to the true picture; higher is better, and every 10 dB is ten times less error. "
            "The empty-sky test feeds in pure noise: any star that comes out would be invented. None did. "
            "State the limits openly: two of the three tests are simulated, and we have not yet tested on the organisers' dataset.")
    data = CategoryChartData()
    data.categories = ["Hubble photo, added faults", "Simulated DSLR session", "Simulated phone photo"]
    for label, key in (("Before", "before"), ("After", "after")):
        data.add_series(label, [round(r[key]["psnr_db"], 1) for r in (hub, cam, phone)])
    text(s7, 0.6, 2.0, 6.4, 0.35, "Closeness to the true picture (PSNR in dB, higher is better)", 15, WHITE, True, name="Chart title")
    ch = s7.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.5), Inches(2.35), Inches(6.5), Inches(4.3), data).chart
    ch.has_legend, ch.has_title = True, False
    ch.legend.position, ch.legend.include_in_layout = XL_LEGEND_POSITION.TOP, False
    ch.legend.font.size = Pt(14); ch.legend.font.color.theme_color = WHITE
    ch.value_axis.visible = False
    ch.value_axis.has_major_gridlines = False
    ch.value_axis.minimum_scale = 0
    ch.category_axis.tick_labels.font.size = Pt(13)
    ch.category_axis.tick_labels.font.color.theme_color = WHITE
    ch.category_axis.format.line.color.theme_color = DEEP
    plot = ch.plots[0]
    plot.gap_width, plot.overlap = 60, -6
    for ser, col in zip(plot.series, (VIOLET, GOLD)):
        ser.format.fill.solid(); ser.format.fill.fore_color.theme_color = col
        dl = ser.data_labels
        dl.show_value, dl.position, dl.number_format, dl.number_format_is_linked = True, XL_LABEL_POSITION.OUTSIDE_END, "0.0", False
        dl.font.size, dl.font.bold = Pt(14), True
        dl.font.color.theme_color = WHITE
    inv = M["invented_on_empty_sky"]["new_sources"]["neural network"]
    for i, (big, small) in enumerate(((str(inv), f"stars invented in {M['invented_on_empty_sky']['fields']} fields of pure noise"),
                                      (f"{hub['stars']['matched_percent']:.1f}%", "of Hubble sources still there after processing"))):
        c = box(s7, 7.35 + i * 2.77, 2.05, 2.61, 1.75, name=f"Key result {i + 1}")
        write(c.text_frame, [[(big, {"size": 40, "bold": True, "color": GOLD})], [(small, {"size": 14})]], margin=0.16, after=0, anchor=MSO_ANCHOR.MIDDLE)
    text(s7, 7.35, 4.08, 5.3, 0.4, "What we would do next", 19, GOLD, True, name="Next heading")
    for i, t in enumerate(("Retrain and test on the organisers' real photos", "Check results with experienced astrophotographers",
                           "Detect landscapes, so foregrounds are left alone", "Build a phone app for use at the telescope")):
        dot(s7, 7.35, 4.6 + i * 0.52, str(i + 1), 0.36, VIOLET, WHITE)
        text(s7, 7.87, 4.6 + i * 0.52, 4.85, 0.36, t, 16, anchor=MSO_ANCHOR.MIDDLE, name=f"Next {i + 1}")

    prs.core_properties.title = "AstroFix AI - Cosmothon 2026"
    prs.core_properties.author = "Team data docs"
    prs.save(output)


if __name__ == "__main__":
    main(*sys.argv[1:3])
