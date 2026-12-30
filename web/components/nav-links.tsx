'use client';

/**
 * 顶栏主导航。按当前路径给对应项加 aria-current，样式由 .bw-nav-link 按主题决定
 * （柜台：浅玫瑰底块；Are.na：下划线）。
 */
import Link, { usePathname } from '@/i18n/navigation';

export function NavLinks({ items }: { items: { href: string; label: string; also?: string[] }[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((it) => {
        const active = [it.href, ...(it.also ?? [])].some((h) => pathname === h || pathname.startsWith(h + '/'));
        return (
          <Link key={it.href} href={it.href} className="bw-nav-link" aria-current={active ? 'page' : undefined}>
            {it.label}
          </Link>
        );
      })}
    </>
  );
}
