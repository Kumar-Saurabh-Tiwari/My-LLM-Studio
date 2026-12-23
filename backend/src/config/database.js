import mongoose from "mongoose";

export async function connectDatabase(uri) {
  if (!uri) return false;
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 });
    console.log("MongoDB connected");
    return true;
  } catch (error) {
    console.warn(`MongoDB unavailable (${error.message}); using temporary memory storage`);
    return false;
  }
}
