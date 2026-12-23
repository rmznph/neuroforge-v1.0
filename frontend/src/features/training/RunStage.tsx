import { useQuery } from '@tanstack/react-query'
import { Pause, Play, RotateCcw, Square } from 'lucide-react'
import { Term } from '../../components/help/Term'
import { Button } from '../../components/ui/Button'
import { Slider } from '../../components/ui/Slider'
import { getVersion } from '../../services/models'
import type { Epoch, TrainingRun } from '../../types/training'
import { formatDuration, formatNumber } from '../../utils/format'
import { toColumns } from '../network/columns'
import { NetworkCanvas } from '../network/NetworkCanvas'
import { isActive, STATUS_NAMES } from './labels'
import { useReplay, type Replay } from './useReplay'
import type { Live } from './useTrainingRun'

export const TRAIN = { name: 'обучение', color: 'var(--color-azure)' }
export const VALIDATION = { name: 'валидация', color: 'var(--color-orchid)' }

export const useRunVersion = (run: TrainingRun | undefined) =>
  useQuery({
    queryKey: ['models', run?.model_id, 'versions', run?.version_number],
    queryFn: () => getVersion(run?.model_id ?? '', run?.version_number ?? 0),
    enabled: run !== undefined,
    // A saved version never changes.
    staleTime: Infinity,
  })

function statusText({ status, command }: TrainingRun): string {
  if (status === 'running' && command === 'pause') return 'Ставим на паузу…'
  if (status === 'running' && command === 'stop') return 'Останавливаем…'
  return STATUS_NAMES[status]
}

const PLOT = { width: 250, height: 76 }

/** The shape of the loss. Exact numbers with axes are on the chart below the network. */
function LossPanel({ epochs, shown }: { epochs: Epoch[]; shown: number }) {
  const current = epochs.findIndex(({ epoch }) => epoch === shown)
  const x = (index: number) => (index / Math.max(epochs.length - 1, 1)) * PLOT.width
  const lines = [
    { ...TRAIN, values: epochs.map(({ train_loss }) => train_loss) },
    { ...VALIDATION, values: epochs.map(({ validation_loss }) => validation_loss) },
  ].filter(({ values }) => values.length === 0 || values.at(-1) !== null)
  const known = lines.flatMap(({ values }) => values.filter((value) => value !== null))
  const [low, high] = [Math.min(...known), Math.max(...known)]
  const path = (values: (number | null)[]) =>
    values
      .map((value, i) => {
        if (value === null) return ''
        const y = 3 + (1 - (value - low) / (high - low || 1)) * (PLOT.height - 6)
        return `${x(i).toFixed(1)},${y.toFixed(1)}`
      })
      .filter(Boolean)
      .join('L')

  return (
    <section data-tour="loss" className="panel p-4">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">
        Ошибка <Term id="loss" />
      </h2>
      <dl className="mt-2 flex gap-6">
        {lines.map(({ name, color, values }) => (
          <div key={name}>
            <dt className="flex items-center gap-2 text-xs text-ash">
              <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: color }} />
              {name}
            </dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">
              {formatNumber(values.at(current) ?? null)}
            </dd>
          </div>
        ))}
      </dl>
      <svg
        viewBox={`0 0 ${PLOT.width} ${PLOT.height}`}
        preserveAspectRatio="none"
        aria-hidden
        className="mt-3 h-19 w-full border-b border-seam"
      >
        {epochs.length > 1 &&
          lines.map(({ name, color, values }) => (
            <path
              key={name}
              d={`M${path(values)}`}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        {current >= 0 && current < epochs.length - 1 && (
          <line
            x1={x(current)}
            x2={x(current)}
            y2={PLOT.height}
            stroke="var(--color-chalk)"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    </section>
  )
}

type TransportProps = {
  live: Live
  replay: Replay
  isBusy: boolean
  onControl: (action: 'pause' | 'resume' | 'stop') => void
  onRestart: () => void
}

/** The buttons and the progress of the run. */
function Transport({
  live: { run, epochs },
  replay,
  isBusy,
  onControl,
  onRestart,
}: TransportProps) {
  const { config, status } = run
  const progress = Math.min(1, run.epochs_done / config.epochs)
  // The last epochs show the speed better than the average, which includes the slow start.
  const recent = epochs.slice(-20)
  const epochSeconds = recent.reduce((sum, { seconds }) => sum + seconds, 0) / (recent.length || 1)
  const isRunning = isActive(run)
  return (
    <section data-tour="transport" aria-label="Управление обучением" className="panel p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex gap-2">
          {isRunning && (
            <Button onClick={() => onControl('pause')} disabled={isBusy || run.command !== null}>
              <Pause size={17} aria-hidden /> Пауза
            </Button>
          )}
          {run.can_resume && (
            <Button onClick={() => onControl('resume')} disabled={isBusy}>
              <Play size={17} aria-hidden /> Продолжить
            </Button>
          )}
          {(isRunning || status === 'paused') && (
            <Button
              variant="secondary"
              onClick={() => onControl('stop')}
              disabled={isBusy || run.command === 'stop'}
            >
              <Square size={15} aria-hidden /> Остановить
            </Button>
          )}
          {!isRunning && status !== 'paused' && (
            <Button variant="secondary" onClick={onRestart} disabled={isBusy}>
              <RotateCcw size={17} aria-hidden /> Запустить заново
            </Button>
          )}
        </div>
        <div className="min-w-0 text-sm">
          <p role="status" className={`font-medium ${status === 'failed' ? 'text-alarm' : ''}`}>
            {statusText(run)}
          </p>
          <p className="text-ash tabular-nums">
            {status === 'running' && epochs.length > 0
              ? `Осталось ${formatDuration(epochSeconds * (config.epochs - run.epochs_done))}`
              : `Заняло ${epochs.length > 0 ? formatDuration(run.seconds) : '—'}`}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-sm text-ash sm:ml-auto">
          Скорость обучения
          <span className="text-chalk tabular-nums">
            {formatNumber(config.optimizer.learning_rate)}
          </span>
          <Term id="learning_rate" />
        </div>
      </div>
      {isRunning || replay.last < 1 ? (
        <div
          role="progressbar"
          aria-label="Ход обучения"
          aria-valuenow={Math.round(progress * 100)}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-raise"
        >
          <div
            className="h-full origin-left rounded-full bg-teal transition-transform duration-300 ease-out"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <Button
            variant="quiet"
            size="small"
            title="Посмотреть, как менялись веса"
            className="w-28 shrink-0"
            onClick={replay.toggle}
          >
            {replay.isMoving ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}
            {replay.isMoving ? 'Замереть' : 'Повтор'}
          </Button>
          <Slider
            label="Показанная эпоха"
            valueText={`Эпоха ${replay.frame?.epoch ?? run.epochs_done}`}
            value={replay.position}
            min={0}
            max={replay.last}
            step={1}
            onChange={replay.choose}
          />
        </div>
      )}
    </section>
  )
}

type Props = Omit<TransportProps, 'replay'>

/** The network with its real weights, and everything needed to watch and steer the training. */
export function RunStage(props: Props) {
  const { run, epochs, network } = props.live
  const replay = useReplay(run)
  const shown = replay.frame?.epoch ?? run.epochs_done
  const version = useRunVersion(run)
  const { columns } = version.data
    ? toColumns(version.data.architecture, replay.frame ?? network)
    : { columns: [] }
  return (
    <div className="relative border-y border-seam/50 bg-ink">
      <div data-tour="stage" className="h-[22rem] sm:h-[26rem] lg:h-[clamp(30rem,calc(100dvh-10rem),48rem)]">
        {columns.length > 0 && (
          <NetworkCanvas
            columns={columns}
            isEmbedded
            legend="top-right"
            padding={{ top: 76, left: 320, right: 88, bottom: 148 }}
          />
        )}
      </div>
      <p className="panel absolute top-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap tabular-nums">
        Эпоха {shown} из {run.config.epochs}
        <Term id="epoch" />
      </p>
      <div className="px-4 pb-4 lg:absolute lg:top-4 lg:left-4 lg:w-72 lg:p-0">
        <LossPanel epochs={epochs} shown={shown} />
      </div>
      <div className="px-4 pb-4 lg:absolute lg:bottom-4 lg:left-1/2 lg:w-[min(46rem,calc(100%-10rem))] lg:-translate-x-1/2 lg:p-0">
        <Transport {...props} replay={replay} />
      </div>
    </div>
  )
}
