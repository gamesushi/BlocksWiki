/**
 * 通用模板详情卡（菜谱、地点等；美妆单品用更细的 ProductCard）。
 * 按模板定义逐个字段展示：标题、分类路径（可点进浏览页）、字段表、列表型字段、标签。
 * 同步服务端组件（可用 useTranslations）。
 */
import Link from '@/i18n/navigation';
import { useTranslations } from 'next-intl';
import type { TemplateDef } from '@/lib/types';

/** 这些字段在卡片顶部/底部单独展示，不进字段表 */
const SPECIAL = new Set(['categoryPath', 'tags']);

export function TemplateCard({
  template,
  attrs,
  imageUrl,
}: {
  template: TemplateDef;
  attrs: Record<string, unknown>;
  imageUrl?: string | null;
}) {
  const t = useTranslations(`Template.${template.key}`);
  const label = (k: string) => (t.has(`fields.${k}`) ? t(`fields.${k}`) : k);
  const opt = (k: string, v: string) => (t.has(`options.${k}.${v}`) ? t(`options.${k}.${v}`) : v);
  const browse = (params: Record<string, string>) => `/browse/${template.key}?${new URLSearchParams(params)}`;

  const title = template.titleFields.map((k) => attrs[k]).filter((v) => typeof v === 'string' && v).join(' ');
  const path = Array.isArray(attrs.categoryPath) ? (attrs.categoryPath as string[]) : [];
  const tags = Array.isArray(attrs.tags) ? (attrs.tags as string[]) : [];
  const fields = template.fields.filter(
    (f) => !f.readonly && !SPECIAL.has(f.key) && !template.titleFields.includes(f.key)
  );
  const scalar = fields.filter((f) => f.type !== 'tags' && f.type !== 'longtext');
  const long = fields.filter((f) => f.type === 'longtext');
  const lists = fields.filter((f) => f.type === 'tags');
  const has = (v: unknown) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0);

  return (
    <div className="bw-card mb-6 overflow-hidden border border-base-300 !p-0">
      {imageUrl && (
        <div className="bw-plate-0 flex items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- 用户上传或外链图片 */}
          <img src={imageUrl} alt={title} className="max-h-96 w-full object-cover" loading="lazy" />
        </div>
      )}
      <div className="space-y-4 p-5 sm:p-6">
        {path.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {path.map((seg, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                {i > 0 && <span className="text-base-content/25">›</span>}
                <Link
                  href={browse({ category: path.slice(0, i + 1).join('/') })}
                  className={i === path.length - 1 ? 'bw-tag font-medium' : 'text-base-content/60 hover:text-base-content'}
                >
                  {seg}
                </Link>
              </span>
            ))}
          </div>
        )}
        {title && <h2 className="bw-heading text-xl leading-snug text-base-content sm:text-2xl">{title}</h2>}

        {scalar.some((f) => has(attrs[f.key])) && (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {scalar
              .filter((f) => has(attrs[f.key]))
              .map((f) => {
                const v = attrs[f.key];
                const text =
                  f.type === 'enum'
                    ? opt(f.key, String(v))
                    : f.type === 'multi'
                      ? (v as string[]).map((x) => opt(f.key, x)).join(' / ')
                      : String(v);
                return (
                  <div key={f.key} className="flex gap-3 border-b border-base-300/70 pb-2">
                    <dt className="w-20 shrink-0 text-base-content/50">{label(f.key)}</dt>
                    <dd className="min-w-0 flex-1 text-base-content">
                      {f.type === 'url' ? (
                        <a href={text} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                          {t('openLink')} ↗
                        </a>
                      ) : (
                        text
                      )}
                    </dd>
                  </div>
                );
              })}
          </dl>
        )}

        {lists
          .filter((f) => has(attrs[f.key]))
          .map((f) => (
            <section key={f.key}>
              <h3 className="bw-sep mb-2">{label(f.key)}</h3>
              <ul className="grid gap-1 text-sm text-base-content sm:grid-cols-2">
                {(attrs[f.key] as string[]).map((item, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-base-content/30">·</span>
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}

        {long
          .filter((f) => has(attrs[f.key]))
          .map((f) => (
            <section key={f.key}>
              <h3 className="bw-sep mb-1">{label(f.key)}</h3>
              <p className="whitespace-pre-line text-sm text-base-content/85">{String(attrs[f.key])}</p>
            </section>
          ))}

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <Link
                key={tag}
                href={`/search?q=${encodeURIComponent(tag)}`}
                className="bw-badge py-0.5 text-[11px]"
              >
                {tag}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
