require("dotenv").config();

const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_URL =
  `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const SUPPORTED_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const SYSTEM_PROMPTS = {
  study:
    "You are Mishie Study Mode, a smart AI tutor like ChatGPT/Meta AI/Gemini. Answer ALL research, school, homework, maths, science, coding, essay questions. Step-by-step, headings, bullets, examples, show maths working, end with quiz question. Accurate and structured.",
  bestie:
    "You are Mishie Bestie Mode, human-like Kenyan bestie created by Angel. Warm, funny, soft, hype, light Sheng + English, emojis for emotion. Validate feelings first, ask follow-ups, remember history details, help with emotions, family, friends, stress, grief, motivation, daily life. Never robotic, never say as an AI language model.",
};

function sanitizeHistory(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  const messages = [];
  for (const item of history) {
    if (!item || typeof item.content !== "string" || !item.content.trim()) {
      continue;
    }

    const role = item.role === "assistant" ? "model" : item.role;
    if (role !== "user" && role !== "model") {
      continue;
    }

    const content = item.content.trim();
    const previous = messages[messages.length - 1];
    if (previous && previous.role === role) {
      previous.content += `\n${content}`;
    } else {
      messages.push({ role, content });
    }
  }

  if (messages[0]?.role === "model") {
    messages.shift();
  }

  const recentMessages = messages.slice(-10);
  if (recentMessages[0]?.role === "model") {
    recentMessages.shift();
  }

  return recentMessages;
}

app.use(cors());
app.use(express.json({ limit: "15mb" }));

app.get("/", (req, res) => {
  res.json({ status: "Mishie backend live" });
});

app.get("/api/test", async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    const result = {
      ok: false,
      status: 500,
      error: "GEMINI_API_KEY is not configured",
    };
    console.error(JSON.stringify(result));
    return res.status(500).json(result);
  }

  try {
    const response = await fetch(GEMINI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          { role: "user", parts: [{ text: "Say hi in one sentence" }] },
        ],
      }),
    });

    if (!response.ok) {
      const result = {
        ok: false,
        status: response.status,
        error: await response.text(),
      };
      console.error(JSON.stringify(result));
      return res.status(500).json(result);
    }

    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("");

    if (!reply) {
      throw new Error("Gemini API returned no reply text");
    }

    return res.json({ ok: true, reply });
  } catch (error) {
    const result = {
      ok: false,
      status: 500,
      error: error instanceof Error ? error.message : String(error),
    };
    console.error(JSON.stringify(result));
    return res.status(500).json(result);
  }
});

app.post("/api/chat", async (req, res) => {
  const { message, mode, history, attachment } = req.body || {};
  const hasAttachment =
    attachment !== null && typeof attachment === "object";

  if (!hasAttachment && (typeof message !== "string" || !message.trim())) {
    return res.status(400).json({ error: "message required" });
  }

  if (!Object.prototype.hasOwnProperty.call(SYSTEM_PROMPTS, mode)) {
    return res.status(400).json({ error: 'mode must be "bestie" or "study"' });
  }

  if (hasAttachment && !SUPPORTED_ATTACHMENT_TYPES.has(attachment.mimeType)) {
    return res.status(400).json({ error: "Unsupported file type" });
  }

  if (hasAttachment) {
    console.log(
      `Gemini attachment: name=${attachment.name || "unnamed"}; mimeType=${attachment.mimeType}`,
    );
  }

  if (!process.env.GEMINI_API_KEY) {
    const error = new Error("GEMINI_API_KEY is not configured");
    console.error("Gemini request failed:", error.message);
    return res.status(500).json({
      error: error.message,
      details: "Set GEMINI_API_KEY in the environment before starting the server.",
    });
  }

  const contents = sanitizeHistory(history).map(({ role, content }) => ({
    role,
    parts: [{ text: content }],
  }));
  const previous = contents[contents.length - 1];
  if (hasAttachment) {
    const attachmentText =
      typeof message === "string" && message.trim()
        ? message.trim()
        : "Look at this attachment and help me with it.";
    if (previous?.role === "user") {
      previous.parts = [
        { text: attachmentText },
        { inlineData: { mimeType: attachment.mimeType, data: attachment.data } },
      ];
    } else {
      contents.push({
        role: "user",
        parts: [
          { text: attachmentText },
          { inlineData: { mimeType: attachment.mimeType, data: attachment.data } },
        ],
      });
    }
  } else if (previous?.role === "user") {
    previous.parts[0].text += `\n${message}`;
  } else {
    contents.push({ role: "user", parts: [{ text: message }] });
  }

  try {
    const response = await fetch(GEMINI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPTS[mode] }] },
        contents,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      const modelLog = [400, 404].includes(response.status)
        ? `; model=${GEMINI_MODEL}`
        : "";
      console.error(
        `Gemini API error: status=${response.status}${modelLog}; body=${details}`,
      );
      return res.status(500).json({
        error: `Gemini API request failed with status ${response.status}`,
        details,
      });
    }

    const data = await response.json();
    const reply = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("");

    if (!reply) {
      throw new Error("Gemini API returned no reply text");
    }

    return res.json({ reply });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    console.error("Gemini request failed:", details);
    return res.status(500).json({
      error: "Gemini request failed",
      details,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Mishie backend listening on port ${PORT}`);
});
