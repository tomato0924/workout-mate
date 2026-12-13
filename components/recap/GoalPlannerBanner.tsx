'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { UnstyledButton } from '@mantine/core';
import { getRecapYear, isRecapSeason } from '@/lib/recap/compute';

/** 연말 특집 2탄: 12월~1월에 대시보드에 노출되는 'AI와 내년 목표 세우기' 배너 */
export function GoalPlannerBanner() {
    // 서버(UTC)와 브라우저(KST)의 날짜가 다를 수 있어 마운트 후 판단
    const [nextYear, setNextYear] = useState<number | null>(null);
    useEffect(() => {
        if (isRecapSeason()) setNextYear(getRecapYear() + 1);
    }, []);

    if (nextYear === null) return null;

    return (
        <UnstyledButton
            component={Link}
            href="/dashboard/goal-planner"
            style={{
                display: 'block',
                borderRadius: 16,
                padding: '14px 20px',
                color: 'white',
                background: 'linear-gradient(120deg, #0f766e 0%, #2563eb 60%, #7c3aed 100%)',
                boxShadow: '0 8px 24px rgba(37,99,235,0.22)',
            }}
        >
            <div style={{ fontSize: 13, opacity: 0.85 }}>🎯 연말 특집 2탄</div>
            <div style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>AI 코치와 {nextYear}년 운동 목표 세우기 →</div>
        </UnstyledButton>
    );
}
