# Программа для Windows

Тот же сайт, что и в Docker, но в одном окне и без установки других программ. Окно рисует Microsoft Edge WebView2, который уже есть в Windows 10 и 11. Если его нет, сайт откроется в обычном браузере.

## Где что лежит

Всё хранится в папке `%LOCALAPPDATA%\NEUROFORGE`:

- `neuroforge.db` — проекты, настройки и результаты;
- `files` — таблицы и веса сетей;
- `neuroforge.log` — журнал, он нужен, если что-то не работает.

Чтобы сделать копию проектов, закройте программу и скопируйте всю папку.

## Как выпустить новую версию

1. Поменяйте число в файле `desktop/VERSION`, например на `1.1.0`.
2. Слейте изменения в `main`.

GitHub сам соберёт установщик, проверит его и опубликует в разделе Releases. Если число не менялось, нового выпуска не будет. Установщик из любого pull request можно скачать на странице его проверки `Windows`, внизу, в разделе Artifacts.

## Сборка вручную

В Windows нужны Python 3.13, Node.js 22 и [Inno Setup 6](https://jrsoftware.org/isinfo.php). Команды выполняются в корне репозитория:

```bash
cd frontend && npm ci && npm run build && cd ..
```

```bash
pip install ./neural_spec ./neural_core -e ./backend -r desktop/requirements.txt
```

```bash
pyinstaller desktop/neuroforge.spec --noconfirm --distpath build/dist --workpath build/work
```

```bash
iscc /DVersion=1.0.0 desktop/installer.iss
```

Запустить без сборки: `python desktop/main.py`. Проверить без окна: `python desktop/check.py`.
