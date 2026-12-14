"""Dummy equipment records (no real data yet).

Shaped like the backend record that realEstate/record_map.real_step1 reads, so
the Step 1 mapping is shared. Option ids refer to PURPOSE / BASIS / HYPOTHESIS
in realEstate/record_map.py. Replace via equipment/record_map.py when a real
source exists.
"""

# Report participant: the company Owner, 100%, every role (incl. "اعتماد التقرير",
# which the site only offers for the Owner). Matched on the site by membershipNo.
_OWNER = {
    "signatoryId": "4210000296",
    "name": "فالح مفلح فالح الشهراني",
    "membershipNo": "4210000296",
    "memberRole": "company_admin",
    "percentage": "100",
    "roles": ["inspection", "data", "report", "valuation", "conclusion", "approval"],
}

DUMMY_EQUIPMENT_RECORDS = [
    {
        "id": "me-1001",
        "assignmentNumber": "1001",
        "clientName": "Al Rajhi Contracting",
        "valuationPurpose": 1,       # تمويل
        "valuationBasis": 1,         # القيمة السوقية
        "valuationHypothesis": 2,    # أعلى وأفضل استخدام
        "valuers": [dict(_OWNER, roles=list(_OWNER["roles"]))],
        "evalData": {
            "evalDate": "2026-12-01",
            "completedDate": "2026-12-05",
            "reportDate": "2026-12-08",
            "finalAssetValue": 450000,
        },
        "data": {
            "assetName": "Hydraulic Excavator",
            "manufacturer": "Caterpillar",
            "model": "320 GC",
            "serialNo": "CAT0320GCXYZ12345",
            "yearOfManufacture": "2019",
            "condition": "جيدة",
            "quantity": "1",
            "location": "Riyadh",
        },
    },
    {
        "id": "me-1002",
        "assignmentNumber": "1002",
        "clientName": "Eastern Industrial Co",
        "valuationPurpose": 4,       # رهن عقاري
        "valuationBasis": 1,
        "valuationHypothesis": 1,    # الاستخدام الحالي
        "valuers": [dict(_OWNER, roles=list(_OWNER["roles"]))],
        "evalData": {
            "evalDate": "2026-11-20",
            "completedDate": "2026-11-25",
            "reportDate": "2026-11-28",
            "finalAssetValue": 1250000,
        },
        "data": {
            "assetName": "CNC Milling Machine",
            "manufacturer": "DMG Mori",
            "model": "DMU 50",
            "serialNo": "DMU50-77881",
            "yearOfManufacture": "2017",
            "condition": "ممتازة",
            "quantity": "2",
            "location": "Dammam",
        },
    },
    {
        "id": "me-1003",
        "assignmentNumber": "1003",
        "clientName": "Najd Logistics",
        "valuationPurpose": 3,       # البيع
        "valuationBasis": 4,         # قيمة التصفية
        "valuationHypothesis": 3,    # التصفية المنظمة
        "valuers": [dict(_OWNER, roles=list(_OWNER["roles"]))],
        "evalData": {
            "evalDate": "2026-10-10",
            "completedDate": "2026-10-14",
            "reportDate": "2026-10-16",
            "finalAssetValue": 180000,
        },
        "data": {
            "assetName": "Diesel Forklift",
            "manufacturer": "Toyota",
            "model": "8FD30",
            "serialNo": "TY8FD30-45120",
            "yearOfManufacture": "2015",
            "condition": "متوسطة",
            "quantity": "3",
            "location": "Jeddah",
        },
    },
    {
        "id": "me-1004",
        "assignmentNumber": "1004",
        "clientName": "Gulf Power Services",
        "valuationPurpose": 5,       # أغراض محاسبية
        "valuationBasis": 8,         # IFRS
        "valuationHypothesis": 1,
        "valuers": [dict(_OWNER, roles=list(_OWNER["roles"]))],
        "evalData": {
            "evalDate": "2026-09-02",
            "completedDate": "2026-09-06",
            "reportDate": "2026-09-09",
            "finalAssetValue": 760000,
        },
        "data": {
            "assetName": "Diesel Generator 500kVA",
            "manufacturer": "Cummins",
            "model": "C550D5",
            "serialNo": "CUM-C550-90231",
            "yearOfManufacture": "2020",
            "condition": "جيدة",
            "quantity": "1",
            "location": "Khobar",
        },
    },
]
