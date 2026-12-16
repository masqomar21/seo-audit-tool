import type { Metadata } from 'next';
import { ReportPageClient } from '@/components/ReportPageClient';

export const metadata: Metadata = {
  title: 'SEO Audit Report — SEO Audit Tool',
};

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReportPageClient auditId={id} />;
}
