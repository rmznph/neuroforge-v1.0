import { create } from 'zustand'
import type { Section } from '../../stores/place'
import type { TermId } from '../../components/help/glossary'
import type { TourId } from './tours'

type Guide = { title: string; tips: string[]; terms: TermId[]; tour?: TourId }

/** What the help panel says on every kind of page. */
export const GUIDES: Record<Section | 'home' | 'editor' | 'dataset' | 'training' | 'run' | 'model', Guide> = {
  home: {
    title: 'С чего начать',
    tips: [
      'Проект собирает в одном месте данные, сети и результаты по одной задаче.',
      'Создайте проект и откройте его: на главной странице проекта показан следующий шаг.',
      'Если своих данных пока нет, начните с примера. В нём готовая таблица с цветами ириса.',
    ],
    terms: ['neuron', 'task'],
  },
  overview: {
    title: 'Путь проекта',
    tips: [
      'Цепочка вверху показывает, что уже сделано. Обведённый кружок — следующий шаг.',
      'К любому пройденному шагу можно вернуться: нажмите на него.',
      'Разделы проекта всегда под рукой в меню.',
    ],
    terms: ['neuron', 'epoch', 'loss'],
  },
  data: {
    title: 'Данные',
    tips: [
      'Подойдёт обычная таблица. В первой строке должны быть названия столбцов.',
      'Один из столбцов должен быть ответом, который сеть научится угадывать.',
      'После загрузки откройте таблицу и перейдите на вкладку «Подготовка».',
    ],
    terms: ['target', 'task'],
  },
  dataset: {
    title: 'Подготовка данных',
    tips: [
      'На вкладке «Обзор» проверьте, нет ли пропусков и странных значений.',
      'На вкладке «Подготовка» выберите столбец с ответом и снимите отметку с номеров, имён и других бесполезных столбцов.',
      'Остальные настройки уже подобраны, их можно не трогать.',
    ],
    terms: ['target', 'task', 'train', 'validation', 'test', 'seed'],
  },
  models: {
    title: 'Модели',
    tips: [
      'Модель здесь — это схема сети: какие в ней слои и сколько нейронов.',
      'Новая модель сразу содержит небольшую рабочую сеть под ваши данные.',
      'Каждое сохранение создаёт версию, поэтому к прежней схеме можно вернуться.',
    ],
    terms: ['neuron', 'parameters', 'activation'],
  },
  editor: {
    title: 'Как собирать сеть',
    tips: [
      'Начните с одного или двух слоёв по 8–32 нейрона. Большая сеть на маленьких данных запоминает их, а не учится.',
      'После каждого слоя, кроме выхода, поставьте активацию. ReLU подходит почти всегда.',
      'Кнопки под слоем меняют число нейронов. Точное число введите справа.',
      'Вид «Схема» показывает те же блоки со связями: там их можно двигать и соединять вручную.',
    ],
    terms: ['neuron', 'activation', 'parameters', 'overfitting'],
    tour: 'editor',
  },
  training: {
    title: 'Настройки обучения',
    tips: [
      'Для первого раза оставьте всё как есть и нажмите «Начать обучение».',
      'Если ошибка скачет, уменьшите скорость обучения в 10 раз. Если почти не падает, увеличьте.',
      'Включите раннюю остановку, чтобы не угадывать число эпох.',
    ],
    terms: ['epoch', 'batch', 'learning_rate', 'optimizer', 'early_stopping', 'weight_decay', 'seed', 'engine'],
  },
  run: {
    title: 'Как читать обучение',
    tips: [
      'Бирюзовые связи усиливают сигнал, янтарные ослабляют. Чем толще линия, тем больше вес.',
      'Наведите указатель на нейрон, чтобы увидеть только его связи и точные числа.',
      'Обе линии ошибки падают — сеть учится. Валидация пошла вверх — началось переобучение.',
      'Когда результат устроит, сохраните модель: после этого ей можно давать новые данные.',
    ],
    terms: ['weight', 'bias', 'signal', 'loss', 'validation', 'overfitting', 'epoch'],
    tour: 'run',
  },
  experiments: {
    title: 'Эксперименты',
    tips: [
      'Здесь все запуски проекта. Лучшие по выбранной метрике стоят первыми.',
      'Отметьте от двух до четырёх запусков и сравните: будет видно, какие настройки отличаются.',
      'Меняйте за раз что-нибудь одно, иначе не понять, что помогло.',
    ],
    terms: ['validation', 'overfitting', 'seed'],
  },
  saved: {
    title: 'Обученные модели',
    tips: [
      'Сюда попадают сети, которые вы сохранили со страницы запуска.',
      'Откройте модель, чтобы задать ей вопрос, проверить целый файл или скачать её.',
    ],
    terms: ['test', 'parameters'],
  },
  model: {
    title: 'Вопросы к сети',
    tips: [
      'Двигайте ползунки слева и смотрите, как меняются сигнал и ответ.',
      'Толстая линия означает, что по этой связи сейчас идёт сильный сигнал.',
      'Уверенность — не гарантия. На значениях, которых не было в данных, сеть может уверенно ошибиться.',
      'Чтобы проверить много строк сразу, откройте вкладку «Файл с таблицей».',
    ],
    terms: ['signal', 'weight', 'neuron', 'test'],
    tour: 'model',
  },
}

export type GuideId = keyof typeof GUIDES

export const useHelp = create<{ isOpen: boolean; tour: TourId | null }>(() => ({
  isOpen: false,
  tour: null,
}))

export const startTour = (tour: TourId) => useHelp.setState({ isOpen: false, tour })

/** The guide for an address. */
export function guideFor(path: string, section: Section | null): GuideId {
  if (/^\/models\/[^/]+\/training/.test(path)) return 'training'
  if (path.startsWith('/models/')) return 'editor'
  if (path.startsWith('/training/')) return 'run'
  if (path.startsWith('/saved/')) return 'model'
  if (path.startsWith('/datasets/')) return 'dataset'
  return path.startsWith('/projects/') && section ? section : 'home'
}
