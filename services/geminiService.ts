import { GoogleGenAI, Type, Modality, HarmCategory, HarmBlockThreshold } from "@google/genai";
import { Quality, AspectRatio } from "../types";

// Initialize the client strictly as requested
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

interface ScenePlan {
  visual_description: string;
  narration_script: string;
}

interface StoryPlan {
  visual_style: string;
  scenes: ScenePlan[];
}

// Retry helper for transient API errors and Quota handling
async function withRetry<T>(operation: () => Promise<T>, retries = 3, baseDelay = 1000): Promise<T> {
  let lastError: any;
  let attempt = 0;
  let quotaAttempts = 0;
  const MAX_QUOTA_ATTEMPTS = 15; // Allow substantial waiting time (several minutes) for quota resets

  while (attempt < retries || quotaAttempts < MAX_QUOTA_ATTEMPTS) {
    try {
      return await operation();
    } catch (error: any) {
      lastError = error;
      
      const isQuotaError = 
        error.status === 429 || 
        error.message?.includes('quota') || 
        error.message?.includes('RESOURCE_EXHAUSTED');

      const isRetryable = isQuotaError ||
        error.status === 500 || 
        error.status === 503 || 
        error.message?.includes('Internal error') ||
        error.message?.includes('Overloaded') ||
        error.message?.includes('No image data found'); // Sometimes image gen returns empty transiently

      if (!isRetryable) throw error;
      
      if (isQuotaError) {
         if (quotaAttempts >= MAX_QUOTA_ATTEMPTS) throw error;
         
         // If quota is exhausted, we must wait significantly longer.
         // Typically quotas reset per minute. We start with 10s and ramp up.
         const waitTime = 10000 + (quotaAttempts * 5000); // 10s, 15s, 20s...
         console.warn(`Quota exceeded (429). Pausing for ${waitTime / 1000}s to allow recovery... (Attempt ${quotaAttempts + 1}/${MAX_QUOTA_ATTEMPTS})`);
         
         await new Promise(resolve => setTimeout(resolve, waitTime));
         quotaAttempts++;
      } else {
         // Standard transient error handling
         if (attempt >= retries) throw error;
         
         const delay = baseDelay * Math.pow(2, attempt);
         console.warn(`Transient error. Retrying in ${delay}ms...`, error.message);
         await new Promise(resolve => setTimeout(resolve, delay));
         attempt++;
      }
    }
  }
  throw lastError;
}

// Common Safety settings to reduce false positive refusals
const safetySettings = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
];

/**
 * The "Director" AI: Splits the story into distinct scenes with visual descriptions AND narration.
 * It also determines the best Visual Style for the content.
 */
export const planStoryScenes = async (
  prompt: string, 
  count: number, 
  referenceImageBase64?: string
): Promise<StoryPlan> => {
  return withRetry(async () => {
    const systemInstruction = `
      You are an expert film director and visual artist. 
      Your goal is to break down a user's video concept into exactly ${count} distinct, sequential scenes.

      FIRST, determine a "visual_style" that perfectly fits the content. 
      - If it's a math problem, choose "Clean, minimalist educational blackboard style with white chalk diagrams".
      - If it's a nature doc, choose "Cinematic photorealism with 4k detail".
      - If it's a story, choose a style that fits the genre (e.g. Noir, Cyberpunk, Watercolor).
      
      THEN, for each scene, provide:
      1. visual_description: A detailed description of what the camera sees. Focus on angles, lighting, and action.
      2. narration_script: A short, compelling voiceover line.
      
      ${referenceImageBase64 ? "A reference image has been provided. Use visual details from this image in your descriptions." : ""}
    `;

    const contents = [];
    if (referenceImageBase64) {
      const base64Data = referenceImageBase64.split(',')[1] || referenceImageBase64;
      contents.push({
        inlineData: {
          mimeType: "image/png",
          data: base64Data
        }
      });
    }
    contents.push({ text: prompt });

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ parts: contents }],
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        safetySettings,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            visual_style: { 
              type: Type.STRING, 
              description: "The overall artistic style for the video (e.g., 'Photorealistic', 'Blackboard Diagram', 'Watercolor')."
            },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  visual_description: { type: Type.STRING },
                  narration_script: { type: Type.STRING }
                },
                required: ["visual_description", "narration_script"]
              }
            }
          },
          required: ["visual_style", "scenes"]
        },
      },
    });

    const jsonText = response.text;
    if (!jsonText) throw new Error("No plan generated");

    const plan = JSON.parse(jsonText) as StoryPlan;
    // Ensure we respect the count requested
    plan.scenes = plan.scenes.slice(0, count);
    return plan;
  });
};

/**
 * The "Narrator" AI: Generates speech audio for a given text.
 */
export const generateSpeech = async (text: string): Promise<string> => {
  return withRetry(async () => {
    const safeText = text.trim().slice(0, 500);
    if (!safeText) return ""; 

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: safeText }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' }, 
          },
        },
      },
    });

    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audioData) {
        console.warn("Speech generation returned no audio data.");
        throw new Error("No audio data returned");
    }

    return audioData; 
  }, 5, 2000); 
};

/**
 * The "Artist" AI: Generates a single image based on a scene description AND the global style.
 */
export const generateSceneImage = async (
  sceneDescription: string, 
  contextPrompt: string,
  visualStyle: string,
  quality: Quality,
  aspectRatio: AspectRatio
): Promise<string> => {
  return withRetry(async () => {
    
    const qualitySuffix = quality === 'high' 
      ? " Highly detailed, 8k resolution, masterpiece, sharp focus." 
      : "";

    let apiAspectRatio = aspectRatio;
    let promptAspectRatioInstruction = "";
    
    if (aspectRatio === '21:9') {
        apiAspectRatio = '16:9'; 
        promptAspectRatioInstruction = " Ultra-wide 21:9 cinematic aspect ratio.";
    }

    const fullPrompt = `
      Overall Art Style: ${visualStyle}
      Context: ${contextPrompt}
      Scene Action: ${sceneDescription}
      ${qualitySuffix}
      ${promptAspectRatioInstruction}
      IMPORTANT: Ensure the image is a clean, cinematic shot. Do NOT include any video player controls, UI elements, play buttons, timelines, text overlays, or watermarks.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: [{
        parts: [{ text: fullPrompt }]
      }],
      config: {
        imageConfig: {
            aspectRatio: apiAspectRatio as any
        },
        safetySettings,
      }
    });

    const candidate = response.candidates?.[0];
    
    if (candidate?.finishReason === 'SAFETY') {
        throw new Error("Generation blocked by safety filters.");
    }
    
    if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
         throw new Error(`Generation failed with reason: ${candidate.finishReason}`);
    }

    const parts = candidate?.content?.parts;
    let textFallback = "";

    if (parts) {
      for (const part of parts) {
        if (part.inlineData && part.inlineData.data) {
          return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
        if (part.text) {
          textFallback += part.text;
        }
      }
    }

    if (textFallback) {
      throw new Error(`Generation Blocked: ${textFallback.slice(0, 100)}...`);
    }

    throw new Error("No image data found in response.");
  });
};