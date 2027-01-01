import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import Joi from 'joi'
import { validate } from '../middleware/error.middleware.js'
import { answerGuest } from '../services/trace-guest.service.js'

const router = Router()
const limiter = rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: true, legacyHeaders: false, skip: () => process.env.NODE_ENV === 'test' && !process.env.TRACE_GUEST_LIMIT_IN_TEST, message: { code: 'TRACE_RATE_LIMIT', message: 'Please wait a moment before asking TRACE again.' } })
const question = Joi.object({ role: Joi.string().valid('user').required(), content: Joi.string().trim().min(1).max(500).required() })
const answer = Joi.object({ role: Joi.string().valid('assistant').required(), content: Joi.string().trim().min(1).max(1200).required() })
const guestBody = Joi.object({
  messages: Joi.array().min(1).max(9).items(question, answer).required(),
  page: Joi.string().max(80).pattern(/^\/[\w/-]*$/).required(),
}).custom((value, helpers) => (value.messages.at(-1).role === 'user' ? value : helpers.error('any.invalid')))

router.post('/messages', limiter, validate(guestBody), async (request, response) => {
  const closed = new AbortController()
  response.on('close', () => { if (!response.writableEnded) closed.abort() })
  response.set('Cache-Control', 'no-store')
  response.json(await answerGuest(request.body.messages, request.body.page, closed.signal))
})

export default router
