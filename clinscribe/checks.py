"""Compares each extracted item with the words it was taken from."""

import re
import unicodedata
from difflib import SequenceMatcher

from .drugs import drugs
from .models import Draft, DraftMedication

NEGATIONS = {
    "no", "not", "never", "without", "avoid", "stop", "dont", "deny", "denies",
    "nunca", "sin", "evite", "evitar", "suspenda", "suspender", "deje", "dejar", "niega",
}

NUMBER_WORDS = {
    "uno": 1, "una": 1, "un": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6,
    "siete": 7, "ocho": 8, "nueve": 9, "diez": 10, "doce": 12, "trece": 13, "catorce": 14,
    "quince": 15, "dieciseis": 16, "diecisiete": 17, "dieciocho": 18, "diecinueve": 19,
    "veinte": 20, "veintiuno": 21, "veintidos": 22, "veintitres": 23, "veinticuatro": 24,
    "veinticinco": 25, "veintiseis": 26, "veintisiete": 27, "veintiocho": 28, "veintinueve": 29,
    "treinta": 30, "cuarenta": 40, "cincuenta": 50, "sesenta": 60, "setenta": 70,
    "ochenta": 80, "noventa": 90, "cien": 100, "ciento": 100, "doscientos": 200,
    "trescientos": 300, "cuatrocientos": 400, "quinientos": 500, "seiscientos": 600,
    "setecientos": 700, "ochocientos": 800, "novecientos": 900,
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
    "eighty": 80, "ninety": 90, "twice": 2, "media": 0.5, "medio": 0.5, "half": 0.5,
}

UNITS = {
    "mg": "mg miligramo miligramos milligram milligrams",
    "g": "g gr gramo gramos gram grams",
    "mcg": "mcg ug microgramo microgramos microgram micrograms",
    "ml": "ml cc mililitro mililitros milliliter milliliters",
    "hour": "h hr hrs hs hora horas hour hours",
    "day": "d dia dias day days",
    "week": "w sem semana semanas wk week weeks",
    "month": "mes meses month months",
    "tablet": "tab tabs tableta tabletas comprimido comprimidos pastilla pastillas tablet tablets pill pills",
    "capsule": "cap caps capsula capsulas capsule capsules",
    "drop": "gota gotas drop drops",
    "time": "x vez veces time times",
}
UNIT_OF = {word: unit for unit, words in UNITS.items() for word in words.split()}

# bid = twice a day = every 12 hours
SHORTHAND = {
    "bid": [(2, "time"), (12, "hour")],
    "tid": [(3, "time"), (8, "hour")],
    "qid": [(4, "time"), (6, "hour")],
    "qd": [(24, "hour")],
    "od": [(24, "hour")],
    "daily": [(24, "hour")],
    "diario": [(24, "hour")],
    "diaria": [(24, "hour")],
}


def normalize(text: str) -> str:
    # A new speaker is a new sentence, and the number in the label is not a dose
    text = re.sub(r"(?m)^\s*Speaker \d+:", ".", text)
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"[’']", "", text).replace("–", "-").replace("—", "-").replace("μ", "u")
    return re.sub(r"\s+", " ", text).strip()


def _parse_number(token: str) -> set[float]:
    values = {float(token.replace(",", "."))}
    if re.fullmatch(r"[1-9]\d{0,2}[.,]\d{3}", token):
        values.add(float(re.sub(r"[.,]", "", token)))
    return values


def quantities(text: str) -> list[tuple[set[float], str]]:
    """'500 mg cada ocho horas' -> [({500.0}, 'mg'), ({8.0}, 'hour')]"""
    tokens = re.findall(r"\d+(?:[.,]\d+)?|[a-z]+", normalize(text))
    found = []
    i = 0
    while i < len(tokens):
        token = tokens[i]
        i += 1
        if token[0].isdigit():
            values = _parse_number(token)
        elif token in NUMBER_WORDS or token in ("mil", "thousand"):
            total = NUMBER_WORDS.get(token, 1000)
            while i < len(tokens):
                nxt = tokens[i]
                if nxt in ("y", "and") and i + 1 < len(tokens) and NUMBER_WORDS.get(tokens[i + 1], 0) >= 1:
                    if total < 30:
                        break
                    i += 1
                elif nxt == "hundred" and total < 10:
                    total *= 100
                    i += 1
                elif nxt in ("mil", "thousand"):
                    total *= 1000
                    i += 1
                elif 1 <= NUMBER_WORDS.get(nxt, 0) < total and total >= 20:
                    total += NUMBER_WORDS[nxt]
                    i += 1
                else:
                    break
            values = {float(total)}
        elif token == "once":
            # eleven in Spanish, one time in English
            values = {11.0, 1.0}
        else:
            found += [({float(n)}, unit) for n, unit in SHORTHAND.get(token, [])]
            continue
        unit = UNIT_OF.get(tokens[i], "") if i < len(tokens) else ""
        found.append((values, unit))
    return found


def _unsupported(claimed: str, source: str) -> bool:
    available = quantities(source)
    for values, unit in quantities(claimed):
        # "once a day" from "daily" is a fair reading, so a lone 1 needs no proof unless it is a dose
        if 1.0 in values and unit not in ("mg", "g", "mcg", "ml"):
            continue
        if not any(values & v and (unit == u or not unit or not u) for v, u in available):
            return True
    return False


def _find(evidence: str, source: str) -> list[int]:
    quote = normalize(evidence).strip(" .,;:\"")
    if len(quote) < 3:
        return []
    return [m.start() for m in re.finditer(re.escape(quote), source)]


def _clause_before(source: str, start: int) -> str:
    return re.split(r"[.,;:!?]|\b(?:pero|but|sino)\b", source[:start])[-1]


def _spellings(name: str) -> list[str]:
    """Words of the drug name, plus those of its other names: "amoxicilina" is also "amoxicillin"."""
    name = normalize(name)
    words = re.findall(r"[a-z]{3,}", name)
    for names in drugs():
        if any(re.search(rf"\b{re.escape(normalize(known))}\b", name) for known in names):
            words += re.findall(r"[a-z]{3,}", normalize(" ".join(names)))
    # "insulin" doesn't tell glargine from NPH
    return [word for word in words if word not in ("insulin", "insulina")] or words


def _mention(names: list[str], quote: str) -> tuple[int, str]:
    """Position and spelling of the word in the quote that refers to the drug, or (-1, "")."""
    words = re.findall(r"[a-z]+", quote)
    for i, word in enumerate(words):
        if word in names:
            return i, word
    for i, word in enumerate(words):
        for full in names:
            if (len(word) >= 3 and full.startswith(word)) or SequenceMatcher(None, word, full).ratio() >= 0.8:
                return i, word
    return -1, ""


def locate(evidence: str, notes: str, transcript: str) -> str:
    if _find(evidence, notes):
        return "notes"
    if _find(evidence, transcript):
        return "audio"
    return ""


def review_medication(med: DraftMedication, notes: str, transcript: str) -> list[str]:
    origin = locate(med.evidence, notes, transcript)
    if not origin:
        return ["Not found in the recording or your notes."]

    source = notes if origin == "notes" else transcript
    quote = normalize(med.evidence)
    issues = []

    names = _spellings(med.name)
    position, spelling = _mention(names, quote)
    if position < 0:
        issues.append("The drug name doesn't match what was said.")
    elif spelling not in names:
        issues.append(f"Appears as “{spelling}” in the source. Confirm the drug.")

    # "no tome ibuprofeno": look at the words right before the drug, even if the quote left them out
    words = re.findall(r"[a-z]+", quote)[: position + 1]
    for start in _find(med.evidence, source):
        lead = re.findall(r"[a-z]+", _clause_before(source, start))
        if position >= 0 and NEGATIONS & set((lead + words)[-6:]):
            issues.append("This may have been something to stop or avoid.")
            break

    for label, value in (("dose", med.dose), ("frequency", med.frequency), ("duration", med.duration)):
        if value and _unsupported(value, quote):
            issues.append(f"The {label} doesn't match what was said.")
    return issues


def review(draft: Draft, notes: str, transcript: str) -> dict:
    """Draft as a dict, with the origin of every item and anything the doctor should double-check."""
    notes, transcript = normalize(notes), normalize(transcript)
    result = draft.model_dump()

    for med, raw in zip(draft.medications, result["medications"]):
        raw["source"] = locate(med.evidence, notes, transcript)
        raw["issues"] = review_medication(med, notes, transcript)

    quoted = [result["diagnosis"], result["follow_up"]]
    for key in ("reported", "findings", "tests", "instructions", "warning_signs"):
        quoted += result[key]
    for item in quoted:
        item["source"] = locate(item["evidence"], notes, transcript)
        item["issues"] = []
        if not item["text"].strip():
            continue
        if not item["source"]:
            item["issues"].append("Not found in the recording or your notes.")
        elif _unsupported(item["text"], item["evidence"]):
            item["issues"].append("The numbers don't match what was said.")
    return result
