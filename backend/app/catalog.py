"""MARKERS: the 32 tests MyCareOS understands.

Each entry has the LOINC code, the standard unit, conversions from other units
(standard = a * value + b), reference ranges (by sex where they differ),
borderline limits, critical limits, plausible limits, the direction that is worse,
the smallest change that counts as a trend, and a plain-language "about".

Ranges are general adult reference values for an explainer app. A clinician must
review every threshold here before any real patient relies on it.
"""

from __future__ import annotations

# Shared unit tables -----------------------------------------------------------------
_PER_UL_THOUSANDS = {
    "10^3/ul": (1, 0), "x10^3/ul": (1, 0), "10^3/mm3": (1, 0), "10^9/l": (1, 0), "x10^9/l": (1, 0),
    "k/ul": (1, 0), "thou/ul": (1, 0), "thou/mm3": (1, 0), "/ul": (0.001, 0), "/cumm": (0.001, 0),
    "cells/cumm": (0.001, 0), "cells/ul": (0.001, 0), "/mm3": (0.001, 0), "cumm": (0.001, 0),
}
_LIPID = {"mg/dl": (1, 0), "mmol/l": (38.67, 0)}
_ENZYME = {"u/l": (1, 0), "iu/l": (1, 0)}

MARKERS: dict[str, dict] = {
    # Diabetes -------------------------------------------------------------------------
    "hba1c": dict(
        name="HbA1c", loinc="4548-4", unit="%", area="Diabetes", decimals=1,
        aliases=["hba1c", "hb a1c", "a1c", "glycated haemoglobin", "glycated hemoglobin",
                 "glycosylated haemoglobin", "glycosylated hemoglobin", "haemoglobin a1c",
                 "hemoglobin a1c", "glycohemoglobin", "ghb", "hba1c glycated haemoglobin"],
        conversions={"%": (1, 0), "mmol/mol": (0.09148, 2.152)},
        ref={"any": (4.0, 5.6)}, borderline_high=6.4, borderline_label="the prediabetes range (5.7 to 6.4 %)",
        critical=(None, None), plausible=(3.0, 20.0), bad="high", min_change=0.3,
        about="HbA1c shows your average blood sugar over the past two to three months."),
    "glucose_fasting": dict(
        name="Fasting glucose", loinc="1558-6", unit="mg/dL", area="Diabetes", decimals=0,
        aliases=["fasting glucose", "fasting blood sugar", "fbs", "fasting plasma glucose", "fpg",
                 "glucose fasting", "blood sugar fasting", "glucose f", "fasting blood glucose",
                 "fbg", "plasma glucose fasting", "sugar fasting"],
        conversions={"mg/dl": (1, 0), "mmol/l": (18.016, 0)},
        ref={"any": (70, 99)}, borderline_high=125, borderline_label="the prediabetes range (100 to 125 mg/dL)",
        critical=(45, 450), plausible=(10, 1500), bad="both", min_change=10,
        about="Fasting glucose is the sugar level in your blood after not eating for 8 hours or more."),
    "glucose_pp": dict(
        name="Post-meal glucose", loinc="1521-4", unit="mg/dL", area="Diabetes", decimals=0,
        aliases=["post prandial glucose", "postprandial glucose", "ppbs", "post prandial blood sugar",
                 "glucose pp", "2 hr pp glucose", "2 hour post meal glucose", "pp blood sugar",
                 "blood sugar pp", "glucose post prandial", "ppbg", "glucose 2 hours after meal"],
        conversions={"mg/dl": (1, 0), "mmol/l": (18.016, 0)},
        ref={"any": (70, 139)}, borderline_high=199, critical=(45, 450), plausible=(10, 1500),
        bad="both", min_change=15,
        about="Post-meal glucose is the sugar level in your blood about two hours after eating."),
    # Heart ----------------------------------------------------------------------------
    "total_cholesterol": dict(
        name="Total cholesterol", loinc="2093-3", unit="mg/dL", area="Heart", decimals=0,
        aliases=["total cholesterol", "cholesterol total", "s cholesterol", "serum cholesterol",
                 "cholesterol", "tc", "chol", "cholesterol serum"],
        conversions=_LIPID, ref={"any": (None, 199)}, borderline_high=239, critical=(None, None),
        plausible=(40, 800), bad="high", min_change=15,
        about="Total cholesterol is all the cholesterol in your blood, both the helpful and the harmful kinds."),
    "ldl": dict(
        name="LDL cholesterol", loinc="13457-7", unit="mg/dL", area="Heart", decimals=0,
        aliases=["ldl", "ldl cholesterol", "ldl c", "low density lipoprotein", "ldl direct",
                 "ldl calculated", "cholesterol ldl", "ldl chol"],
        conversions=_LIPID, ref={"any": (None, 129)}, borderline_high=159, critical=(None, None),
        plausible=(5, 600), bad="high", min_change=15,
        about="LDL is the cholesterol that can build up in artery walls. Lower is usually better."),
    "hdl": dict(
        name="HDL cholesterol", loinc="2085-9", unit="mg/dL", area="Heart", decimals=0,
        aliases=["hdl", "hdl cholesterol", "hdl c", "high density lipoprotein", "cholesterol hdl",
                 "hdl direct", "hdl chol"],
        conversions=_LIPID, ref={"female": (50, None), "male": (40, None)}, critical=(None, None),
        plausible=(5, 200), bad="low", min_change=5,
        about="HDL is the cholesterol that helps clear other cholesterol away. Higher is usually better."),
    "triglycerides": dict(
        name="Triglycerides", loinc="2571-8", unit="mg/dL", area="Heart", decimals=0,
        aliases=["triglycerides", "triglyceride", "tg", "tgl", "serum triglycerides", "trigs"],
        conversions={"mg/dl": (1, 0), "mmol/l": (88.57, 0)}, ref={"any": (None, 149)},
        borderline_high=199, critical=(None, 1000), plausible=(10, 5000), bad="high", min_change=20,
        about="Triglycerides are a type of fat in the blood. They rise with sugar, alcohol and extra weight."),
    # Blood ----------------------------------------------------------------------------
    "haemoglobin": dict(
        name="Haemoglobin", loinc="718-7", unit="g/dL", area="Blood", decimals=1,
        aliases=["haemoglobin", "hemoglobin", "hb", "hgb", "haemoglobin hb", "hemoglobin hb"],
        conversions={"g/dl": (1, 0), "g/l": (0.1, 0)},
        ref={"female": (12.0, 15.5), "male": (13.5, 17.5)}, critical=(7.0, 20.0), plausible=(2, 25),
        bad="both", min_change=0.8,
        about="Haemoglobin carries oxygen in your red blood cells. Low levels are called anaemia."),
    "wbc": dict(
        name="White blood cells", loinc="6690-2", unit="10^3/uL", area="Blood", decimals=1,
        aliases=["wbc", "white blood cells", "total leucocyte count", "tlc", "total wbc count",
                 "leukocytes", "white cell count", "wbc count", "total leukocyte count", "leucocytes"],
        conversions=_PER_UL_THOUSANDS, ref={"any": (4.0, 11.0)}, critical=(2.0, 30.0),
        plausible=(0.1, 300), bad="both", min_change=1.5,
        about="White blood cells fight infection. Counts rise with infection and some other conditions."),
    "platelets": dict(
        name="Platelets", loinc="777-3", unit="10^3/uL", area="Blood", decimals=0,
        aliases=["platelets", "platelet count", "plt", "platelet", "thrombocytes", "plt count"],
        conversions={**_PER_UL_THOUSANDS, "lakhs/cumm": (100, 0), "lakh/cumm": (100, 0),
                     "lakhs/ul": (100, 0), "lakh/ul": (100, 0)},
        ref={"any": (150, 400)}, critical=(50, 1000), plausible=(1, 3000), bad="both", min_change=40,
        about="Platelets help your blood clot when you are cut."),
    "rbc": dict(
        name="Red blood cells", loinc="789-8", unit="10^6/uL", area="Blood", decimals=2,
        aliases=["rbc", "red blood cells", "rbc count", "red cell count", "erythrocytes",
                 "total rbc count", "erythrocyte count"],
        conversions={"10^6/ul": (1, 0), "x10^6/ul": (1, 0), "10^12/l": (1, 0), "m/ul": (1, 0),
                     "million/cumm": (1, 0), "mill/cumm": (1, 0), "million/ul": (1, 0), "10^6/mm3": (1, 0)},
        ref={"female": (4.2, 5.4), "male": (4.7, 6.1)}, critical=(None, None), plausible=(1, 9),
        bad="both", min_change=0.3,
        about="Red blood cells carry oxygen from your lungs to the rest of your body."),
    "hematocrit": dict(
        name="Haematocrit", loinc="4544-3", unit="%", area="Blood", decimals=1,
        aliases=["haematocrit", "hematocrit", "hct", "pcv", "packed cell volume"],
        conversions={"%": (1, 0), "l/l": (100, 0)},
        ref={"female": (36, 46), "male": (41, 53)}, critical=(None, None), plausible=(10, 75),
        bad="both", min_change=3,
        about="Haematocrit is the share of your blood made up of red blood cells."),
    "mcv": dict(
        name="MCV", loinc="787-2", unit="fL", area="Blood", decimals=0,
        aliases=["mcv", "mean corpuscular volume", "mean cell volume"],
        conversions={"fl": (1, 0)}, ref={"any": (80, 100)}, critical=(None, None), plausible=(40, 150),
        bad="both", min_change=4,
        about="MCV is the average size of your red blood cells. It helps find the cause of anaemia."),
    "ferritin": dict(
        name="Ferritin", loinc="2276-4", unit="ng/mL", area="Blood", decimals=0,
        aliases=["ferritin", "serum ferritin", "s ferritin"],
        conversions={"ng/ml": (1, 0), "ug/l": (1, 0)},
        ref={"female": (15, 150), "male": (30, 400)}, critical=(None, None), plausible=(1, 10000),
        bad="both", min_change=15,
        about="Ferritin shows how much iron your body has stored."),
    # Kidneys --------------------------------------------------------------------------
    "creatinine": dict(
        name="Creatinine", loinc="2160-0", unit="mg/dL", area="Kidneys", decimals=2,
        aliases=["creatinine", "serum creatinine", "s creatinine", "creat", "creatinine serum"],
        conversions={"mg/dl": (1, 0), "umol/l": (0.011312, 0)},
        ref={"female": (0.5, 1.1), "male": (0.7, 1.3)}, critical=(None, 7.0), plausible=(0.1, 25),
        bad="high", min_change=0.2,
        about="Creatinine is a waste product cleared by the kidneys. It rises when kidneys filter less well."),
    "bun": dict(
        name="Blood urea nitrogen", loinc="3094-0", unit="mg/dL", area="Kidneys", decimals=0,
        aliases=["bun", "blood urea nitrogen", "urea nitrogen", "serum urea nitrogen"],
        conversions={"mg/dl": (1, 0), "mmol/l": (2.801, 0)}, ref={"any": (7, 20)},
        critical=(None, 100), plausible=(1, 300), bad="high", min_change=4,
        about="Blood urea nitrogen is another waste product the kidneys clear."),
    "egfr": dict(
        name="eGFR", loinc="98979-8", unit="mL/min/1.73m2", area="Kidneys", decimals=0,
        aliases=["egfr", "estimated gfr", "gfr estimated", "glomerular filtration rate",
                 "estimated glomerular filtration rate", "egfr ckd epi"],
        conversions={"ml/min/1.73m2": (1, 0), "ml/min/1.73m^2": (1, 0), "ml/min": (1, 0),
                     "ml/min/1.73": (1, 0)},
        ref={"any": (90, None)}, borderline_low=60, critical=(15, None), plausible=(2, 200),
        bad="low", min_change=8,
        about="eGFR estimates how well your kidneys filter blood. Higher is better."),
    "uric_acid": dict(
        name="Uric acid", loinc="3084-1", unit="mg/dL", area="Kidneys", decimals=1,
        aliases=["uric acid", "serum uric acid", "urate", "s uric acid"],
        conversions={"mg/dl": (1, 0), "umol/l": (0.01681, 0)},
        ref={"female": (2.4, 6.0), "male": (3.4, 7.0)}, critical=(None, None), plausible=(0.5, 20),
        bad="high", min_change=0.8,
        about="Uric acid is made when the body breaks down purines. High levels can cause gout."),
    "urine_acr": dict(
        name="Urine albumin-creatinine ratio", loinc="9318-7", unit="mg/g", area="Kidneys", decimals=0,
        aliases=["urine albumin creatinine ratio", "acr", "uacr", "microalbumin creatinine ratio",
                 "albumin creatinine ratio", "urine microalbumin ratio", "albumin/creatinine ratio"],
        conversions={"mg/g": (1, 0), "ug/mg": (1, 0), "mg/mmol": (8.84, 0)},
        ref={"any": (None, 29)}, critical=(None, None), plausible=(0, 10000), bad="high", min_change=10,
        about="This urine test looks for small amounts of protein, an early sign of kidney strain."),
    # Salts and minerals ---------------------------------------------------------------
    "sodium": dict(
        name="Sodium", loinc="2951-2", unit="mmol/L", area="Salts and minerals", decimals=0,
        aliases=["sodium", "na", "na+", "serum sodium", "s sodium"],
        conversions={"mmol/l": (1, 0), "meq/l": (1, 0)}, ref={"any": (135, 145)},
        critical=(120, 160), plausible=(90, 200), bad="both", min_change=3,
        about="Sodium is a salt that keeps the right amount of water in and around your cells."),
    "potassium": dict(
        name="Potassium", loinc="2823-3", unit="mmol/L", area="Salts and minerals", decimals=1,
        aliases=["potassium", "k", "k+", "serum potassium", "s potassium"],
        conversions={"mmol/l": (1, 0), "meq/l": (1, 0)}, ref={"any": (3.5, 5.1)},
        critical=(2.5, 6.5), plausible=(1, 10), bad="both", min_change=0.4,
        about="Potassium helps your nerves and heart muscle work. Both high and low levels matter."),
    "calcium": dict(
        name="Calcium", loinc="17861-6", unit="mg/dL", area="Salts and minerals", decimals=1,
        aliases=["calcium", "ca", "total calcium", "serum calcium", "s calcium", "calcium total"],
        conversions={"mg/dl": (1, 0), "mmol/l": (4.008, 0)}, ref={"any": (8.6, 10.2)},
        critical=(6.5, 13.0), plausible=(3, 20), bad="both", min_change=0.4,
        about="Calcium keeps bones strong and helps muscles and nerves work."),
    # Liver ----------------------------------------------------------------------------
    "alt": dict(
        name="ALT (SGPT)", loinc="1742-6", unit="U/L", area="Liver", decimals=0,
        aliases=["alt", "sgpt", "alanine aminotransferase", "alanine transaminase", "alt sgpt", "sgpt alt"],
        conversions=_ENZYME, ref={"any": (7, 45)}, critical=(None, 1000), plausible=(1, 10000),
        bad="high", min_change=10,
        about="ALT is an enzyme mostly found in the liver. It rises when liver cells are irritated."),
    "ast": dict(
        name="AST (SGOT)", loinc="1920-8", unit="U/L", area="Liver", decimals=0,
        aliases=["ast", "sgot", "aspartate aminotransferase", "aspartate transaminase", "ast sgot", "sgot ast"],
        conversions=_ENZYME, ref={"any": (8, 40)}, critical=(None, 1000), plausible=(1, 10000),
        bad="high", min_change=10,
        about="AST is an enzyme found in the liver, heart and muscles."),
    "alp": dict(
        name="Alkaline phosphatase", loinc="6768-6", unit="U/L", area="Liver", decimals=0,
        aliases=["alp", "alkaline phosphatase", "alk phos", "serum alkaline phosphatase"],
        conversions=_ENZYME, ref={"any": (44, 147)}, critical=(None, None), plausible=(5, 5000),
        bad="high", min_change=20,
        about="Alkaline phosphatase is an enzyme from the liver and bones."),
    "bilirubin_total": dict(
        name="Total bilirubin", loinc="1975-2", unit="mg/dL", area="Liver", decimals=1,
        aliases=["total bilirubin", "bilirubin total", "s bilirubin", "bilirubin", "t bil",
                 "serum bilirubin", "tbil", "bilirubin serum total"],
        conversions={"mg/dl": (1, 0), "umol/l": (0.05848, 0)}, ref={"any": (0.1, 1.2)},
        critical=(None, 15.0), plausible=(0.0, 50), bad="high", min_change=0.4,
        about="Bilirubin is a yellow pigment from old red blood cells, cleared by the liver."),
    "albumin": dict(
        name="Albumin", loinc="1751-7", unit="g/dL", area="Liver", decimals=1,
        aliases=["albumin", "serum albumin", "s albumin", "albumin serum"],
        conversions={"g/dl": (1, 0), "g/l": (0.1, 0)}, ref={"any": (3.5, 5.0)},
        critical=(None, None), plausible=(0.5, 8), bad="low", min_change=0.4,
        about="Albumin is the main protein made by the liver. It reflects liver health and nutrition."),
    # Thyroid --------------------------------------------------------------------------
    "tsh": dict(
        name="TSH", loinc="3016-3", unit="mIU/L", area="Thyroid", decimals=2,
        aliases=["tsh", "thyroid stimulating hormone", "thyrotropin", "tsh ultrasensitive",
                 "ultrasensitive tsh", "us tsh", "tsh 3rd generation"],
        conversions={"miu/l": (1, 0), "uiu/ml": (1, 0), "mu/l": (1, 0)},
        ref={"any": (0.4, 4.0)}, critical=(None, None), plausible=(0.001, 500), bad="both",
        min_change=0.5,
        about="TSH is the signal your brain sends to the thyroid. High TSH often means an underactive thyroid."),
    "free_t4": dict(
        name="Free T4", loinc="3024-7", unit="ng/dL", area="Thyroid", decimals=2,
        aliases=["free t4", "ft4", "free thyroxine", "t4 free", "thyroxine free"],
        conversions={"ng/dl": (1, 0), "pmol/l": (0.0777, 0)}, ref={"any": (0.8, 1.8)},
        critical=(None, None), plausible=(0.05, 10), bad="both", min_change=0.2,
        about="Free T4 is the main thyroid hormone available to your body."),
    # Vitamins -------------------------------------------------------------------------
    "vitamin_d": dict(
        name="Vitamin D", loinc="62292-8", unit="ng/mL", area="Vitamins", decimals=0,
        aliases=["vitamin d", "vit d", "25 oh vitamin d", "25 hydroxy vitamin d", "vitamin d total",
                 "vitamin d3", "25 oh vit d", "25 hydroxyvitamin d", "vitamin d 25 hydroxy",
                 "cholecalciferol", "vit d3", "25(oh) vitamin d"],
        conversions={"ng/ml": (1, 0), "nmol/l": (0.4006, 0), "ug/l": (1, 0)},
        ref={"any": (30, 100)}, borderline_low=20, critical=(None, None), plausible=(1, 300),
        bad="low", min_change=5,
        about="Vitamin D helps your body absorb calcium and keeps bones and muscles strong."),
    "vitamin_b12": dict(
        name="Vitamin B12", loinc="2132-9", unit="pg/mL", area="Vitamins", decimals=0,
        aliases=["vitamin b12", "vit b12", "cobalamin", "cyanocobalamin", "b12", "serum b12"],
        conversions={"pg/ml": (1, 0), "pmol/l": (1.355, 0), "ng/l": (1, 0)},
        ref={"any": (200, 900)}, critical=(None, None), plausible=(20, 5000), bad="low", min_change=50,
        about="Vitamin B12 keeps nerves and blood cells healthy."),
    # Inflammation ---------------------------------------------------------------------
    "crp": dict(
        name="CRP", loinc="1988-5", unit="mg/L", area="Inflammation", decimals=1,
        aliases=["crp", "c reactive protein", "c-reactive protein", "hs crp", "hscrp",
                 "high sensitivity crp", "quantitative crp"],
        conversions={"mg/l": (1, 0), "mg/dl": (10, 0)}, ref={"any": (None, 5.0)},
        critical=(None, None), plausible=(0, 500), bad="high", min_change=2,
        about="CRP is made by the liver when there is inflammation somewhere in the body."),
}

AREAS = ["Diabetes", "Heart", "Blood", "Kidneys", "Liver", "Thyroid", "Vitamins", "Salts and minerals",
         "Inflammation"]

assert len(MARKERS) == 32, len(MARKERS)
