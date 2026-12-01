import { GoogleGenAI } from "@google/genai";

let gemini: GoogleGenAI | undefined;

export function getGemini(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY must be configured.");
  }
  gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return gemini;
}
