import pytest

from buyer_checker.services.phone_normalizer import (
    InvalidPhoneNumber,
    mask_phone,
    normalize_ukrainian_phone,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("0971234567", "380971234567"),
        ("+380 97 123-45-67", "380971234567"),
        ("(097) 123 45 67", "380971234567"),
        ("00380 97 123 45 67", "380971234567"),
    ],
)
def test_normalize_ukrainian_phone(raw: str, expected: str) -> None:
    assert normalize_ukrainian_phone(raw) == expected


@pytest.mark.parametrize("raw", ["123", "380000000000", "+48123123123", "text"])
def test_reject_invalid_phone(raw: str) -> None:
    with pytest.raises(InvalidPhoneNumber):
        normalize_ukrainian_phone(raw)


def test_mask_phone() -> None:
    assert mask_phone("380971234567") == "097***4567"
