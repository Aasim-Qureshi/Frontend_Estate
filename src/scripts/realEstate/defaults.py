"""Default (dummy) values used when the record does not supply a field.

Real values from record_map.py are merged over these.
"""
import os
import random
import string

from scripts.taqeem.ui.dates import TODAY
from scripts.taqeem.ui.multiselect import ALL

HERE = os.path.dirname(os.path.abspath(__file__))


def _find_dummy_pdf() -> str:
    """Placeholder PDF used when the UI supplies none (test.pdf, else the app's public placeholder)."""
    candidates = [os.path.join(HERE, "test.pdf")]
    here = HERE
    for _ in range(6):  # walk up to find <app>/public/dummy_placeholder.pdf
        here = os.path.dirname(here)
        candidates.append(os.path.join(here, "public", "dummy_placeholder.pdf"))
        candidates.append(os.path.join(here, "dummy_placeholder.pdf"))
    for c in candidates:
        if os.path.isfile(c):
            return c
    return candidates[0]


DUMMY_PDF = _find_dummy_pdf()

AMOUNT = 1000000


def report_number() -> str:
    return (
        random.choice(string.ascii_uppercase)
        + "".join(random.choices(string.digits, k=5))
        + random.choice(string.ascii_uppercase)
    )


def step1_data() -> dict:
    # Built per call so every click gets a fresh report number.
    return {
        "نوع التقرير": "سردي (شامل)",
        "رقم التقرير": report_number(),
        "اسم العميل": "Example Person",
        "الغرض من التقييم": "رهن عقاري",
        "تاريخ المعاينة": TODAY,
        "تاريخ التقييم": TODAY,
        "تاريخ إصدار التقرير": TODAY,
        "أساس القيمة": "القيمة السوقية",
        "فرضية القيمة": "أعلى وأفضل استخدام",
    }



STEP1_PARTICIPANTS = [
    {"المقيم": "1210000414", "نسبة المشاركة (%)": 100, "الأدوار": ALL},
]

STEP2_DATA = {
    "نوع الأصل": "فيلا",
    "الاستخدام الحالي للأرض": "سكني",
    "رقم صك الملكية أو السجل العيني": "1234567890",
    "اسم المالك": "Example Owner",
    "رقم القطعة": "1234",
    "رقم البلوك": "56",
    "مساحة الأرض (متر مربع)": "500",
    "مساحة المبنى (متر مربع)": "300",
}
STEP2_LATE = {"المنطقة": "الرياض", "المدينة": "الرياض"}  # filled last, in order
STEP2_LAT = "24.7136"
STEP2_LNG = "46.6753"
