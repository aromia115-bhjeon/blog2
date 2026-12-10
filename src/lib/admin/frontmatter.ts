export interface PostFrontmatter {
  title: string;
  description: string;
  pubDate: string; // YYYY-MM-DD
  updatedDate?: string; // YYYY-MM-DD
  category: string;
  tags: string[];
  draft: boolean;
}

export interface ParsedPost {
  frontmatter: PostFrontmatter;
  body: string;
}

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return trimmed;
}

function parseTagsValue(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((item) => stripQuotes(item))
      .filter(Boolean);
  }
  return trimmed
    .split(',')
    .map((item) => stripQuotes(item))
    .filter(Boolean);
}

function normalizeDateString(raw: string): string {
  const cleaned = stripQuotes(raw);
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    return cleaned.slice(0, 10);
  }
  const d = new Date(cleaned);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function parseMarkdownWithFrontmatter(raw: string): ParsedPost {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  const defaults: PostFrontmatter = {
    title: '',
    description: '',
    pubDate: new Date().toISOString().slice(0, 10),
    category: '일상',
    tags: [],
    draft: false,
  };

  if (!match) {
    return { frontmatter: defaults, body: normalized };
  }

  const [, yamlBlock, body] = match;
  const lines = yamlBlock.split('\n');
  const fm: PostFrontmatter = { ...defaults, tags: [] };

  let inTagsList = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (inTagsList && trimmed.startsWith('- ')) {
      const tag = stripQuotes(trimmed.slice(2));
      if (tag) fm.tags.push(tag);
      continue;
    } else {
      inTagsList = false;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();

    switch (key) {
      case 'title':
        fm.title = stripQuotes(val);
        break;
      case 'description':
        fm.description = stripQuotes(val);
        break;
      case 'pubDate':
        fm.pubDate = normalizeDateString(val);
        break;
      case 'updatedDate':
        if (val) fm.updatedDate = normalizeDateString(val);
        break;
      case 'category':
        fm.category = stripQuotes(val) || '일상';
        break;
      case 'tags':
        if (!val) {
          inTagsList = true;
        } else {
          fm.tags = parseTagsValue(val);
        }
        break;
      case 'draft':
        fm.draft = stripQuotes(val).toLowerCase() === 'true';
        break;
    }
  }

  return {
    frontmatter: fm,
    body: body.replace(/^\n+/, ''),
  };
}

function escapeYamlString(str: string): string {
  return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function serializeMarkdownWithFrontmatter(
  fm: PostFrontmatter,
  body: string
): string {
  const lines: string[] = [
    '---',
    `title: ${escapeYamlString(fm.title.trim())}`,
    `description: ${escapeYamlString(fm.description.trim())}`,
    `pubDate: ${fm.pubDate || new Date().toISOString().slice(0, 10)}`,
  ];

  if (fm.updatedDate) {
    lines.push(`updatedDate: ${fm.updatedDate}`);
  }

  lines.push(`category: ${escapeYamlString(fm.category.trim() || '일상')}`);

  const serializedTags = fm.tags
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => escapeYamlString(t))
    .join(', ');
  lines.push(`tags: [${serializedTags}]`);

  if (fm.draft) {
    lines.push('draft: true');
  }

  lines.push('---', '', body.trimEnd(), '');
  return lines.join('\n');
}

export function sanitizeSlug(input: string): string {
  const withoutExt = input.replace(/\.(md|mdx)$/i, '');
  const cleaned = withoutExt
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned;
}
