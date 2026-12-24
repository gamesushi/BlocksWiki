import type { Core } from '@strapi/strapi';

const allowedMediaTypes = [
  'image/*',
  'video/*',
  'audio/*',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.*',
  'text/plain',
  'text/csv',
];

const deniedExecutableTypes = [
  'application/vnd.microsoft.portable-executable',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-executable',
  'application/x-dosexec',
  'application/x-sh',
  'text/x-shellscript',
  'application/x-mach-binary',
];

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
  'users-permissions': {
    config: {
      // access token 短命（10 分钟）+ refresh token 长命。前端必须实现续期，
      // 否则用户登录十分钟后会被静默登出（见 web/lib/session-token.ts 的说明）。
      jwtManagement: 'refresh',
      sessions: {
        httpOnly: true,
      },
      /**
       * 登录/忘记密码等认证路由的限流。
       *
       * users-permissions **自带**这个限流（默认 5 次 / 5 分钟，键是
       * `identifier:路径:IP`），不是没有 —— 一开始只试了 6 次就断言"无限流"是错的，
       * 试探次数不够而已。这里把参数显式写出来，一是让阈值可见可调，
       * 二是避免下一个人重复我的误判、再去造一个平行的限流器。
       *
       * 已知局限：用户名（非邮箱）登录时 key 里的 identifier 段会退化，
       * 实际接近按 IP 计数 —— 同一出口 IP 下的用户会互相影响。
       * 真要按账号精确限流，得在网关层或用 Redis 自己做。
       */
      ratelimit: {
        enabled: true,
        interval: { min: env.int('LOGIN_RATELIMIT_WINDOW_MIN', 5) },
        max: env.int('LOGIN_RATELIMIT_MAX', 5),
      },
    },
  },
  email: {
    config: {
      /**
       * 忘记密码 / 邮箱验证都要发信。没有 provider 的话这些功能是"接口在、邮件发不出去"，
       * 等于没有 —— 用户忘了密码就永久丢账号。
       *
       * SMTP_HOST 没配时走 `streamTransport`：nodemailer 把邮件缓存在内存里就算发完，
       * **既不外发也不打日志**。也就是说本地不配 SMTP 的话，「忘记密码」会一路返回成功
       * 但用户永远收不到信 —— 这种静默失败正是最难查的，所以 bootstrap 会在启动时
       * 打一条明确的告警（见 src/index.ts）。本地要跑通完整闭环，两个办法：
       * 配一个本地收件器（如 Mailpit，SMTP_HOST=localhost SMTP_PORT=1025），
       * 或直接从库里读 up_users.reset_password_token。
       */
      provider: 'nodemailer',
      providerOptions: env('SMTP_HOST')
        ? {
            host: env('SMTP_HOST'),
            port: env.int('SMTP_PORT', 587),
            secure: env.bool('SMTP_SECURE', false),
            auth: env('SMTP_USER')
              ? { user: env('SMTP_USER'), pass: env('SMTP_PASSWORD') }
              : undefined,
          }
        : { streamTransport: true, newline: 'unix', buffer: true },
      settings: {
        defaultFrom: env('EMAIL_FROM', 'noreply@blockswiki.local'),
        defaultReplyTo: env('EMAIL_REPLY_TO', env('EMAIL_FROM', 'noreply@blockswiki.local')),
      },
    },
  },
  upload: {
    config: {
      // Cloudflare R2 as the public image host.
      // Requires `@triptech/strapi-provider-upload-r2` installed and the
      // R2_* env vars set. When they are unset, Strapi keeps using local disk.
      provider: '@triptech/strapi-provider-upload-r2',
      providerOptions: {
        accountId: env('R2_ACCOUNT_ID'),
        accessKeyId: env('R2_ACCESS_KEY_ID'),
        secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
        bucket: env('R2_BUCKET'),
        region: env('R2_REGION', 'auto'),
        publicUrl: env('R2_PUBLIC_URL'),
        folder: env('R2_FOLDER', ''),
      },
      actionOptions: {
        upload: {},
        uploadStream: {},
        delete: {},
      },
      security: {
        allowedTypes: allowedMediaTypes,
        deniedTypes: deniedExecutableTypes,
      },
    },
  },
});

export default config;
