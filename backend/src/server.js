import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/database.js";

const port = Number(process.env.PORT || 3001);
await connectDatabase(process.env.MONGODB_URI);
const host = process.env.HOST || "0.0.0.0";
app.listen(port, host, () => console.log(`LocalAI backend listening on http://${host}:${port}`));
