'use client';

/**
 * 标签多选输入：联想已有标签 + 回车即时新建（全局 folksonomy，重名幂等）。
 * 两种挂载方式：
 *  - 表单模式：传 name，自动渲染隐藏 input[name]，随原生 form 提交（EditChannelForm / NewChannelForm）。
 *  - 受控模式：传 value + onChange，由父组件持有选中 id 列表（EditBlockForm / PublishPage）。
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { listTags, createTag, type TagSuggestion } from '@/app/actions/tags';

export function TagInput({
  name,
  initialTags = [],
  value,
  onChange,
  maxTags = 8,
}: {
  name?: string;
  initialTags?: TagSuggestion[];
  value?: string[];
  onChange?: (ids: string[]) => void;
  maxTags?: number;
}) {
  const t = useTranslations('Tag');
  const tc = useTranslations('Common');
  const [selected, setSelected] = useState<TagSuggestion[]>(
    value ? initialTags : initialTags
  );
  const [query, setQuery] = useState('');
  const [pool, setPool] = useState<TagSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listTags()
      .then(setPool)
      .catch(() => {});
  }, []);

  // 受控模式：父组件持有 state，同步内部选中
  useEffect(() => {
    if (value && onChange) {
      const next = value
        .map((id) => selected.find((s) => s.documentId === id))
        .filter(Boolean) as TagSuggestion[];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- effect 内同步状态是有意为之（防抖搜索/水合/props 重置），逐个改写有行为风险
      setSelected(next);
    }
    // 仅在初始/外部 value 变化时同步，避免输入时抖动
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.join(',')]);

  const selectedIds = selected.map((s) => s.documentId);
  const filtered = pool
    .filter(
      (p) =>
        !selectedIds.includes(p.documentId) &&
        p.name.toLowerCase().includes(query.toLowerCase())
    )
    .slice(0, 8);

  const emit = (next: TagSuggestion[]) => {
    setSelected(next);
    if (onChange) onChange(next.map((s) => s.documentId));
  };

  const addTag = (tag: TagSuggestion) => {
    if (selectedIds.includes(tag.documentId) || selected.length >= maxTags) return;
    emit([...selected, tag]);
    setQuery('');
    setOpen(false);
  };

  const removeTag = (id: string) => {
    emit(selected.filter((s) => s.documentId !== id));
  };

  const handleEnter = async () => {
    const nameVal = query.trim();
    if (!nameVal || busy) return;
    setBusy(true);
    setError(null);
    try {
      const existing = pool.find((p) => p.name.toLowerCase() === nameVal.toLowerCase());
      const created = existing ? null : await createTag(nameVal);
      const tag = existing ?? (created?.ok ? created.tag : null);
      if (!tag) {
        setError(t('createFailed'));
        return;
      }
      addTag(tag);
      if (!existing) setPool((prev) => [...prev, tag]);
    } catch {
      setError(t('createFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-base-300 bg-base-100 p-1.5">
        {selected.map((s) => (
          <span
            key={s.documentId}
            className="inline-flex items-center gap-1 rounded-full border border-base-300 bg-base-200 px-2 py-0.5 text-xs text-base-content"
          >
            {s.color && (
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: s.color }}
              />
            )}
            {s.name}
            <button
              type="button"
              onClick={() => removeTag(s.documentId)}
              className="text-base-content/40 hover:text-error"
              aria-label={`remove ${s.name}`}
            >
              ×
            </button>
          </span>
        ))}
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleEnter();
            }
            if (e.key === 'Backspace' && !query && selected.length) {
              removeTag(selected[selected.length - 1].documentId);
            }
          }}
          placeholder={t('newTagPlaceholder')}
          disabled={selected.length >= maxTags}
          className="min-w-[90px] flex-1 bg-transparent text-sm outline-none placeholder:text-base-content/40"
        />
      </div>

      {open && filtered.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-base-300 bg-base-100 py-1 shadow-lg">
          {filtered.map((p) => (
            <li key={p.documentId}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addTag(p)}
                className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-sm hover:bg-base-200"
              >
                {p.color && (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                )}
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {busy && <p className="mt-1 text-xs bw-muted">{tc('creating')}</p>}
      {error && <p className="mt-1 text-xs text-error">{error}</p>}

      {/* 表单模式：隐藏字段携带 tag documentId，随原生 form 提交 */}
      {name &&
        selected.map((s) => (
          <input key={s.documentId} type="hidden" name={name} value={s.documentId} />
        ))}
    </div>
  );
}
