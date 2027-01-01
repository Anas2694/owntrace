import TraceUsage from '../models/trace-usage.model.js'

const DEFAULT_DAILY_QUESTIONS = 30
const USAGE_RETENTION_MS = 2 * 86_400_000
const DUPLICATE_KEY = 11000

function dailyQuestionLimit() {
  const configured = Number(process.env.TRACE_DAILY_QUESTIONS)
  return Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_DAILY_QUESTIONS
}

function utcDay(now) {
  return now.toISOString().slice(0, 10)
}

function incrementBelowLimit(userId, now, options) {
  return TraceUsage.findOneAndUpdate(
    { userId, day: utcDay(now), count: { $lt: dailyQuestionLimit() } },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + USAGE_RETENTION_MS) } },
    { returnDocument: 'after', ...options },
  )
}

async function takeQuestion(userId, now = new Date()) {
  await TraceUsage.init()
  try {
    return Boolean(await incrementBelowLimit(userId, now, { upsert: true }))
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error
    return Boolean(await incrementBelowLimit(userId, now))
  }
}

export { dailyQuestionLimit, takeQuestion }
