'use client';

/**
 * 按模板定义渲染结构化字段表单（发布页、编辑页共用）。
 * 字段定义来自后端 GET /templates；后端会再按同一份定义校验，这里只做输入体验。
 * 只读字段（导入数据的评分、来源等）不显示，保存时后端原样保留。
 */
import { useTranslations } from 'next-intl';
import type { TemplateDef, TemplateField } from '@/lib/types';

export type TemplateValues = Record<string, unknown>;

/** 列表类字段在输入框里的写法：标签用逗号，分类路径用 / 或 › */
function listToText(v: unknown, path: boolean): string {
  return Array.isArray(v) ? v.join(path ? ' / ' : ', ') : '';
}
function textToList(s: string, path: boolean): string[] {
  return s
    .split(path ? /\s*[/›>]\s*/ : /\s*[,，、\n]\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function TemplateFields({
  template,
  values,
  onChange,
}: {
  template: TemplateDef;
  values: TemplateValues;
  onChange: (next: TemplateValues) => void;
}) {
  const t = useTranslations(`Template.${template.key}`);
  const set = (key: string, v: unknown) => onChange({ ...values, [key]: v });
  const label = (f: TemplateField) => `${t(`fields.${f.key}`)}${f.required ? ' *' : ''}`;
  const optLabel = (f: TemplateField, v: string) => (t.has(`options.${f.key}.${v}`) ? t(`options.${f.key}.${v}`) : v);
  const inputCls = 'bw-input w-full';

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {template.fields
        .filter((f) => !f.readonly)
        .map((f) => {
          const v = values[f.key];
          const wide = f.type === 'longtext' || f.type === 'tags' || f.type === 'path' || f.type === 'multi' || f.type === 'url';
          const id = `tpl-${template.key}-${f.key}`;
          let control: React.ReactNode;
          switch (f.type) {
            case 'longtext':
              control = (
                <textarea
                  id={id}
                  rows={3}
                  maxLength={f.max}
                  value={typeof v === 'string' ? v : ''}
                  onChange={(e) => set(f.key, e.target.value)}
                  className={`${inputCls} resize-y`}
                />
              );
              break;
            case 'number':
              control = (
                <input
                  id={id}
                  type="number"
                  min={f.min}
                  max={f.max}
                  value={typeof v === 'number' || typeof v === 'string' ? String(v) : ''}
                  onChange={(e) => set(f.key, e.target.value === '' ? null : Number(e.target.value))}
                  className={inputCls}
                />
              );
              break;
            case 'enum':
              control = (
                <select
                  id={id}
                  value={typeof v === 'string' ? v : ''}
                  onChange={(e) => set(f.key, e.target.value || null)}
                  className={inputCls}
                >
                  <option value="">—</option>
                  {(f.options ?? []).map((o) => (
                    <option key={o} value={o}>
                      {optLabel(f, o)}
                    </option>
                  ))}
                </select>
              );
              break;
            case 'multi': {
              const cur = Array.isArray(v) ? (v as string[]) : [];
              control = (
                <div id={id} className="flex flex-wrap gap-3 pt-1 text-sm">
                  {(f.options ?? []).map((o) => (
                    <label key={o} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={cur.includes(o)}
                        onChange={(e) => set(f.key, e.target.checked ? [...cur, o] : cur.filter((x) => x !== o))}
                      />
                      {optLabel(f, o)}
                    </label>
                  ))}
                </div>
              );
              break;
            }
            case 'tags':
            case 'path': {
              const isPath = f.type === 'path';
              const hints = isPath ? template.categoryHints ?? [] : [];
              control = (
                <input
                  id={id}
                  list={hints.length ? `${id}-hints` : undefined}
                  defaultValue={listToText(v, isPath)}
                  onBlur={(e) => set(f.key, textToList(e.target.value, isPath))}
                  placeholder={t.has(`hints.${f.key}`) ? t(`hints.${f.key}`) : undefined}
                  className={inputCls}
                />
              );
              if (hints.length) {
                control = (
                  <>
                    {control}
                    <datalist id={`${id}-hints`}>
                      {hints.map((h) => (
                        <option key={h} value={h} />
                      ))}
                    </datalist>
                  </>
                );
              }
              break;
            }
            default:
              control = (
                <input
                  id={id}
                  type={f.type === 'url' ? 'url' : 'text'}
                  maxLength={f.max}
                  value={typeof v === 'string' ? v : ''}
                  onChange={(e) => set(f.key, e.target.value)}
                  className={inputCls}
                />
              );
          }
          return (
            <div key={f.key} className={wide ? 'sm:col-span-2' : ''}>
              <label htmlFor={id} className="mb-1 block text-xs font-medium text-base-content/60">
                {label(f)}
              </label>
              {control}
            </div>
          );
        })}
    </div>
  );
}

/** 必填字段是否都填了（前端提前提示；后端仍会校验） */
export function missingRequired(template: TemplateDef, values: TemplateValues): string[] {
  return template.fields
    .filter((f) => f.required && !f.readonly)
    .filter((f) => {
      const v = values[f.key];
      return v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
    })
    .map((f) => f.key);
}
