# Встановлення на ноутбук

## Автоматизований варіант

Виконуйте команди PowerShell із директорії `checker/installer`:

```powershell
.\build-backend.ps1
.\build-extension.ps1
.\install-local.ps1
```

Скрипт:

1. копіює backend та extension у `%LOCALAPPDATA%\BuyerChecker`;
2. створює завдання `BuyerCheckerLocalBackend` у Windows Task Scheduler;
3. запускає налаштування API-ключів;
4. запускає локальний backend.

Фоновий backend запускається у прихованому вікні після входу поточного користувача у Windows.

## Підключення extension

1. Відкрийте `chrome://extensions`.
2. Увімкніть **Developer mode**.
3. Натисніть **Load unpacked**.
4. Виберіть `%LOCALAPPDATA%\BuyerChecker\extension`.
5. Відкрийте налаштування Buyer Checker.
6. Вставте локальний токен, показаний під час `--setup`.
7. Натисніть **Перевірити з’єднання**.

## Повторне налаштування ключів

```powershell
& "$env:LOCALAPPDATA\BuyerChecker\backend\buyer-checker.exe" --setup
```

Секрети зберігаються у Windows Credential Manager для поточного користувача.

## Перевірка backend

Відкрийте у браузері:

```text
http://127.0.0.1:8765/health
```

Endpoint перевірки захищений Bearer Token і недоступний без extension.

## Створення та встановлення релізу

З кореня проєкту виконайте:

```powershell
.\installer\build-release.ps1
```

Для першого встановлення використовуйте `install.ps1` із розпакованого архіву.
Для оновлення — `update.ps1`; він зберігає API-ключі й локальний токен, копіює
backend та extension до `%LOCALAPPDATA%\BuyerChecker`, перевіряє встановлену
версію і нагадує натиснути Reload у Chrome.
