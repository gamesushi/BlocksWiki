/**
 * Tag lifecycles — slug 自生成。
 * 不依赖 Strapi uid 的自动生成（在 required 校验之后才跑，会先报 “slug must be defined”），
 * 这里在 beforeCreate/beforeUpdate 显式把 name slug 化写入 slug，兼容中文标签名。
 */
function slugify(input: string): string {
  const base = String(input ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9一-龥]+/g, '-') // 保留字母/数字/中文
    .replace(/^-+|-+$/g, '')
    .slice(0, 255);
  return base || 'tag';
}

export default {
  beforeCreate(event: any) {
    const { data } = event.params;
    if (data?.name && !data.slug) {
      data.slug = slugify(data.name);
    }
  },
  beforeUpdate(event: any) {
    const { data } = event.params;
    if (data?.name && !data.slug) {
      data.slug = slugify(data.name);
    }
  },
};
