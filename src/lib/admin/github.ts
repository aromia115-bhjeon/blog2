export const REPO_OWNER = 'aromia115-bhjeon';
export const REPO_NAME = 'blog2';
export const POSTS_DIR = 'src/content/posts';
export const BASE_PATH = '/blog2';

const API_BASE = 'https://api.github.com';

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
}

export interface GitHubRepo {
  full_name: string;
  default_branch: string;
  permissions?: {
    admin?: boolean;
    push?: boolean;
    pull?: boolean;
  };
}

export interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  type: 'file' | 'dir';
  content?: string;
}

export interface WorkflowRunInfo {
  id: number;
  name: string;
  status: 'queued' | 'in_progress' | 'completed' | string;
  conclusion: 'success' | 'failure' | 'cancelled' | 'skipped' | null | string;
  html_url: string;
  updated_at: string;
}

export function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function decodeBase64Utf8(base64: string): string {
  const cleaned = base64.replace(/\s/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function githubFetch<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  if (!res.ok) {
    let message = `GitHub API 오류 (${res.status})`;
    try {
      const errData = await res.json();
      if (errData?.message) message = `${errData.message} (${res.status})`;
    } catch {
      // ignore JSON parse error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export async function verifyAdminToken(
  token: string
): Promise<{ user: GitHubUser; repo: GitHubRepo }> {
  const [user, repo] = await Promise.all([
    githubFetch<GitHubUser>('/user', token),
    githubFetch<GitHubRepo>(`/repos/${REPO_OWNER}/${REPO_NAME}`, token),
  ]);

  if (user.login.toLowerCase() !== REPO_OWNER.toLowerCase()) {
    throw new Error(
      `저장소 소유자(${REPO_OWNER}) 계정으로 발급된 토큰만 로그인할 수 있습니다. (현재 계정: ${user.login})`
    );
  }

  if (!repo.permissions?.push) {
    throw new Error(
      '해당 토큰에 저장소 쓰기(Contents: Read and write) 권한이 없습니다.'
    );
  }

  return { user, repo };
}

export async function getLatestWorkflowStatus(
  token: string
): Promise<WorkflowRunInfo | null> {
  const data = await githubFetch<{ workflow_runs: WorkflowRunInfo[] }>(
    `/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs?per_page=1`,
    token
  );
  return data.workflow_runs?.[0] ?? null;
}

export async function listPostFiles(token: string): Promise<GitHubContentItem[]> {
  const items = await githubFetch<GitHubContentItem[]>(
    `/repos/${REPO_OWNER}/${REPO_NAME}/contents/${POSTS_DIR}`,
    token
  );
  return items.filter(
    (item) => item.type === 'file' && /\.(md|mdx)$/i.test(item.name)
  );
}

export async function getPostFile(
  token: string,
  path: string
): Promise<{ sha: string; content: string; path: string; name: string }> {
  const item = await githubFetch<GitHubContentItem>(
    `/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`,
    token
  );
  return {
    sha: item.sha,
    path: item.path,
    name: item.name,
    content: item.content ? decodeBase64Utf8(item.content) : '',
  };
}

export async function savePostFile(
  token: string,
  path: string,
  rawMarkdown: string,
  commitMessage: string,
  sha?: string
): Promise<{ sha: string }> {
  const body: Record<string, string> = {
    message: commitMessage,
    content: encodeBase64Utf8(rawMarkdown),
  };
  if (sha) body.sha = sha;

  const res = await githubFetch<{ content: { sha: string } }>(
    `/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify(body),
    }
  );
  return { sha: res.content.sha };
}

export async function deletePostFile(
  token: string,
  path: string,
  sha: string,
  commitMessage: string
): Promise<void> {
  await githubFetch(
    `/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`,
    token,
    {
      method: 'DELETE',
      body: JSON.stringify({
        message: commitMessage,
        sha,
      }),
    }
  );
}

export async function uploadImageFile(
  token: string,
  file: File
): Promise<{ repoPath: string; publicUrl: string }> {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const timestamp = Date.now();
  const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : '.png';
  const baseName = file.name
    .replace(/\.[a-zA-Z0-9]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'image';

  const fileName = `${timestamp}-${baseName}${ext}`;
  const repoPath = `public/images/posts/${ym}/${fileName}`;
  const publicUrl = `${BASE_PATH}/images/posts/${ym}/${fileName}`;
  const base64Content = await fileToBase64(file);

  await githubFetch(
    `/repos/${REPO_OWNER}/${REPO_NAME}/contents/${repoPath}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        message: `chore(admin): upload image ${fileName}`,
        content: base64Content,
      }),
    }
  );

  return { repoPath, publicUrl };
}
