// AI 목표 수립 대화: 클라이언트·서버 공용 타입과 제한값
import type { WorkoutType } from '@/types';

export type PlannerMessage = { role: 'user' | 'model'; text: string };

export type PlannerGoal = {
    activity_type: WorkoutType;
    period_type: 'weekly' | 'monthly' | 'yearly';
    target_value: number; // km (수영은 m)
    reason: string;
};

export type PlannerProposal = {
    overall_goal: string;
    goals: PlannerGoal[];
};

export type PlannerResponse = {
    reply: string;
    proposal: PlannerProposal | null;
};

export const PLANNER_MAX_USER_TURNS = 12;
export const PLANNER_MAX_MESSAGE_LENGTH = 500;

export const PERIOD_LABELS: Record<PlannerGoal['period_type'], string> = {
    weekly: '주간',
    monthly: '월간',
    yearly: '연간',
};

export function goalUnit(type: WorkoutType): 'km' | 'm' {
    return type === 'swimming' ? 'm' : 'km';
}
