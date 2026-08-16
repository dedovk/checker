# Конфігурація

## BlackPost

Потрібен API-ключ із кабінету BlackPost. Базовий endpoint уже налаштовано:

```text
https://blackpost.com.ua/api/v1/check
```

## BlackBox

Для перевірки використовується API v1:

```text
GET https://blackbox.net.ua/api?data=<JSON>
```

Backend передає локальний номер `0XXXXXXXXX`, ключ усередині `params.api_key`
та обробляє документовані помилки 101–105. API v2 `/api_v2` не використовується,
оскільки він призначений для додавання скарг із ТТН.

У відповіді `success=true` наявність `data` означає знайдений запис. Поле
`count_query` показується у віджеті як залишок перевірок.

API-ключ зберігається у Windows Credential Manager. Несекретні параметри
packaged-версії читаються з:

```text
%LOCALAPPDATA%\BuyerChecker\config.env
```

## Chrome Extension

Налаштування зберігаються локально в `chrome.storage.local`:

- URL локального backend;
- локальний токен;
- увімкнення автоматичної перевірки.

API-ключі зовнішніх сервісів у extension не зберігаються.
