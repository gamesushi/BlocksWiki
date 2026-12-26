'use client';

/**
 * Editor.js 输入端。产出纯净的 OutputData JSON，直接交给 createBlock server action。
 * 依赖: @editorjs/editorjs @editorjs/header @editorjs/list @editorjs/quote @editorjs/image
 * block→block 链接用本地 BlockLinkInlineTool（替代 @editorjs/link）。
 */
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { useTranslations } from 'next-intl';
import type EditorJS from '@editorjs/editorjs';
import { BlockLinkInlineTool, WikiLinkInlineTool } from '@/components/block-link-inline-tool';
import { BlockEmbedTool } from '@/components/block-embed-tool';
import { createBlock, type TemplatePayload } from '@/app/actions/blocks';
import type { EditorJsOutput } from '@/lib/types';

const HOLDER_ID = 'blockwiki-editor';

export type BlockEditorSubmit = (
  output: EditorJsOutput,
  coverImageUrl?: string,
) => Promise<{ ok: boolean; error?: string; documentId?: string }>;

export interface BlockEditorHandle {
  /** 从外部触发表单提交（Editor.js save → onSubmit 回调） */
  submit: () => void;
}

interface BlockEditorProps {
  onPublished?: (documentId: string) => void;
  initialData?: EditorJsOutput;
  onSubmit?: BlockEditorSubmit;
  submitLabel?: string;
  /** 嵌入扩展板等外层容器时隐藏自身边框与提交按钮，由父组件控制 */
  embedded?: boolean;
  /** 编辑模式下回填已有题图 URL */
  initialCoverUrl?: string;
  /** 创建模式下随 Block 一起写入的标签 documentId 列表 */
  tags?: string[];
  /** 创建模式下随 Block 一起写入的模板属性（如美妆单品信息） */
  template?: TemplatePayload;
  /** 提交前的额外校验（如模板必填项），返回错误文案则中止 */
  validate?: () => string | null;
  /** 创建模式下的板块（美妆 / 美食 / 旅游） */
  section?: string;
}

/**
 * Editor.js 输入端，创建与编辑共用。
 * - 无 onSubmit：创建模式，默认调 createBlock。
 * - 传 initialData + onSubmit：编辑模式，载入现有内容，保存走自定义 action。
 */
export const BlockEditor = forwardRef<BlockEditorHandle, BlockEditorProps>(
  function BlockEditor(
    { onPublished, initialData, onSubmit, submitLabel, embedded = false, initialCoverUrl, tags, template, validate, section },
    ref,
  ) {
    const editorRef = useRef<EditorJS | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [coverUrl, setCoverUrl] = useState<string>(initialCoverUrl ?? '');
    const [isPending, startTransition] = useTransition();
    const t = useTranslations('Block');
    const tc = useTranslations('Common');
    const te = useTranslations('Errors');

    const submit = () => {
      setError(null);
      const invalid = validate?.();
      if (invalid) {
        setError(invalid);
        return;
      }
      startTransition(async () => {
        const editor = editorRef.current;
        if (!editor) return;

        const output = (await editor.save()) as EditorJsOutput;
        if (output.blocks.length === 0) {
          setError(te('emptyContent'));
          return;
        }

        if (onSubmit) {
          const result = await onSubmit(output, coverUrl.trim() || undefined);
          if (result.ok) onPublished?.(result.documentId ?? '');
          else setError(result.error ?? te('saveFailedShort'));
          return;
        }

        const hasImage = output.blocks.some((b) => b.type === 'image');
        const result = await createBlock(
          output,
          hasImage ? 'image' : 'text',
          undefined,
          coverUrl.trim() || undefined,
          tags,
          template,
          section,
        );
        if (result.ok) {
          await editor.clear();
          onPublished?.(result.block.documentId);
        } else {
          setError(result.error);
        }
      });
    };

    useImperativeHandle(ref, () => ({ submit }), [submit]);

    useEffect(() => {
      let destroyed = false;

      // Editor.js 只能跑在浏览器，动态 import 避开 SSR
      (async () => {
        const [
          { default: EditorJSClass },
          { default: Header },
          { default: List },
          { default: Quote },
          { default: ImageTool },
        ] = await Promise.all([
          import('@editorjs/editorjs'),
          import('@editorjs/header'),
          import('@editorjs/list'),
          import('@editorjs/quote'),
          import('@editorjs/image'),
        ]);
        if (destroyed) return;

        editorRef.current = new EditorJSClass({
          holder: HOLDER_ID,
          placeholder: t('editorPlaceholder'),
          minHeight: 120,
          // 工具箱里显示的工具名按工具的 toolbox.title 查表；「引用 Block」用本地化名称
          i18n: { messages: { toolNames: { Block: t('embedTool') } } },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 外部（Strapi/Editor.js）数据结构不固定，暂用 any
          ...(initialData ? { data: initialData as any } : {}),
          tools: {
            paragraph: { inlineToolbar: ['blockLink', 'wikiLink', 'bold', 'italic'] },
            header: {
              class: Header,
              config: { levels: [2, 3], defaultLevel: 2 },
              inlineToolbar: ['blockLink', 'wikiLink', 'bold', 'italic'],
            },
            list: { class: List, inlineToolbar: ['blockLink', 'wikiLink', 'bold', 'italic'] },
            quote: { class: Quote, inlineToolbar: ['blockLink', 'wikiLink', 'bold', 'italic'] },
            // 整块引用另一个 Block：显示它的实时内容，对方改了这里跟着变
            blockEmbed: {
              class: BlockEmbedTool,
              config: {
                title: t('embedTool'),
                placeholder: t('embedSearch'),
                empty: t('embedNoMatch'),
                change: t('embedChange'),
              },
            },
            blockLink: {
              // 选中文字 → 弹搜索框 → 选 block → 包成 /block/<id> 链接，
              // 由 reconcile 在保存时自动建 Connection 边并记反链。
              class: BlockLinkInlineTool,
            },
            wikiLink: {
              // 同上，目标是 Wiki 词条 → /wiki/<slug>，
              // 保存时生成 wiki-ref 行，词条页尾会出现「被 N 条内容引用」。
              class: WikiLinkInlineTool,
            },
            image: {
              class: ImageTool,
              config: {
                // Strapi upload 插件作为图床；返回值适配 Editor.js image tool 契约
                uploader: {
                  async uploadByFile(file: File) {
                    const form = new FormData();
                    form.append('files', file);
                    const res = await fetch('/api/upload-proxy', { method: 'POST', body: form });
                    if (!res.ok) return { success: 0 };
                    const [uploaded] = await res.json();
                    return { success: 1, file: { url: uploaded.url } };
                  },
                },
              },
            },
          },
        });
      })();

      return () => {
        destroyed = true;
        editorRef.current?.destroy?.();
        editorRef.current = null;
      };
      // initialData 只在挂载时载入一次；后续保存不重建编辑器
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <div>
        {!embedded && (
          <div className="mb-4">
            <label className="mb-1 block text-xs font-medium text-base-content/60">
              {t('coverUrlLabel')}
            </label>
            <input
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder={t('coverUrlPlaceholder')}
              className="bw-input w-full"
            />
          </div>
        )}
        <div
          id={HOLDER_ID}
          className={
            embedded
              ? 'min-h-[40vh]'
              : 'min-h-[420px] rounded-xl border border-base-300 bg-base-100 p-6 lg:p-8'
          }
        />
        {error && <p className="mt-3 text-sm text-error">{error}</p>}
        {!embedded && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={submit}
              disabled={isPending}
              className="bw-btn px-6 py-2.5"
            >
              {isPending ? tc('saving') : (submitLabel ?? t('publishBlock'))}
            </button>
          </div>
        )}
      </div>
    );
  },
);
