import { redirect } from 'next/navigation';
import { getSession } from '@/app/actions/auth';
import { getWikiPage, getWikiTree } from '@/app/actions/wiki';
import { WikiEditor } from '@/components/wiki-editor';

export const dynamic = 'force-dynamic';

/**
 * 新建 Wiki 页。管理员可建在任意位置；
 * 维护者从自己负责的页面点「新建子页」进来（?parent=<slug>），只能建在那下面。
 */
export default async function NewWikiPage({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string }>;
}) {
  const { parent: parentSlug } = await searchParams;
  const [session, nodes, parentPage] = await Promise.all([
    getSession(),
    getWikiTree(),
    parentSlug ? getWikiPage(parentSlug) : Promise.resolve(null),
  ]);
  const isAdmin = !!session?.me.isAdmin;
  const canMaintainParent = !!parentPage?.viewerCan?.maintain;
  if (!session || (!isAdmin && !canMaintainParent)) redirect('/wiki');

  return (
    <WikiEditor
      mode="new"
      nodes={nodes}
      can={{ edit: true, maintain: true, admin: isAdmin }}
      initial={{
        title: '',
        introText: '',
        published: false,
        parent: parentPage?.documentId ?? null,
        order: 0,
        items: [],
      }}
    />
  );
}
