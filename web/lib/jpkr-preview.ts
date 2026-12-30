// 日韩预览库中预置的讨论账号。旧个人页跳转和评论识别共用此映射。
const handles = ['ahe', 'bao', 'cheng', 'dui', 'fish', 'kiki', 'lin', 'momo', 'qiao', 'sun', 'tang', 'ye'];

export const previewAliases = new Map<string, string>(
  handles.map((name) => [`${name}_demo`, name === 'ye' ? 'yezi' : name] as const)
);
