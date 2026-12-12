'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ActionIcon, Alert, Anchor, Button, Code, CopyButton, Group, List, Modal, Stack, Text, ThemeIcon, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconCopy, IconKey } from '@tabler/icons-react';
import classes from './PickleConnectButton.module.css';

const KEY_LABEL = '피클';

/** 피클에 보낼 첫 연결 메시지 */
function buildConnectPrompt(mcpUrl: string, rawKey: string) {
    return [
        'Workout Mate(운동 메이트) 앱의 MCP 서버에 연결해 줘.',
        `- 주소: ${mcpUrl}`,
        `- 인증 헤더: Authorization: Bearer ${rawKey}`,
        '이 연결 정보를 기억해 두고, 앞으로 내가 운동 기록·크루·대회·공지 이야기를 하면 이 MCP를 써 줘.',
        '연결되면 이번 주 내 운동 요약을 보여 줘.',
    ].join('\n');
}

const EXAMPLES = [
    '이번 주 내 운동 요약 알려줘',
    '어제 한강에서 10km 52분 뛰었어. 기록 남겨줘',
    '우리 크루 이번 달 러닝 순위 보여줘',
    '크루원 최근 기록에 👏 응원 남겨줘',
    '내년 봄 하프 마라톤 대회 찾아줘',
];

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
    return (
        <Group align="flex-start" wrap="nowrap" gap="sm">
            <ThemeIcon radius="xl" size={26} color="green" variant="light" style={{ flexShrink: 0 }}>
                <Text size="sm" fw={700}>{n}</Text>
            </ThemeIcon>
            <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
                <Text fw={700} size="sm">{title}</Text>
                {children}
            </Stack>
        </Group>
    );
}

/** 대시보드 우측 상단: 피클(AI 에이전트)로 대화하며 앱을 쓰는 방법 안내 */
export function PickleConnectButton() {
    const [opened, setOpened] = useState(false);
    const [loading, setLoading] = useState(false);
    const [rawKey, setRawKey] = useState<string | null>(null);

    const mcpUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : '/api/mcp';

    const close = () => {
        setOpened(false);
        // 키 원문은 한 번만 보여 준다
        setRawKey(null);
    };

    const issueKey = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/mcp-keys', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ label: KEY_LABEL }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setRawKey(data.rawKey);
        } catch (e: any) {
            notifications.show({ title: '오류', message: e.message || '연결 키를 발급하지 못했습니다.', color: 'red' });
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <Button
                radius="xl"
                size="sm"
                variant="gradient"
                gradient={{ from: '#16a34a', to: '#65a30d', deg: 120 }}
                leftSection={<span aria-hidden style={{ fontSize: 16, lineHeight: 1 }}>🔗</span>}
                className={classes.button}
                onClick={() => setOpened(true)}
            >
                피클 연결
            </Button>

            <Modal opened={opened} onClose={close} title={<Text fw={700}>피클로 대화하며 운동 메이트 쓰기</Text>} centered size="lg">
                <Stack gap="lg">
                    <Text size="sm" c="dimmed">
                        AI 비서 앱 &quot;피클&quot;에 운동 메이트를 한 번 연결해 두면, 앱을 열지 않고 말로 운동 기록을 남기고
                        크루 순위·대회 일정·공지를 물어볼 수 있어요.
                    </Text>

                    <Step n={1} title="피클 전용 연결 키 발급">
                        {!rawKey ? (
                            <>
                                <Text size="sm">
                                    연결 키가 있으면 피클이 내 이름으로 기록을 조회하고 작성할 수 있어요. 다른 사람에게 보여 주지 마세요.
                                </Text>
                                <Button variant="light" color="green" leftSection={<IconKey size={18} />} onClick={issueKey} loading={loading}>
                                    피클용 연결 키 발급
                                </Button>
                            </>
                        ) : (
                            <Alert color="yellow" p="xs">
                                <Text size="sm">발급됐어요. 이 창을 닫으면 키를 다시 볼 수 없으니 아래 메시지를 지금 복사해 주세요.</Text>
                            </Alert>
                        )}
                    </Step>

                    <Step n={2} title="피클에 연결 메시지 보내기">
                        <Text size="sm">아래 메시지를 복사해서 피클 대화창에 그대로 보내세요.</Text>
                        {rawKey ? (
                            <Group gap="xs" wrap="nowrap" align="flex-start">
                                <Code block style={{ flex: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
                                    {buildConnectPrompt(mcpUrl, rawKey)}
                                </Code>
                                <CopyButton value={buildConnectPrompt(mcpUrl, rawKey)}>
                                    {({ copied, copy }) => (
                                        <Tooltip label={copied ? '복사됨' : '메시지 복사'}>
                                            <ActionIcon variant="light" color={copied ? 'teal' : 'gray'} onClick={copy} aria-label="연결 메시지 복사">
                                                {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
                                            </ActionIcon>
                                        </Tooltip>
                                    )}
                                </CopyButton>
                            </Group>
                        ) : (
                            <Text size="xs" c="dimmed">1단계에서 키를 발급하면 연결 메시지가 여기에 만들어져요.</Text>
                        )}
                        <Text size="xs" c="dimmed">
                            피클이 이번 주 운동 요약을 보여 주면 연결 성공이에요. 다음부터는 키 없이 그냥 물어보면 돼요.
                        </Text>
                    </Step>

                    <Step n={3} title="이렇게 말해 보세요">
                        <List size="sm" spacing={4}>
                            {EXAMPLES.map(e => <List.Item key={e}>&quot;{e}&quot;</List.Item>)}
                        </List>
                    </Step>

                    <Text size="xs" c="dimmed">
                        피클이 키를 다시 물어보면 새 키를 발급해 같은 방법으로 연결하세요. 연결을 끊으려면{' '}
                        <Anchor component={Link} href="/dashboard/profile" size="xs" onClick={close}>
                            내 정보 &gt; AI 비서 연결
                        </Anchor>
                        에서 &quot;{KEY_LABEL}&quot; 키를 폐기하면 돼요. 연결 키는 최대 3개까지 발급할 수 있어요.
                    </Text>

                    <Button onClick={close} variant="default">닫기</Button>
                </Stack>
            </Modal>
        </>
    );
}
