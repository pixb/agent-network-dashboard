import type { Metadata } from 'next';
import { TokenUsageView } from './TokenUsageView';

export const metadata: Metadata = {
  title: 'Token 盘点 · ANet Dashboard',
  description: '全网 LLM Token 用量趋势、30 天热力墙与模型/部门/节点排行',
};

export default function TokenUsagePage() {
  return <TokenUsageView />;
}
