import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/database.js";

const port = Number(process.env.PORT || 3001);
await connectDatabase(process.env.MONGODB_URI);
app.listen(port, () => console.log(`LocalAI backend listening on http://localhost:${port}`));
