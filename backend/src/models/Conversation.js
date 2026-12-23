import mongoose from "mongoose";

const MessageSchema = new mongoose.Schema({
  role: { type: String, enum: ["system", "user", "assistant"], required: true },
  content: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

const ConversationSchema = new mongoose.Schema({
  title: { type: String, default: "New conversation" },
  model: String,
  messages: [MessageSchema]
}, { timestamps: true });

export default mongoose.models.Conversation || mongoose.model("Conversation", ConversationSchema);
