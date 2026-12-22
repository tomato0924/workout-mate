'use client';

import { ActionIcon, Group, Text } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';

/** 연도 이동 컨트롤: < 2026년 > */
export function YearStepper({ value, onChange, min, max }: {
    value: number;
    onChange: (year: number) => void;
    min?: number;
    max?: number;
}) {
    return (
        <Group gap="xs" wrap="nowrap">
            <ActionIcon
                variant="default"
                aria-label="이전 연도"
                disabled={min !== undefined && value <= min}
                onClick={() => onChange(value - 1)}
            >
                <IconChevronLeft size={16} />
            </ActionIcon>
            <Text fw={600} style={{ whiteSpace: 'nowrap' }}>{value}년</Text>
            <ActionIcon
                variant="default"
                aria-label="다음 연도"
                disabled={max !== undefined && value >= max}
                onClick={() => onChange(value + 1)}
            >
                <IconChevronRight size={16} />
            </ActionIcon>
        </Group>
    );
}
