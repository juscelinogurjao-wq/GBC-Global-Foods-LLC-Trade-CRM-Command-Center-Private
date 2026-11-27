export const GEMINI_EXTRACTION_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

export function getErrorStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.code === 'number') return record.code;

  const msg = typeof record.message === 'string' ? record.message : '';
  if (msg.includes('"code":503') || msg.includes('503') || msg.includes('UNAVAILABLE')) return 503;
  if (msg.includes('"code":429') || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('"code":404') || msg.includes('NOT_FOUND') || msg.includes('not found for API version')) return 404;
  if (msg.includes('"code":403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('"code":400') || msg.includes('API_KEY_INVALID')) return 400;
  return undefined;
}

export function isModelUnavailableError(err: unknown): boolean {
  const code = getErrorStatusCode(err);
  if (code === 404) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /not_found|is not found|not supported for generatecontent/i.test(msg);
}

export function isTransientGeminiError(err: unknown): boolean {
  const code = getErrorStatusCode(err);
  if (code === 503 || code === 429 || code === 500 || code === 502 || code === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /high demand|unavailable|temporar|overloaded|timeout|econnreset|etimedout/i.test(msg);
}

export function formatGeminiUserError(err: unknown): { httpStatus: number; message: string } {
  const code = getErrorStatusCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Erro desconhecido.');

  if (code === 503 || /high demand|unavailable/i.test(rawMessage)) {
    return {
      httpStatus: 503,
      message:
        'O serviço Gemini está passando por um pico temporário de demanda (503). Tentamos automaticamente com retentativa e modelo alternativo, mas a instabilidade persiste. Aguarde alguns segundos e tente novamente.',
    };
  }

  if (code === 429 || /resource_exhausted/i.test(rawMessage)) {
    return {
      httpStatus: 429,
      message:
        'Limite de requisições da API Gemini atingido (429). Aguarde alguns instantes ou verifique sua cota/chave em Settings > Secrets.',
    };
  }

  if (code === 404 || /not_found|is not found/i.test(rawMessage)) {
    return {
      httpStatus: 502,
      message:
        'O modelo Gemini solicitado não está disponível para esta versão da API ou formato de arquivo. Tente novamente ou envie outro formato.',
    };
  }

  if (code === 403 || code === 400) {
    return {
      httpStatus: code,
      message:
        'Chave da API Gemini inválida ou sem permissão. Verifique a configuração de GEMINI_API_KEY em Settings > Secrets.',
    };
  }

  return {
    httpStatus: 500,
    message: `Falha na análise via Gemini: ${rawMessage}`,
  };
}

export async function withGeminiRetryAndFallback<T>(
  runner: (model: string) => Promise<T>,
  options?: {
    models?: readonly string[];
    attemptsPerModel?: number;
    baseDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
  }
): Promise<{ result: T; modelUsed: string }> {
  const models = options?.models ?? GEMINI_EXTRACTION_MODELS;
  const attemptsPerModel = options?.attemptsPerModel ?? 2;
  const baseDelayMs = options?.baseDelayMs ?? 700;
  const sleepFn = options?.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));

  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 1; attempt <= attemptsPerModel; attempt++) {
      try {
        const result = await runner(model);
        return { result, modelUsed: model };
      } catch (err) {
        lastError = err;
        if (isModelUnavailableError(err)) {
          break;
        }
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        const isLastAttemptForModel = attempt === attemptsPerModel;
        if (!isLastAttemptForModel) {
          const jitter = Math.floor(Math.random() * 200);
          await sleepFn(baseDelayMs * attempt + jitter);
        }
      }
    }
  }

  throw lastError;
}
