import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import git from 'isomorphic-git'
import { openRepo, saveSession, loadHistory, deriveFilename, compareSessions } from './store.js'

const record = {
  version: 1, exercise: 'squat', reps: 12, score: 78,
  mistakes: [{ type: 'shallow', t: 4, rep: 1 }],
  startedAt: '2026-11-30T10:00:00.000Z', durationSec: 30,
}

async function withRepo(run, storage = fs) {
  const dir = (await fs.promises.mkdtemp(path.join(tmpdir(), 'reprepo-real-git-'))).replaceAll('\\', '/')
  try {
    const ctx = await openRepo(storage, dir)
    await run(ctx)
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true })
  }
}

test('saving the same completed workout twice creates exactly one real Git commit', async () => {
  await withRepo(async (ctx) => {
    await saveSession(ctx, record)
    await saveSession(ctx, record)
    assert.equal((await git.log(ctx)).length, 1)
  })
})

test('history reads committed JSON, excluding edits and files that were never committed', async () => {
  await withRepo(async (ctx) => {
    await saveSession(ctx, record)
    const uncommitted = { ...record, reps: 999, startedAt: '2026-11-30T11:00:00.000Z' }
    await fs.promises.writeFile(`${ctx.dir}/${deriveFilename(record)}`, JSON.stringify({ ...record, reps: 777 }))
    await fs.promises.writeFile(`${ctx.dir}/${deriveFilename(uncommitted)}`, JSON.stringify(uncommitted))
    const history = await loadHistory(ctx)
    assert.equal(history.length, 1)
    assert.equal(history[0].reps, 12)
    assert.equal(history[0].score, 78)
  })
})

test('session storage includes only the defined summary fields', async () => {
  await withRepo(async (ctx) => {
    await saveSession(ctx, { ...record, video: 'exclude', cameraFrame: 'exclude',
      mistakes: [{ ...record.mistakes[0], image: 'exclude' }] })
    const [commit] = await git.log(ctx)
    const { blob } = await git.readBlob({ ...ctx, oid: commit.oid, filepath: deriveFilename(record) })
    assert.deepEqual(JSON.parse(new TextDecoder().decode(blob)), record)
  })
})

test('plank hold duration is preserved in committed records', async () => {
  await withRepo(async (ctx) => {
    const plank = { ...record, exercise: 'plank', reps: 0, holdSec: 42 }
    await saveSession(ctx, plank)
    const [saved] = await loadHistory(ctx)
    assert.equal(saved.holdSec, 42)
    assert.equal(saved.exercise, 'plank')
  })
})

test('a post-commit flush failure is reported and retry reuses the committed session', async () => {
  let flushes = 0
  const storage = { promises: { ...fs.promises, async flush() {
    flushes += 1
    if (flushes === 1) throw new Error('Simulated interrupted persistence')
  } } }
  await withRepo(async (ctx) => {
    await assert.rejects(saveSession(ctx, record), /interrupted persistence/)
    await saveSession(ctx, record)
    assert.equal((await git.log(ctx)).length, 1)
    assert.ok(flushes >= 2)
  }, storage)
})

test('two committed sessions produce the requested rep and score difference', async () => {
  await withRepo(async (ctx) => {
    const second = { ...record, reps: 15, score: 91, startedAt: '2026-11-30T12:00:00.000Z' }
    await saveSession(ctx, record)
    await saveSession(ctx, second)
    const history = await loadHistory(ctx)
    const diff = compareSessions(second, history)
    assert.equal(diff.repDelta, 3)
    assert.equal(diff.prev.score, 78)
    assert.equal(diff.scoreDelta, 13)
  })
})
