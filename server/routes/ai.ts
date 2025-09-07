import { RequestHandler } from "express";
import { GoogleGenerativeAI } from "@google/generative-ai";
import multer from "multer";
import mammoth from "mammoth";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 210 * 1024 * 1024 } });
const banned = [/(^|[^a-zA-Z])(bc|mc)([^a-zA-Z]|$)/i];

function getModel(modelName = "gemini-1.5-flash"): GoogleGenerativeAI["getGenerativeModel"] {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Missing GEMINI_API_KEY");
  const genAI = new GoogleGenerativeAI(key);
  return (options: any) => genAI.getGenerativeModel({ model: modelName, ...options });
}

export const coachHint: RequestHandler = async (req, res) => {
  try {
    const { messages } = req.body as { messages: { from: 'me' | 'peer'; text: string }[] };
    if (!messages || !Array.isArray(messages) || messages.length === 0) return res.status(400).json({ error: 'messages required' });
    const model = getModel()( {} as any );
    const recent = messages.slice(-12).map(m => `${m.from === 'me' ? 'User' : 'Peer'}: ${m.text}`).join('\n');
    const prompt = `Given the chat log below, provide: 1) a one-sentence helpful hint for the user, 2) three short suggested replies (under 10 words each). Respond as JSON: {"hint": string, "replies": string[]}\n\n${recent}`;
    const result = await model.generateContent(prompt);
    const json = JSON.parse(result.response.text().replace(/```json|```/g, ''));
    res.json(json);
  } catch (e: any) {
    res.status(500).json({ error: e.message || String(e) });
  }
};

export const suggestReplies: RequestHandler = async (req, res) => {
  try {
    const { text } = req.body as { text: string };
    if (!text) return res.status(400).json({ error: "text required" });
    const model = getModel()( {} as any );
    const prompt = `You are a chat assistant. Given the user's last message, suggest 3 short, natural, safe replies under 12 words each. Return them separated by new lines.\n\nMessage: ${text}`;
    const result = await model.generateContent(prompt);
    const out = result.response.text().split(/\n+/).map(s => s.trim()).filter(Boolean).slice(0,3);
    res.json({ suggestions: out });
  } catch (e: any) {
    res.status(500).json({ error: e.message || String(e) });
  }
};

export const moderateMessage: RequestHandler = async (req, res) => {
  try {
    const { text } = req.body as { text: string };
    if (!text) return res.status(400).json({ error: "text required" });
    // Immediate local banlist
    if (banned.some((r) => r.test(text))) {
      return res.json({ flagged: true, reasons: ["banned_words"] });
    }
    const model = getModel()( {} as any );
    const prompt = `Classify if the message contains toxicity, hate, sexual content, spam or harassment. Respond with JSON: {"flagged": boolean, "reasons": string[]}. Message: ${text}`;
    const result = await model.generateContent(prompt);
    const json = JSON.parse(result.response.text().replace(/```json|```/g, ""));
    res.json(json);
  } catch (e: any) {
    res.status(200).json({ flagged: false, reasons: [] });
  }
};

export const assistantChat: RequestHandler = async (req, res) => {
  try {
    const { messages } = req.body as { messages: { role: "user"|"model"; content: string }[] };
    if (!messages || !Array.isArray(messages) || messages.length === 0) return res.status(400).json({ error: "messages required" });

    const model = getModel()( {} as any );

    // Build lightweight context to avoid role ordering issues
    const lines = messages.slice(0, -1).slice(-20).map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`);
    const last = messages[messages.length - 1];
    const question = last.role === 'user' ? last.content : [...messages].reverse().find(m => m.role === 'user')?.content || last.content;

    const prompt = `You are AeroLink's helpful session assistant. Use the chat context to answer clearly and concisely.\n\nContext (recent chat):\n${lines.join("\n")}\n\nQuestion: ${question}\n\nAnswer:`;
    const result = await model.generateContent(prompt);
    res.json({ text: result.response.text() });
  } catch (e: any) {
    res.status(500).json({ error: e.message || String(e) });
  }
};

export const translateText: RequestHandler = async (req, res) => {
  try {
    const { text, to } = req.body as { text: string; to: string };
    if (!text || !to) return res.status(400).json({ error: "text and to required" });
    const model = getModel("gemini-1.5-flash")( {} as any );
    const prompt = `Detect the language of the following text, then translate it to ${to}. Respond with only the translated text.\n\n${text}`;
    const result = await model.generateContent(prompt);
    res.json({ text: result.response.text() });
  } catch (e: any) {
    res.status(500).json({ error: e.message || String(e) });
  }
};

export const summarizeText: RequestHandler = async (req, res) => {
  try {
    const { text } = req.body as { text: string };
    if (!text) return res.status(400).json({ error: "text required" });
    const model = getModel("gemini-1.5-flash")( {} as any );
    const prompt = `Summarize the following content in 5-7 concise bullet points for a chat.\n\n${text}`;
    const result = await model.generateContent(prompt);
    res.json({ summary: result.response.text() });
  } catch (e: any) {
    res.status(500).json({ error: e.message || String(e) });
  }
};

export const summarizeFile = [
  upload.single("file"),
  async (req, res) => {
    try {
      const file = req.file;
      if (!file) return res.status(400).json({ error: "file required" });
      const mime = file.mimetype;
      let text = "";
      if (mime === "text/plain") {
        text = file.buffer.toString("utf8");
      } else if (mime === "application/pdf") {
        const pdfModule = await import("pdf-parse");
        const pdf = (pdfModule as any).default || (pdfModule as any);
        const data = await pdf(file.buffer);
        text = data.text;
      } else if (
        mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        mime === "application/msword"
      ) {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        text = result.value;
      } else {
        return res.status(400).json({ error: "Unsupported file type" });
      }
      if (!text || text.trim().length === 0) return res.status(400).json({ error: "No text extracted" });
      const trimmed = text.substring(0, 20000);
      const model = getModel("gemini-1.5-flash")( {} as any );
      const prompt = `Summarize this document for a chat thread with key points, important entities, and action items if any. Use concise markdown bullets.\n\n${trimmed}`;
      const result = await model.generateContent(prompt);
      res.json({ summary: result.response.text(), extracted: trimmed });
    } catch (e: any) {
      const msg = process.env.GEMINI_API_KEY ? (e.message || String(e)) : "Missing GEMINI_API_KEY";
      res.status(500).json({ error: msg });
    }
  },
] as unknown as RequestHandler[];

export const assistantStream: RequestHandler = async (req, res) => {
  try {
    const { messages } = req.body as { messages: { role: "user"|"model"; content: string }[] };
    if (!messages || !Array.isArray(messages) || messages.length === 0) return res.status(400).json({ error: "messages required" });
    const model = getModel()( {} as any );
    const lines = messages.slice(-20).map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n');
    const prompt = `You are AeroLink's helpful assistant. Use the context to answer.\n\nContext:\n${lines}\n\nAnswer:`;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const stream = await (model as any).generateContentStream(prompt);
    for await (const chunk of stream.stream) {
      const t = chunk.text?.() || '';
      if (t) res.write(t);
    }
    res.end();
  } catch (e: any) {
    res.status(500).end(e.message || String(e));
  }
};
