import mongoose from "mongoose";

const ToolRecordSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  kind: { type: String, enum: ["ocr", "analyzer", "prompt", "document"], required: true, index: true },
  title: { type: String, default: "" },
  input: { type: mongoose.Schema.Types.Mixed, default: {} },
  output: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

export default mongoose.models.ToolRecord || mongoose.model("ToolRecord", ToolRecordSchema);
