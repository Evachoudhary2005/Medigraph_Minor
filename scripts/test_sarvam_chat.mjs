import fs from "node:fs";
import path from "node:path";

// Load SARVAM_API_KEY from environment or .env files without hardcoding or logging it
let apiKey = process.env.SARVAM_API_KEY;

if (!apiKey) {
  const envPaths = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "apps/web/.env.local"),
    path.resolve(process.cwd(), "../.env"),
  ];

  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      const match = content.match(/^SARVAM_API_KEY=(.+)$/m);
      if (match) {
        apiKey = match[1].trim().replace(/^["']|["']$/g, "");
        break;
      }
    }
  }
}

if (!apiKey) {
  console.error("Error: SARVAM_API_KEY is not configured.");
  process.exit(1);
}

console.log("Sarvam API Key: [CONFIGURED]");
console.log("Calling Sarvam AI Chat Completion API (model: sarvam-105b-conversations)...");

async function main() {
  try {
    const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        messages: [
          {
            role: "system",
            content:
              "You are an empathetic medical intake assistant for MediGraph. Respond briefly and politely in Hindi/Hinglish.",
          },
          {
            role: "user",
            content: "नमस्ते डॉक्टर, मुझे 2 दिन से बुखार और सिरदर्द है।",
          },
        ],
        temperature: 0.7,
        max_tokens: 150,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`API returned HTTP ${res.status}: ${errText}`);
    }

    const data = await res.json();
    console.log("\n--- Sarvam Conversational Response ---");
    console.log(data.choices?.[0]?.message?.content || JSON.stringify(data, null, 2));
    console.log("--------------------------------------\n");
    console.log("Status: First Sarvam AI API call successful!");
  } catch (err) {
    console.error("Call failed:", err.message);
    process.exit(1);
  }
}

main();

