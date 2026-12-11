import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  LATENCY_MEMORY_TTL_MS,
  fastestSample,
  parseLatencyMemory,
  steadyLatency
} from '../src/shared/latency-memory.ts'

test('the fastest sample wins and no samples means unmeasured', () => {
  assert.equal(fastestSample([151.6, 23.4, 30]), 23)
  assert.equal(fastestSample([]), null)
})

test('a slower measurement after a refresh keeps the remembered latency', () => {
  const memory = {}
  assert.equal(steadyLatency(memory, 'ph', 23, 1_000), 23)
  assert.equal(steadyLatency(memory, 'ph', 150, 2_000), 23)
  assert.equal(steadyLatency(memory, 'ph', 19, 3_000), 19)
  assert.deepEqual(memory, { ph: { ms: 19, at: 3_000 } })
})

test('an unreachable node stays unmeasured', () => {
  const memory = { ph: { ms: 23, at: 1_000 } }
  assert.equal(steadyLatency(memory, 'ph', null, 2_000), null)
})

test('remembered latencies expire and malformed storage is ignored', () => {
  const now = 10 * LATENCY_MEMORY_TTL_MS
  const raw = JSON.stringify({
    fresh: { ms: 23, at: now - 1_000 },
    stale: { ms: 20, at: now - LATENCY_MEMORY_TTL_MS },
    future: { ms: 20, at: now + 1 },
    negative: { ms: -1, at: now },
    text: 'x'
  })
  assert.deepEqual(parseLatencyMemory(raw, now), { fresh: { ms: 23, at: now - 1_000 } })
  for (const bad of [null, '', '[1]', '{', '"x"'])
    assert.deepEqual(parseLatencyMemory(bad, now), {})
})
