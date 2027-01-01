"""What is being asked for: pressure, secrecy, OTPs and amounts in EN / HI / MR.

Works on a transcript held in memory only; transcripts are never stored.
Simple keyword rules on purpose: predictable and explainable.
"""
from __future__ import annotations

import difflib
import random
import re
import unicodedata
from dataclasses import dataclass


def _normalise(text: str) -> str:
    # drop the nukta so "ज़रूरी" and "जरूरी" compare equal
    return unicodedata.normalize("NFD", text.lower()).replace("\u093c", "").replace("’", "'")


def _any(text: str, phrases: list[str]) -> bool:
    return any(_normalise(p) in text for p in phrases)


URGENCY = ["urgent", "immediately", "right now", "right away", "asap", "as soon as possible", "quickly",
           "within the hour", "before five", "तुरंत", "जरूरी", "अभी भेज", "अभी ट्रांसफर", "जल्दी",
           "फौरन", "तातडी", "ताबडतोब", "आत्ताच", "लगेच", "लवकर"]
SECRECY = ["don't tell", "do not tell", "don't mention", "do not mention", "confidential", "secret",
           "between us", "keep this quiet", "किसी को मत", "किसी को नहीं", "किसी से मत", "गोपनीय",
           "कोणालाही सांगू नका", "कोणाला सांगू नका", "गुप्त"]
OTP = ["otp", "one time password", "one-time password", "verification code", "ओटीपी", "पासवर्ड",
       "password"]

_NUMBERS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30,
    "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "छह": 6, "सात": 7, "आठ": 8, "नौ": 9,
    "दस": 10, "पंद्रह": 15, "बीस": 20, "पच्चीस": 25, "पचास": 50,
    "दोन": 2, "पाच": 5, "सहा": 6, "नऊ": 9, "दहा": 10, "पंधरा": 15, "वीस": 20, "पंचवीस": 25,
    "पन्नास": 50,
}
_NUMBERS = {_normalise(k): v for k, v in _NUMBERS.items()}
_UNITS = {_normalise(k): v for k, v in {
    "lakhs": 100_000, "lakh": 100_000, "lac": 100_000, "लाख": 100_000,
    "crores": 10_000_000, "crore": 10_000_000, "करोड़": 10_000_000, "कोटी": 10_000_000,
}.items()}
_WORDS = "|".join(sorted(map(re.escape, _NUMBERS), key=len, reverse=True))
_AMOUNT = re.compile(rf"(\d+(?:\.\d+)?|{_WORDS})[\s-]*({'|'.join(map(re.escape, _UNITS))})")
_RUPEES = re.compile(r"(?:₹|rs\.?|inr)\s*([\d,]{5,})|([\d,]{5,})\s*(?:rupees|रुपये|रुपए)")


@dataclass
class Intent:
    urgency: bool = False
    secrecy: bool = False
    otp: bool = False
    amount: int = 0


def detect(text: str) -> Intent:
    clean = _normalise(text)
    amounts = [0]
    for number, unit in _AMOUNT.findall(clean):
        value = _NUMBERS.get(number)
        amounts.append(int((value if value is not None else float(number)) * _UNITS[unit]))
    for groups in _RUPEES.findall(clean):
        digits = (groups[0] or groups[1]).replace(",", "")
        if digits:
            amounts.append(int(digits))
    return Intent(_any(clean, URGENCY), _any(clean, SECRECY), _any(clean, OTP), max(amounts))


# ---- challenge phrase ------------------------------------------------------
# A recording cannot say a phrase chosen after it was made. It does NOT stop
# live voice conversion, where a person speaks and software changes the voice.

_CHALLENGE = {
    "en": "blue river lantern mango silver window orange forest pencil harbour yellow tiger".split(),
    "hi": "नीला आम नदी पहाड़ किताब दरवाज़ा सूरज घोड़ा कमल चांदी बगीचा तारा".split(),
    "mr": "निळा आंबा नदी डोंगर पुस्तक दरवाजा सूर्य घोडा कमळ चांदी बाग तारा".split(),
}


def new_phrase(language: str) -> str:
    rng = random.SystemRandom()
    if language not in ("hi", "mr"):
        return " ".join(rng.sample(_CHALLENGE["en"], 3) + [str(rng.randrange(21, 99))])
    return " ".join(rng.sample(_CHALLENGE[language], 4))


def _tokens(text: str) -> list[str]:
    words = "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in _normalise(text)).split()
    out: list[str] = []
    for word in words:
        value = _NUMBERS.get(word)
        if value is None:
            out.append(word)
        elif out and out[-1].isdigit() and len(out[-1]) == 2 and out[-1].endswith("0") and value < 10:
            out[-1] = str(int(out[-1]) + value)  # "forty" "seven" -> 47
        else:
            out.append(str(value))
    return out


def challenge_matches(phrase: str, heard: str) -> bool:
    wanted, got = _tokens(phrase), _tokens(heard)
    hits = 0
    for word in wanted:
        if word.isdigit():
            hits += word in got
        else:
            hits += any(difflib.SequenceMatcher(None, word, other).ratio() >= 0.8 for other in got)
    return bool(wanted) and hits / len(wanted) >= 0.75
