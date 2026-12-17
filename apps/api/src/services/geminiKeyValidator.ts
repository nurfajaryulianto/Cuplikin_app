import { GoogleGenAI } from "@google/genai";

export interface GeminiKeyValidator {
  validateKey(apiKey: string): Promise<void>;
}

export class GoogleGeminiKeyValidator implements GeminiKeyValidator {
  constructor(private readonly modelName: string) {}

  async validateKey(apiKey: string): Promise<void> {
    const ai = new GoogleGenAI({ apiKey });
    try {
      await ai.models.get({ model: this.modelName });
    } catch {
      throw new Error(
        "Gemini API Key tidak valid atau tidak memiliki akses ke model"
      );
    }
  }
}
