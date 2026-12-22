export const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite'
];

const MODEL_LABELS = {
  'gemini-2.5-flash': 'Gemini 2.5 Flash',
  'gemini-2.0-flash': 'Gemini 2.0 Flash',
  'gemini-2.0-flash-lite': 'Gemini 2.0 Flash Lite'
};

let lastUsedModel = GEMINI_MODELS[0];

export function getLastUsedGeminiModel() {
  return lastUsedModel;
}

export function getActiveGeminiModelLabel() {
  return MODEL_LABELS[lastUsedModel] || lastUsedModel;
}

export function getGeminiApiKey() {
  try {
    const localKey = localStorage.getItem('gemini_api_key');
    if (localKey && localKey.trim()) return localKey.trim();
  } catch (e) {}
  const envKey = import.meta?.env?.VITE_GEMINI_API_KEY;
  if (envKey && envKey.trim()) return envKey.trim();
  return '';
}

export function saveGeminiApiKey(key) {
  try {
    if (key && key.trim()) {
      localStorage.setItem('gemini_api_key', key.trim());
    } else {
      localStorage.removeItem('gemini_api_key');
    }
  } catch (e) {}
}

export function hasGeminiApiKey() {
  return Boolean(getGeminiApiKey());
}

/**
 * Calls the Gemini generateContent API.
 * Supports either a single string prompt or a multi-turn `contents` array.
 */
export async function callGeminiAPI(userPromptOrContents, systemInstruction = "", options = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error("אין חיבור פעיל לאינטרנט. אנא בדוק את החיבור ונסה שוב.");
  }

  const activeKey = getGeminiApiKey();
  if (!activeKey) {
    throw new Error("מפתח API של Gemini אינו מוגדר. לחץ על \"הגדרת מפתח API\" כדי להזין מפתח אישי מ-Google AI Studio.");
  }

  const contents = Array.isArray(userPromptOrContents)
    ? userPromptOrContents
    : [{ role: 'user', parts: [{ text: String(userPromptOrContents) }] }];

  const payload = { contents };

  if (systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction }]
    };
  }

  const timeoutMs = options.timeoutMs || 30000;
  let lastError = null;

  for (const model of GEMINI_MODELS) {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': activeKey
          },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {})
        });

        if (response.ok) {
          const result = await response.json();
          const candidate = result.candidates?.[0];
          const text = candidate?.content?.parts
            ?.filter(p => !p.thought && p.text)
            .map(p => p.text)
            .join('') || candidate?.content?.parts?.[0]?.text;

          if (text) {
            lastUsedModel = model;
            return text;
          }

          const finishReason = candidate?.finishReason || result.promptFeedback?.blockReason;
          if (finishReason) {
            throw new Error(`התשובה נחסמה או הופסקה על ידי המודל (${finishReason}). נסה לנסח את השאלה מחדש.`);
          }
          lastError = new Error('התקבלה תשובה ריקה מ-Gemini API. אנא נסה שוב.');
          break;
        } else {
          let errorDetails = "";
          try {
            const errJson = await response.json();
            errorDetails = JSON.stringify(errJson, null, 2);
          } catch (parseErr) {
            errorDetails = await response.text();
          }

          console.error(
            `Gemini API [${model}] HTTP Error [${response.status} ${response.statusText}] (Attempt ${attempt + 1}):\n`,
            errorDetails
          );

          // Unauthorized, invalid key, or bad argument -> stop immediately
          if (response.status === 400 || response.status === 401 || response.status === 403) {
            let userMsg = `שגיאת Gemini API (${response.status} ${response.statusText}).`;
            try {
              const parsed = JSON.parse(errorDetails);
              if (parsed?.error?.message) {
                userMsg += ` פירוט: ${parsed.error.message}`;
              }
            } catch (e) {}
            throw new Error(userMsg);
          }

          // Quota exhausted (429) or model unavailable (404) -> fail over immediately to next model
          if (response.status === 429 || response.status === 404) {
            lastError = new Error(`מודל ${model} אינו זמין כרגע (${response.status}). מעבר למודל חלופי.`);
            break;
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new Error("הבקשה ל-Gemini API חרגה מזמן ההמתנה. אנא נסה שוב.");
        }
        if (
          err.message && (
            err.message.startsWith("שגיאת Gemini API") ||
            err.message.startsWith("אין חיבור פעיל") ||
            err.message.startsWith("מפתח API") ||
            err.message.startsWith("התשובה נחסמה")
          )
        ) {
          throw err;
        }
        if (
          err.name === 'TypeError' ||
          err.message?.includes('network') ||
          err.message?.includes('Network') ||
          err.message?.includes('Failed to fetch')
        ) {
          throw new Error("שגיאת תקשורת רשת עם שרתי Gemini API. אנא בדוק את החיבור לאינטרנט ונסה שוב.");
        }
        lastError = err;
      } finally {
        if (timer) clearTimeout(timer);
      }

      if (attempt === 0) {
        await new Promise(res => setTimeout(res, 300));
      }
    }
  }

  throw lastError || new Error("שגיאה בתקשורת עם Gemini API. אנא בדוק את הקונסול לפרטים נוספים ונסה שוב.");
}
