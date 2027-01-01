import mongoose from "mongoose";

// One counter per caller, action and time window. Kept in MongoDB because serverless
// instances don't share memory. MongoDB deletes each counter after its window ends.
const rateLimitSchema = new mongoose.Schema({
  _id: String, // hash of action + caller + window
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.RateLimit || mongoose.model("RateLimit", rateLimitSchema);
