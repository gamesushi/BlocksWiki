'use client';

/**
 * "结构化信息"区块：选择模板（如"美妆单品"），填写对应字段。
 * 默认折叠；已带模板的 Block 打开编辑时自动展开。
 */
import { useTranslations } from 'next-intl';
import type { TemplateDef } from '@/lib/types';
import { TemplateFields, missingRequired, type TemplateValues } from '@/components/template-fields';

export type TemplateState = { key: string | null; attrs: TemplateValues };

export function TemplateSection({
  templates,
  value,
  onChange,
  /** 已有模板的 Block 不允许换成别的模板（避免属性错位）；也不在这里移除 */
  locked = false,
}: {
  templates: TemplateDef[];
  value: TemplateState;
  onChange: (next: TemplateState) => void;
  locked?: boolean;
}) {
  const t = useTranslations('Browse');
  const tn = useTranslations('Template');
  if (templates.length === 0) return null;
  const tpl = templates.find((x) => x.key === value.key) ?? null;

  return (
    <details open={!!value.key} className="rounded-lg border border-base-300 px-4 py-3">
      <summary className="cursor-pointer select-none text-xs font-medium text-base-content/60">
        {t('structuredInfo')}
      </summary>
      <div className="mt-3 space-y-3">
        {!locked && (
          <label className="flex items-center gap-2 text-sm text-base-content/70">
            {t('templateLabel')}
            <select
              value={value.key ?? ''}
              onChange={(e) => onChange({ key: e.target.value || null, attrs: value.attrs })}
              className="bw-input w-auto"
            >
              <option value="">{t('templateNone')}</option>
              {templates.map((x) => (
                <option key={x.key} value={x.key}>
                  {tn(`${x.key}.name`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {tpl && <TemplateFields template={tpl} values={value.attrs} onChange={(attrs) => onChange({ ...value, attrs })} />}
      </div>
    </details>
  );
}

/** 提交前校验：选了模板就检查必填项，返回错误文案或 null */
export function useTemplateValidator(templates: TemplateDef[], value: TemplateState) {
  const t = useTranslations('Browse');
  return () => {
    const tpl = templates.find((x) => x.key === value.key);
    if (!tpl) return null;
    return missingRequired(tpl, value.attrs).length ? t('requiredMissing') : null;
  };
}
