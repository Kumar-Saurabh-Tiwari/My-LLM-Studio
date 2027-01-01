import mongoose from "mongoose";

const MessageSchema = new mongoose.Schema({
  role: { type: String, enum: ["system", "user", "assistant"], required: true },
  content: { type: String, required: true },
  voiceTranscript: { type: Boolean, default: false },
  imageUrl: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now }
});

const ConversationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, default: "New conversation" },
  model: String,
  messages: [MessageSchema]
}, { timestamps: true });

export default mongoose.models.Conversation || mongoose.model("Conversation", ConversationSchema);
