import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import { readFileSync } from "node:fs";

dotenv.config();

const apiKey = process.env.GEMINI_GENERATION_API_KEY?.trim()
  || process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_GENERATION_MODEL?.trim() || "gemini-3.8-flash";
const timeoutMs = Number(process.env.GEMINI_GENERATION_TIMEOUT_MS || 60_000);

console.log("Gemini generation diagnostic");
console.log("Model:", model);
const sdkVersion = JSON.parse(readFileSync(new URL("../node_modules/@google/genai/package.json", import.meta.url), "utf8")).version;
console.log("SDK: @google/genai", sdkVersion);
console.log("API key configured:", Boolean(apiKey));

if (!apiKey) {
  console.error("Set GEMINI_API_KEY or GEMINI_GENERATION_API_KEY in backend/.env.");
  process.exitCode = 2;
} else {
  const startedAt = Date.now();
  try {
    const client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: timeoutMs + 5_000,
        retryOptions: { attempts: 1 },
      },
    });
    console.log("Request started:", new Date(startedAt).toISOString());
    const response = await client.models.generateContent({
      model,
      contents: "What is the capital of India? Answer in one sentence.",
      config: {
        temperature: 0,
        maxOutputTokens: 80,
        thinkingConfig: { thinkingLevel: "LOW" },
        httpOptions: {
          timeout: timeoutMs + 5_000,
          retryOptions: { attempts: 1 },
        },
      },
    });
    console.log("API response status: 200");
    console.log("Model version:", response.modelVersion || "not provided");
    console.log("Generation response:", response.text?.trim() || "(empty)");
  } catch (error) {
    const status = Number(error?.status ?? error?.code);
    const message = String(error?.message || "Gemini request failed.")
      .replaceAll(apiKey, "[REDACTED]");
    console.error("API response status:", Number.isInteger(status) ? status : "unavailable");
    console.error("Error code:", error?.code ?? "unavailable");
    console.error("Full error message:", message);
    process.exitCode = 1;
  } finally {
    console.log("Request duration:", `${Date.now() - startedAt}ms`);
  }
}
