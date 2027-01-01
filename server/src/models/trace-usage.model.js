import mongoose from 'mongoose'

const traceUsageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  day: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true },
})

traceUsageSchema.index({ userId: 1, day: 1 }, { unique: true })
traceUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export default mongoose.model('TraceUsage', traceUsageSchema)
