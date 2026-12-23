# NEUROFORGE

Открытая веб-платформа для визуального проектирования, обучения и сравнения нейронных сетей.

Нейросеть можно собрать мышью, без кода, а затем обучить на своих данных одним из двух движков:

- **NEUROFORGE Core** — собственная реализация на NumPy с написанным вручную backpropagation. Нужна для изучения и исследования того, как сеть устроена внутри.
- **NEUROFORGE Engine** — движок на PyTorch с поддержкой CPU и CUDA. Нужен для практической работы.

## Состояние

Весь путь работает из интерфейса: загрузить таблицу, подготовить выборки, собрать сеть, обучить её, сравнить запуски, сохранить лучшую модель, проверить её на новых данных и скачать.

| Этап | Статус |
|---|---|
| Каркас репозитория | готово |
| 1. Фундамент: БД, авторизация, проекты | готово, кроме восстановления пароля |
| 2. Dataset Manager | готово |
| 3. Visual Model Builder | готово |
| 4. NumPy Core | готово |
| 5. PyTorch Engine | готово, на видеокарте не проверено |
| 6. Training Manager | готово, на видеокарте не проверено |
| 7. Аналитика и эксперименты | готово |
| 8. Реестр моделей и инференс | готово |

Критерии готовности каждого этапа описаны в [плане разработки](docs/ROADMAP.md).

## Что входит в версию 1.0

- Табличные данные, задачи классификации и регрессии.
- Визуальный редактор MLP со слоями Dense, Dropout и BatchNorm и проверкой архитектуры.
- Оптимизаторы SGD, Momentum и Adam.
- Пауза и возобновление обучения, графики в реальном времени.
- История и сравнение экспериментов.
- Предсказания на новых данных и экспорт моделей.
- Живая картина сети: веса и сигналы видны при обучении, его можно пересмотреть по эпохам.
- Подсказки для новичков: следующий шаг в проекте, показ «что где», советы и словарь на каждой странице.

## Программа для Windows

Самый простой способ: скачайте `NEUROFORGE-Setup.exe` со страницы [Releases](https://github.com/rmznph/neuroforge-v1.0/releases/latest) и установите. Docker, Python и интернет для работы не нужны, вход без пароля. Проекты лежат в папке `%LOCALAPPDATA%\NEUROFORGE`.

Программа и версия для Docker собираются из одного кода, но проекты у них разные. В программе есть только движок NumPy Core. Как она устроена и как выпустить новую версию, описано в [desktop/README.md](desktop/README.md).

## Запуск в Docker

Нужен Docker с Compose. Этот способ подходит для сервера, для обучения на PyTorch и для Linux и macOS.

```bash
cp .env.example .env
```

```bash
docker compose up --build
```

Интерфейс откроется на <http://localhost:8080>, состояние API — на <http://localhost:8080/api/v1/health>.

Если `.env` остался от прошлой версии, допишите в него новые строки из `.env.example`.

Для первой пробы нажмите на странице проектов «Начать с примера»: появится проект с готовой таблицей про цветы ириса. Свои данные загружаются в разделе «Данные».

Первая сборка скачивает PyTorch и поэтому идёт дольше остальных.

Если есть видеокарта NVIDIA, обучать можно на ней. Эта сборка занимает несколько гигабайт и на настоящей видеокарте пока не проверена:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build
```

Значения в `.env.example` годятся только для своего компьютера. Перед публикацией сервера замените все пароли и ключи, настройте HTTPS и включите `COOKIE_SECURE`.

## Разработка

Нужны Python 3.11+ и Node.js 22+.

Backend и NumPy Core:

```bash
python -m venv .venv && source .venv/bin/activate
pip install ruff -e "./neural_spec[dev]" -e "./neural_core[dev]" -e "./backend[dev]"
```

База данных, очередь и хранилище файлов в Docker. Настройки backend читает из `.env`, созданного из `.env.example`:

```bash
docker compose up -d --wait postgres redis storage
```

```bash
(cd backend && alembic upgrade head)
```

```bash
uvicorn app.main:app --reload --app-dir backend
```

Worker, который обрабатывает данные и обучает сети, в отдельном терминале:

```bash
cd backend && celery -A app.workers.celery_app worker --queues celery,training --loglevel info
```

На Windows добавьте к команде worker `--pool solo`.

Документация API: <http://localhost:8000/docs>. Как получать предсказания из своей программы, описано в [docs/api](docs/api/README.md).

Frontend, в отдельном терминале:

```bash
cd frontend && npm install && npm run dev
```

Проверки. С `TEST_LOCAL=1` тесты backend проверяют программу для Windows и обходятся без Docker. Без него им нужны запущенные PostgreSQL и хранилище, в них создаются отдельные базу `neuroforge_test` и корзину `neuroforge-test`:

```bash
ruff check . && ruff format --check .
(cd neural_spec && pytest)
(cd neural_core && pytest)
(cd backend && pytest)
(cd backend && TEST_LOCAL=1 pytest)
(cd frontend && npm test && npm run build)
```

`pytorch_engine` ставится отдельно, потому что PyTorch занимает много места: `pip install -e "./pytorch_engine[dev]"`. После этого запустите и его тесты: `(cd pytorch_engine && pytest)`. Без него в интерфейсе будет работать только движок NumPy Core.

Сквозная проверка от регистрации до экспорта. Ей нужен проект, запущенный через `docker compose up`:

```bash
python scripts/e2e.py
```

Попробовать NumPy Core без интерфейса, на примере с ирисами:

```bash
python scripts/train_iris.py
```

Если PyTorch установлен, тесты `neural_core` дополнительно сверяют с ним все вычисления. Без него эта проверка пропускается.

## Структура

```text
backend/          API на FastAPI
frontend/         интерфейс на React и TypeScript
neural_spec/      общее для backend и движков: формат сети, проверка, цикл обучения
neural_core/      собственный движок на NumPy
pytorch_engine/   движок на PyTorch
datasets/         примеры данных
docs/             документация
desktop/          программа для Windows и её установщик
deployment/       Dockerfile и конфигурация Nginx
scripts/          служебные скрипты
```

Как части связаны между собой, описано в [архитектуре](docs/architecture/README.md).

## Участие и лицензия

Правила участия — в [CONTRIBUTING.md](CONTRIBUTING.md), сообщения об уязвимостях — в [SECURITY.md](SECURITY.md). Лицензия — [MIT](LICENSE).
