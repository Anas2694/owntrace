import mongoose from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TraceUsage from '../src/models/trace-usage.model.js'
import { dailyQuestionLimit, takeQuestion } from '../src/services/trace-quota.service.js'

const today = new Date('2026-12-30T12:00:00Z')
const tomorrow = new Date('2026-12-31T00:00:00Z')
const newUser = () => new mongoose.Types.ObjectId()
const takeMany = (userId, times) => Promise.all(Array.from({ length: times }, () => takeQuestion(userId, today)))

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('TRACE daily question quota', () => {
  it('allows exactly 30 questions by default and refuses the next', async () => {
    const userId = newUser()
    expect((await takeMany(userId, 30)).every(Boolean)).toBe(true)
    expect(await takeQuestion(userId, today)).toBe(false)
    expect((await TraceUsage.findOne({ userId })).count).toBe(30)
  })

  it('never exceeds the limit under concurrent requests', async () => {
    vi.stubEnv('TRACE_DAILY_QUESTIONS', '3')
    const results = await takeMany(newUser(), 10)
    expect(results.filter(Boolean)).toHaveLength(3)
  })

  it('starts again on a new UTC day', async () => {
    vi.stubEnv('TRACE_DAILY_QUESTIONS', '1')
    const userId = newUser()
    expect(await takeQuestion(userId, today)).toBe(true)
    expect(await takeQuestion(userId, today)).toBe(false)
    expect(await takeQuestion(userId, tomorrow)).toBe(true)
  })

  it('retries without upsert when two first requests race', async () => {
    const userId = newUser()
    await takeQuestion(userId, today)
    const duplicate = Object.assign(new Error('duplicate'), { code: 11000 })
    vi.spyOn(TraceUsage, 'findOneAndUpdate').mockRejectedValueOnce(duplicate)
    expect(await takeQuestion(userId, today)).toBe(true)
    expect((await TraceUsage.findOne({ userId })).count).toBe(2)
  })

  it('counts users separately', async () => {
    vi.stubEnv('TRACE_DAILY_QUESTIONS', '1')
    expect(await takeQuestion(newUser(), today)).toBe(true)
    expect(await takeQuestion(newUser(), today)).toBe(true)
  })

  it('lets other database errors through', async () => {
    vi.spyOn(TraceUsage, 'findOneAndUpdate').mockRejectedValueOnce(new Error('down'))
    await expect(takeQuestion(newUser(), today)).rejects.toThrow('down')
  })

  it('ignores a limit that is not a positive integer', () => {
    for (const value of ['0', '-2', '1.5', 'many']) {
      vi.stubEnv('TRACE_DAILY_QUESTIONS', value)
      expect(dailyQuestionLimit()).toBe(30)
    }
  })
})
