import { expect, test } from 'vitest'
import type { TrainingRun } from '../../types/training'
import { projectPath, type ProjectState } from './path'

const empty: ProjectState = { datasets: [], prepared: [], models: [], runs: [], saved: [] }
const run = (id: string, status: TrainingRun['status']) => ({ id, status }) as TrainingRun
const started = {
  datasets: [{ id: 'd1', name: 'Ирисы' }],
  prepared: [{ id: 'r1', target: 'вид' }],
  models: [{ id: 'm1', name: 'Сеть' }],
} as unknown as Partial<ProjectState>

const go = (state: Partial<ProjectState>) => projectPath('p1', { ...empty, ...state })

test('an empty project starts with the data', () => {
  const { steps, next, advice } = go({})
  expect(steps.some(({ isDone }) => isDone)).toBe(false)
  expect([next, advice.to]).toEqual(['data', '/projects/p1/data'])
})

test('every step leads to the next one', () => {
  expect(go({ datasets: started.datasets }).advice.to).toBe('/datasets/d1?tab=preparation')
  const { models: _, ...withoutModel } = started
  expect(go(withoutModel).advice.to).toBe('/projects/p1/models?new')
  expect(go(started).advice.to).toBe('/models/m1/training')
  expect(go({ ...started, runs: [run('t1', 'failed')] }).next).toBe('training')
  expect(go({ ...started, runs: [run('t1', 'completed')] }).advice.to).toBe('/training/t1')
})

test('a running training is more interesting than anything else', () => {
  const { advice } = go({ ...started, runs: [run('t2', 'running'), run('t1', 'completed')] })
  expect(advice.to).toBe('/training/t2')
})

test('a finished project asks the newest model', () => {
  const saved = [
    { id: 's1', name: 'А', created_at: '2026-01-01' },
    { id: 's2', name: 'Б', created_at: '2026-02-01' },
  ] as unknown as ProjectState['saved']
  const { next, advice } = go({ ...started, runs: [run('t1', 'completed')], saved })
  expect([next, advice.to]).toEqual([undefined, '/saved/s2'])
})
