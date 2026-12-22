import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  callGeminiAPI,
  getGeminiApiKey,
  saveGeminiApiKey,
  hasGeminiApiKey,
  GEMINI_MODELS
} from '../utils/gemini';

describe('Gemini API Integration & Network Resilience', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('manages Gemini API key in localStorage safely without hardcoded fallback keys', () => {
    expect(hasGeminiApiKey()).toBe(false);
    expect(getGeminiApiKey()).toBe('');

    saveGeminiApiKey('test-key-12345');
    expect(getGeminiApiKey()).toBe('test-key-12345');
    expect(hasGeminiApiKey()).toBe(true);

    saveGeminiApiKey('');
    expect(hasGeminiApiKey()).toBe(false);
    expect(getGeminiApiKey()).toBe('');
  });

  it('rejects with a clear Hebrew error when no API key is configured', async () => {
    await expect(callGeminiAPI('בדיקה')).rejects.toThrow(/מפתח API של Gemini אינו מוגדר/);
  });

  it('successfully returns text on 200 OK and sends API key via header only (not URL)', async () => {
    saveGeminiApiKey('secret-user-key-999');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: 'תשובת בינה מלאכותית מפורטת' }]
            }
          }
        ]
      })
    });

    const reply = await callGeminiAPI('בדיקת שאלה פיננסית');
    expect(reply).toBe('תשובת בינה מלאכותית מפורטת');
    expect(global.fetch).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = global.fetch.mock.calls[0];
    expect(calledUrl).toContain(GEMINI_MODELS[0]);
    expect(calledUrl).not.toContain('secret-user-key-999');
    expect(calledUrl).not.toContain('?key=');
    expect(calledInit.headers['x-goog-api-key']).toBe('secret-user-key-999');
  });

  it('filters out thought parts when model returns reasoning chunks', async () => {
    saveGeminiApiKey('test-key');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'חשיבה פנימית...' },
                { text: 'תשובה סופית בלבד' }
              ]
            }
          }
        ]
      })
    });

    const reply = await callGeminiAPI('בדיקה');
    expect(reply).toBe('תשובה סופית בלבד');
  });

  it('throws friendly Hebrew error on 400/401/403 without endless retries', async () => {
    saveGeminiApiKey('invalid-key');
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        error: { message: 'API key not valid. Please pass a valid API key.' }
      })
    });

    await expect(callGeminiAPI('בדיקה')).rejects.toThrow(/שגיאת Gemini API \(400 Bad Request\)/i);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ error: { message: 'Unauthorized' } })
    });
    await expect(callGeminiAPI('בדיקה')).rejects.toThrow(/שגיאת Gemini API \(401 Unauthorized\)/i);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('handles safety-blocked responses clearly instead of burning retries', async () => {
    saveGeminiApiKey('test-key');
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }]
      })
    });

    await expect(callGeminiAPI('בדיקה')).rejects.toThrow(/התשובה נחסמה.*SAFETY/);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('handles 429 Quota Exceeded by attempting fallback models', async () => {
    saveGeminiApiKey('test-key');
    let callCount = 0;
    global.fetch = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({
          ok: false,
          status: 429,
          statusText: 'Too Many Requests',
          json: async () => ({ error: { message: 'Quota exceeded' } })
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'תשובה ממודל חלופי' }] } }]
        })
      });
    });

    const reply = await callGeminiAPI('בדיקה');
    expect(reply).toBe('תשובה ממודל חלופי');
    expect(callCount).toBe(2);
  });

  it('defaults to gemini-4-neon and fails over to free-tier fallback on tier-restricted 403', async () => {
    expect(GEMINI_MODELS[0]).toBe('gemini-4-neon');
    expect(GEMINI_MODELS).toContain('gemini-helium');

    saveGeminiApiKey('free-tier-key');
    let calls = [];
    global.fetch = vi.fn().mockImplementation((url) => {
      calls.push(url);
      if (calls.length === 1) {
        return Promise.resolve({
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          json: async () => ({
            error: { message: 'Model gemini-4-neon is not available on the free tier. Enable billing to access paid tier.' }
          })
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'תשובה מ-Gemini Helium' }] } }]
        })
      });
    });

    const reply = await callGeminiAPI('בדיקת מעבר אוטומטי');
    expect(reply).toBe('תשובה מ-Gemini Helium');
    expect(calls[0]).toContain('gemini-4-neon');
    expect(calls[1]).toContain('gemini-helium');
  });

  it('handles complete network disconnection cleanly', async () => {
    saveGeminiApiKey('test-key');
    global.fetch = vi.fn().mockRejectedValue(new Error('Network disconnected'));

    await expect(callGeminiAPI('בדיקה')).rejects.toThrow(/שגיאת תקשורת רשת|שגיאה בתקשורת/);
  });
});
