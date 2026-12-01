import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Initialize Gemini AI
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "dummy-key",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  // API endpoint for AI sweet and gift recommendations in Uzbek
  app.post("/api/gemini/recommend", async (req, res) => {
    try {
      const { prompt, occasion, budget } = req.body;

      const systemInstruction = `Siz SweetMarket onlayn bozorining sun'iy intellekt shirinliklar va sovg'alar bo'yicha maslahatchisisiz. 
Siz faqat o'zbek tilida (lotin yozuvida) samimiy, professional va xushmuomala tarzda javob berasiz.
Foydalanuvchining bayrami yoki xohishiga qarab SweetMarket katalogidagi eng mos shirinliklar, tortlar, shokoladlar yoki sovg'alarni tavsiya qilasiz.
Javobingiz aniq, ishtaha ochar va foydali maslahatlarga boy bo'lsin.`;

      const userPrompt = `Bayram yoki vaziyat: ${occasion || "Umumiy shirinlik tanlash"}. Byudjet: ${budget || "Farqi yo'q"}. Qo'shimcha tilak/xohish: ${prompt || "Mazali tort yoki shirinlik tavsiya qiling"}.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: userPrompt,
        config: {
          systemInstruction,
        },
      });

      res.json({ recommendation: response.text || "Kechirasiz, hozircha tavsiya hosil qilib bo'lmadi." });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error.message || "Sun'iy intellekt bilan bog'lanishda xatolik yuz berdi." });
    }
  });

  // Vite dev server middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_, res) => {
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SweetMarket server is running on http://localhost:${PORT}`);
  });
}

startServer();
