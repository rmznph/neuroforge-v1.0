# NEUROFORGE

Открытая веб-платформа для визуального проектирования, обучения и сравнения нейронных сетей.

Нейросеть можно будет собрать мышью, без кода, а затем обучить на своих данных одним из двух движков:

- **NEUROFORGE Core** — собственная реализация на NumPy с написанным вручную backpropagation. Нужна для изучения и исследования того, как сеть устроена внутри.
- **NEUROFORGE Engine** — движок на PyTorch с поддержкой CPU и CUDA. Нужен для практической работы.

## Состояние

Проект в начале пути. Сейчас можно зарегистрироваться, войти и вести свои проекты. **Загружать данные и обучать модели пока нельзя.**

| Этап | Статус |
|---|---|
| Каркас репозитория | готово |
| 1. Фундамент: БД, авторизация, проекты | готово, кроме восстановления пароля |
| 2. Dataset Manager | далее |
| 3. Visual Model Builder | запланировано |
| 4. NumPy Core | запланировано |
| 5. PyTorch Engine | запланировано |
| 6. Training Manager | запланировано |
| 7. Аналитика и эксперименты | запланировано |
| 8. Реестр моделей и инференс | запланировано |

Критерии готовности каждого этапа описаны в [плане разработки](docs/ROADMAP.md).

## Что войдёт в версию 1.0

- Табличные данные, задачи классификации и регрессии.
- Визуальный редактор MLP со слоями Dense, Dropout и BatchNorm и проверкой архитектуры.
- Оптимизаторы SGD, Momentum и Adam.
- Пауза и возобновление обучения, графики в реальном времени.
- История и сравнение экспериментов.
- Предсказания на новых данных и экспорт моделей.

## Запуск

Нужен Docker с Compose.

```bash
cp .env.example .env
```

```bash
docker compose up --build
```

Интерфейс откроется на <http://localhost:8080>, состояние API — на <http://localhost:8080/api/v1/health>.

Значения в `.env.example` годятся только для своего компьютера. Перед публикацией сервера замените `POSTGRES_PASSWORD` и `JWT_SECRET`, настройте HTTPS и включите `COOKIE_SECURE`.

## Разработка

Нужны Python 3.11+ и Node.js 22+.

Backend и NumPy Core:

```bash
python -m venv .venv && source .venv/bin/activate
pip install ruff -e "./neural_core[dev]" -e "./backend[dev]"
```

База данных в Docker. Настройки backend читает из `.env`, созданного из `.env.example`:

```bash
docker compose up -d --wait postgres
```

```bash
(cd backend && alembic upgrade head)
```

```bash
uvicorn app.main:app --reload --app-dir backend
```

Документация API: <http://localhost:8000/docs>.

Frontend, в отдельном терминале:

```bash
cd frontend && npm install && npm run dev
```

Проверки. Тестам backend нужен запущенный PostgreSQL, они создают в нём отдельную базу `neuroforge_test`:

```bash
ruff check . && ruff format --check .
(cd neural_core && pytest)
(cd backend && pytest)
(cd frontend && npm test && npm run build)
```

`pytorch_engine` ставится отдельно, потому что PyTorch занимает много места: `pip install -e "./pytorch_engine[dev]"`.

## Структура

```text
backend/          API на FastAPI
frontend/         интерфейс на React и TypeScript
neural_core/      собственный движок на NumPy
pytorch_engine/   движок на PyTorch
datasets/         примеры данных
docs/             документация
deployment/       Dockerfile и конфигурация Nginx
scripts/          служебные скрипты
```

Как части связаны между собой, описано в [архитектуре](docs/architecture/README.md).

## Участие и лицензия

Правила участия — в [CONTRIBUTING.md](CONTRIBUTING.md), сообщения об уязвимостях — в [SECURITY.md](SECURITY.md). Лицензия — [MIT](LICENSE).
