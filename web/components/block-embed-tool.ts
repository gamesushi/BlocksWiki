'use client';

/**
 * Editor.js 块工具「引用 Block」：在正文里整块嵌入另一个 Block。
 *
 * 和内联的「🔗 Block」链接不同：嵌入的地方显示被引用 Block 的**实时内容**。
 * 被引用的 Block 改了，所有嵌入它的地方都跟着变（只存 blockId，不存内容副本）。
 * 保存时后端会为嵌入建 block→block 边，被引用方的"用在哪里"能看到这里。
 *
 * 存储：{ type: 'blockEmbed', data: { blockId, label } }。label 只是编辑器里的预览文字，
 * 渲染时一律按 blockId 取最新内容。
 */
import type { API, BlockTool, BlockToolConstructorOptions } from '@editorjs/editorjs';
import { searchBlocks } from '@/app/actions/search';

type EmbedData = { blockId?: string; label?: string };
type EmbedConfig = { title: string; placeholder: string; empty: string; change: string };

const DEFAULTS: EmbedConfig = { title: 'Block', placeholder: '…', empty: '—', change: '↺' };

export class BlockEmbedTool implements BlockTool {
  static get toolbox() {
    return {
      title: 'Block',
      icon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 10h8M8 14h5" stroke-linecap="round"/></svg>',
    };
  }

  static get isReadOnlySupported() {
    return true;
  }

  private data: EmbedData;
  private cfg: EmbedConfig;
  private wrapper: HTMLDivElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor({ data, config }: BlockToolConstructorOptions<EmbedData, Partial<EmbedConfig>>) {
    this.data = { blockId: data?.blockId, label: data?.label };
    this.cfg = { ...DEFAULTS, ...(config ?? {}) };
    void (null as unknown as API);
  }

  render(): HTMLElement {
    this.wrapper = document.createElement('div');
    this.wrapper.style.cssText =
      'border:1px dashed var(--color-base-300);border-radius:var(--radius-field,10px);padding:10px 12px;margin:6px 0;font-size:14px;';
    this.draw();
    return this.wrapper;
  }

  private draw() {
    const w = this.wrapper!;
    w.innerHTML = '';
    if (this.data.blockId) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:center;';
      const tag = document.createElement('span');
      tag.textContent = this.cfg.title;
      tag.style.cssText = 'font-size:11px;padding:1px 6px;border-radius:6px;background:var(--bw-tint);color:var(--color-primary);flex:none;';
      const text = document.createElement('span');
      text.textContent = this.data.label || this.data.blockId;
      text.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      const change = document.createElement('button');
      change.type = 'button';
      change.textContent = this.cfg.change;
      change.style.cssText = 'font-size:12px;opacity:.6;cursor:pointer;background:none;border:0;';
      change.onclick = () => {
        this.data = {};
        this.draw();
      };
      row.append(tag, text, change);
      w.append(row);
      return;
    }
    const input = document.createElement('input');
    input.placeholder = this.cfg.placeholder;
    input.style.cssText = 'width:100%;border:0;outline:none;background:transparent;font-size:14px;';
    const list = document.createElement('ul');
    list.style.cssText = 'list-style:none;margin:6px 0 0;padding:0;max-height:220px;overflow:auto;';
    input.addEventListener('input', () => {
      if (this.timer) clearTimeout(this.timer);
      const q = input.value.trim();
      if (!q) {
        list.innerHTML = '';
        return;
      }
      this.timer = setTimeout(async () => {
        const res = await searchBlocks(q, 1);
        list.innerHTML = '';
        if (res.blocks.length === 0) {
          const li = document.createElement('li');
          li.textContent = this.cfg.empty;
          li.style.cssText = 'padding:4px 6px;opacity:.5;font-size:12px;';
          list.append(li);
          return;
        }
        for (const b of res.blocks.slice(0, 12)) {
          const li = document.createElement('li');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = (b.excerpt || b.documentId).slice(0, 80);
          btn.style.cssText = 'display:block;width:100%;text-align:left;padding:5px 6px;border-radius:6px;background:none;border:0;cursor:pointer;font-size:13px;';
          btn.onmouseenter = () => (btn.style.background = 'var(--bw-tint)');
          btn.onmouseleave = () => (btn.style.background = 'none');
          btn.onclick = () => {
            this.data = { blockId: b.documentId, label: (b.excerpt || '').slice(0, 120) };
            this.draw();
          };
          li.append(btn);
          list.append(li);
        }
      }, 250);
    });
    // Editor.js 会拦截回车新建块：输入框里不让回车冒泡
    input.addEventListener('keydown', (e) => e.key === 'Enter' && e.stopPropagation());
    w.append(input, list);
    setTimeout(() => input.focus(), 0);
  }

  save(): EmbedData {
    return { blockId: this.data.blockId, label: this.data.label };
  }

  validate(saved: EmbedData): boolean {
    // 没选中目标的空嵌入不保存
    return !!saved.blockId;
  }
}
