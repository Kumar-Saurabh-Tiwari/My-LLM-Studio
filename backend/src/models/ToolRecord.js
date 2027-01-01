import mongoose from "mongoose";

const ToolRecordSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  workspaceTool: { type: String, enum: ["analyzer", "ocr", "document", "chat", "code"], required: true, index: true },
  kind: { type: String, enum: ["ocr", "analyzer", "prompt", "document", "chat", "code"], default: "document" },
  title: { type: String, default: "" },
  files: [{
    originalName: String,
    mimeType: String,
    sizeBytes: Number,
    storagePath: String,
    thumbnailUrl: String,
    sha256Hash: String
  }],
  instruction: { type: String, default: "" },
  prompt: { type: String, default: "" },
  preset: { type: String, default: "" },
  additionalContext: { type: String, default: "" },
  modelUsed: { type: String, default: "" },
  latencyMs: { type: Number, default: 0 },
  tokenUsage: { type: mongoose.Schema.Types.Mixed, default: {} },
  extractedText: { type: String, default: "" },
  aiOutput: { type: mongoose.Schema.Types.Mixed, default: "" },
  tags: [{ type: String }],
  input: { type: mongoose.Schema.Types.Mixed, default: {} },
  output: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ["processing", "completed", "failed"], default: "completed", index: true },
  cached: { type: Boolean, default: false }
}, { timestamps: true });

ToolRecordSchema.index({ userId: 1, workspaceTool: 1, createdAt: -1 });
ToolRecordSchema.index({ userId: 1, title: "text", instruction: "text", prompt: "text", extractedText: "text", tags: "text" });

export default mongoose.models.ToolRecord || mongoose.model("ToolRecord", ToolRecordSchema);
