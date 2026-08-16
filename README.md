# Buyer Checker

Buyer Checker — локальне Chrome-розширення для продавців Prom і Rozetka. Воно знаходить телефони покупця й отримувача в замовленні, перевіряє їх через BlackBox, BlackPost та рейтинг Rozetka Green API і показує результат прямо на сторінці.

## Функціональність

- автоматична перевірка замовлень у кабінетах Prom і Rozetka;
- окрема перевірка покупця й отримувача, якщо їхні номери відрізняються;
- результати BlackBox, BlackPost і Rozetka Green API в одному віджеті;
- точні API- та HTTP-коди помилок і зрозумілий статус повторної спроби;
- кеш у межах сесії Chrome, щоб не витрачати повторні запити;
- окреме вимкнення кожного сервісу та всієї автоматичної перевірки;
- локальний backend без бази даних та історії перевірок;
- зберігання API-ключів у Windows Credential Manager.

Для Green API потрібно один раз відкрити авторизований кабінет Rozetka після запуску Chrome. Токен Rozetka зберігається лише до завершення сесії браузера.

## Стек

- Backend: Python 3.11+, FastAPI, Pydantic, HTTPX, Uvicorn, Keyring.
- Extension: TypeScript, Chrome Extension Manifest V3, esbuild.
- Тести: pytest, respx, Vitest.
- Windows-збірка: PowerShell і PyInstaller.

## Запуск для розробки

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m buyer_checker --setup
```

В іншому терміналі:

```powershell
cd extension
npm install
npm run build
```

Папку `extension/dist` потрібно завантажити через `chrome://extensions` → Developer mode → Load unpacked. Повна інструкція встановлення міститься в [docs/installation.md](docs/installation.md), налаштування — у [docs/configuration.md](docs/configuration.md).

## Збірка Windows-релізу

```powershell
.\installer\build-release.ps1
```

Готовий ZIP створюється локально в папці `release/` і не зберігається в Git.
