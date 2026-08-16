from __future__ import annotations

import re


class InvalidPhoneNumber(ValueError):
    pass


def normalize_ukrainian_phone(raw_phone: str) -> str:
    digits = re.sub(r"\D", "", raw_phone)

    if digits.startswith("00380"):
        digits = digits[2:]
    elif len(digits) == 10 and digits.startswith("0"):
        digits = "38" + digits

    if len(digits) != 12 or not digits.startswith("380"):
        raise InvalidPhoneNumber("Очікується український номер у форматі 0XXXXXXXXX або 380XXXXXXXXX")

    subscriber = digits[3:]
    if subscriber == "0" * 9:
        raise InvalidPhoneNumber("Некоректний номер телефону")

    return digits


def mask_phone(normalized_phone: str) -> str:
    local = "0" + normalized_phone[3:]
    return f"{local[:3]}***{local[-4:]}"
