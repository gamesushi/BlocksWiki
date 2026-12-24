/**
 * 发布页。服务端取模板定义，交给客户端表单（?template=beauty 时默认选中该模板）。
 */
import { getTemplates } from '@/app/actions/templates';
import { PublishForm } from '@/components/publish-form';

export default async function PublishPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; section?: string }>;
}) {
  const [{ template, section }, templates] = await Promise.all([searchParams, getTemplates()]);
  return <PublishForm templates={templates} initialTemplate={template} initialSection={section} />;
}
