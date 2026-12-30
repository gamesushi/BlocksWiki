/**
 * 用户头像。无头像时用用户名首字符 + 由用户名派生的稳定色块兜底
 * （同一个人在全站永远是同一个颜色，比统一灰块更容易在信息流里认人）。
 * 纯展示组件，服务端/客户端都能渲染。
 */
const PALETTE = [
  'oklch(72% 0.13 25)',
  'oklch(74% 0.13 60)',
  'oklch(76% 0.12 100)',
  'oklch(72% 0.12 150)',
  'oklch(70% 0.12 195)',
  'oklch(68% 0.13 250)',
  'oklch(68% 0.14 300)',
  'oklch(70% 0.13 340)',
];

function colorFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function Avatar({
  username,
  avatarUrl,
  size = 24,
  className = '',
}: {
  username: string;
  avatarUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size } as const;

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={username}
        style={style}
        className={`shrink-0 rounded-full object-cover ring-1 ring-base-300/60 ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={username}
      style={{ ...style, backgroundColor: colorFor(username), fontSize: Math.max(9, size * 0.44) }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold uppercase leading-none text-white/95 ${className}`}
    >
      {username.slice(0, 1)}
    </span>
  );
}
