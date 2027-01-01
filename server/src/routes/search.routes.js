import { Router } from 'express'
import Joi from 'joi'
import requireAuth from '../middleware/auth.middleware.js'
import { validate } from '../middleware/error.middleware.js'
import { searchRecords, searchableTypes } from '../services/record-search.service.js'

const router = Router()
router.use(requireAuth)

const wholeNumber = (highest) => Joi.string().pattern(/^\d+$/).custom((value, helpers) => (Number(value) >= 1 && Number(value) <= highest ? value : helpers.error('any.invalid')))
const searchQuery = Joi.object({
  search: Joi.string().trim().min(1).max(80).required(),
  type: Joi.string().valid(...searchableTypes),
  page: wholeNumber(10_000),
  limit: wholeNumber(24),
})

router.get('/', validate(searchQuery, 'query'), async (request, response) => {
  const { search, type, page = 1, limit } = request.query
  response.set('Cache-Control', 'no-store')
  response.json(await searchRecords(request.auth.userId, { search: search.trim(), type, page: Number(page), limit: limit && Number(limit) }))
})

export default router
