/**
 * Editor.js 图片上传代理：浏览器 -> Next -> Strapi /api/upload。
 * 目的：JWT 留在 httpOnly cookie 里，前端 JS 永远接触不到 token。
 */
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const STRAPI_URL = process.env.STRAPI_URL ?? 'http://localhost:1337';

export async function POST(req: NextRequest) {
  const jwt = (await cookies()).get('jwt')?.value;
  if (!jwt) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // 体积上限（按 Content-Length 先挡一道，避免把大文件整个读进内存）
  const MAX_BYTES = 10 * 1024 * 1024;
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_BYTES) {
    return NextResponse.json({ error: 'file too large' }, { status: 413 });
  }

  try {
    const form = await req.formData();
    // 只放行图片，其他类型不转发给 Strapi
    for (const value of form.values()) {
      if (value instanceof File && !value.type.startsWith('image/')) {
        return NextResponse.json({ error: 'only images allowed' }, { status: 415 });
      }
    }
    const res = await fetch(`${STRAPI_URL}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt}` },
      body: form,
    });
    // Strapi 出错时可能返回非 JSON，不能直接 res.json() 抛 500
    const payload = await res.json().catch(() => ({ error: 'bad upstream response' }));
    return NextResponse.json(payload, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'upload failed' }, { status: 502 });
  }
}
