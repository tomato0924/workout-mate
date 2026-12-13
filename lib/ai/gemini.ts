// 서버 전용: 모든 AI 라우트가 쓰는 Gemini 모델과 호출 헬퍼.
// gemini-2.5-flash는 2026-12-01부터 지원 종료되어 3.5-flash-lite로 우회 연결됨 → 무료 티어 최신 모델로 교체.
import {
    GoogleGenerativeAI,
    type GenerateContentRequest,
    type GenerateContentResult,
    type GenerateContentStreamResult,
    type Part,
} from '@google/generative-ai';

// 기본 모델. Vercel 환경 변수 GEMINI_MODEL로 코드 수정 없이 교체 가능 (예: gemini-3.8-flash)
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';

// 무료 티어 모델은 수요가 몰리면 503(과부하)·429(한도 초과)를 돌려줌 → 순서대로 다른 무료 모델로 대체
const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash'];
export const GEMINI_MODEL_CHAIN = Array.from(new Set([GEMINI_MODEL, ...FALLBACK_MODELS]));

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

type ContentInput = GenerateContentRequest | string | Array<string | Part>;

function isRetryable(error: unknown): boolean {
    const status = (error as { status?: number })?.status;
    if (status === 429 || status === 500 || status === 503 || status === 504) return true;
    // 모델이 사라졌거나 접근 불가(404)일 때도 다음 모델로
    if (status === 404) return true;
    const msg = error instanceof Error ? error.message : String(error);
    return /\b(429|500|503|504)\b|overloaded|high demand|unavailable/i.test(msg);
}

async function withFallback<T>(call: (modelName: string) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (const modelName of GEMINI_MODEL_CHAIN) {
        try {
            return await call(modelName);
        } catch (error) {
            lastError = error;
            if (!isRetryable(error)) throw error;
            console.warn(`[gemini] ${modelName} 호출 실패, 다음 모델로 재시도:`, (error as Error)?.message);
        }
    }
    throw lastError;
}

export function generateContent(input: ContentInput): Promise<GenerateContentResult> {
    return withFallback((m) => genAI.getGenerativeModel({ model: m }).generateContent(input));
}

// 스트리밍: 요청 시작 단계의 실패만 대체 모델로 재시도 (스트림 도중 오류는 그대로 전달)
export function generateContentStream(input: ContentInput): Promise<GenerateContentStreamResult> {
    return withFallback((m) => genAI.getGenerativeModel({ model: m }).generateContentStream(input));
}
