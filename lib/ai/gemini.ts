// 서버 전용: 모든 AI 라우트가 쓰는 Gemini 모델 이름.
// 무료 티어 지원 모델 중 선택. 문제가 생기면 Vercel 환경 변수 GEMINI_MODEL로 코드 수정 없이 교체 가능
// (예: gemini-3.8-flash). gemini-2.5-flash는 2026-12-01부터 지원 종료되어 3.5-flash-lite로 우회 연결됨.
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
