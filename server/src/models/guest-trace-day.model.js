import mongoose from 'mongoose'

const guestTraceDaySchema = new mongoose.Schema({
  _id: String,
  answers: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { versionKey: false })

export default mongoose.model('GuestTraceDay', guestTraceDaySchema)
