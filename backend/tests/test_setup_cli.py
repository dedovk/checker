import pytest

from buyer_checker.setup_cli import validate_api_key


def test_validate_api_key_accepts_normal_key() -> None:
    assert validate_api_key("bg_abcdefgh123456", "BlackPost") == "bg_abcdefgh123456"


@pytest.mark.parametrize("value", ["\x16", "short", "key with spaces", "line\nbreak"])
def test_validate_api_key_rejects_invalid_values(value: str) -> None:
    with pytest.raises(ValueError):
        validate_api_key(value, "BlackPost")
