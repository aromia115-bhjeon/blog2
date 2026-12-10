import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  BASE_PATH,
  POSTS_DIR,
  deletePostFile,
  getLatestWorkflowStatus,
  getPostFile,
  listPostFiles,
  savePostFile,
  uploadImageFile,
  verifyAdminToken,
} from './github';
import {
  type PostFrontmatter,
  parseMarkdownWithFrontmatter,
  sanitizeSlug,
  serializeMarkdownWithFrontmatter,
} from './frontmatter';

const TOKEN_KEY = 'shines_log_admin_pat';
const DRAFT_BACKUP_KEY = 'shines_log_admin_draft_v1';

interface PostSummary {
  name: string;
  path: string;
  sha: string;
  slug: string;
  frontmatter: PostFrontmatter;
  body: string;
}

interface DraftBackup {
  mode: 'create' | 'edit';
  path: string | null;
  sha: string | null;
  slug: string;
  frontmatter: PostFrontmatter;
  body: string;
  savedAt: string;
}

export function initAdminApp(): void {
  // Views
  const loginView = document.getElementById('admin-login-view')!;
  const appView = document.getElementById('admin-app-view')!;
  const dashboardPanel = document.getElementById('dashboard-panel')!;
  const editorPanel = document.getElementById('editor-panel')!;

  // Login elements
  const loginForm = document.getElementById('login-form') as HTMLFormElement;
  const patInput = document.getElementById('pat-input') as HTMLInputElement;
  const togglePatBtn = document.getElementById('toggle-pat-visibility')!;
  const rememberCheck = document.getElementById('remember-me') as HTMLInputElement;
  const loginError = document.getElementById('login-error')!;
  const loginSubmitBtn = document.getElementById('login-submit-btn') as HTMLButtonElement;

  // Top bar elements
  const adminAvatar = document.getElementById('admin-avatar') as HTMLImageElement;
  const adminUsername = document.getElementById('admin-username')!;
  const deployBadge = document.getElementById('deploy-status-badge') as HTMLAnchorElement;
  const refreshDeployBtn = document.getElementById('refresh-deploy-btn')!;
  const navListBtn = document.getElementById('nav-list-btn')!;
  const newPostBtn = document.getElementById('new-post-btn')!;
  const logoutBtn = document.getElementById('logout-btn')!;
  const toastEl = document.getElementById('admin-toast')!;

  // Dashboard elements
  const filterSearch = document.getElementById('filter-search') as HTMLInputElement;
  const filterCategory = document.getElementById('filter-category') as HTMLSelectElement;
  const filterStatus = document.getElementById('filter-status') as HTMLSelectElement;
  const refreshPostsBtn = document.getElementById('refresh-posts-btn')!;
  const postsLoading = document.getElementById('posts-loading')!;
  const postsEmpty = document.getElementById('posts-empty')!;
  const postsList = document.getElementById('posts-list')!;

  // Editor elements
  const draftBanner = document.getElementById('draft-restore-banner')!;
  const draftRestoreText = document.getElementById('draft-restore-text')!;
  const draftRestoreBtn = document.getElementById('draft-restore-btn')!;
  const draftDismissBtn = document.getElementById('draft-dismiss-btn')!;

  const titleInput = document.getElementById('post-title') as HTMLInputElement;
  const slugInput = document.getElementById('post-slug') as HTMLInputElement;
  const slugPreview = document.getElementById('post-slug-preview')!;
  const pubDateInput = document.getElementById('post-pubdate') as HTMLInputElement;
  const descInput = document.getElementById('post-description') as HTMLTextAreaElement;
  const categoryInput = document.getElementById('post-category') as HTMLInputElement;
  const categoryDatalist = document.getElementById('category-suggestions')!;
  const tagsChips = document.getElementById('post-tags-chips')!;
  const tagInput = document.getElementById('post-tag-input') as HTMLInputElement;
  const draftToggle = document.getElementById('post-draft') as HTMLInputElement;
  const savePostBtn = document.getElementById('save-post-btn') as HTMLButtonElement;

  const bodyTextarea = document.getElementById('post-body') as HTMLTextAreaElement;
  const previewEl = document.getElementById('post-preview')!;
  const uploadImageBtn = document.getElementById('upload-image-btn')!;
  const imageFileInput = document.getElementById('image-file-input') as HTMLInputElement;

  // Delete modal
  const deleteModal = document.getElementById('delete-modal')!;
  const deleteModalTitle = document.getElementById('delete-modal-title')!;
  const deleteModalPath = document.getElementById('delete-modal-path')!;
  const deleteCancelBtn = document.getElementById('delete-cancel-btn')!;
  const deleteConfirmBtn = document.getElementById('delete-confirm-btn') as HTMLButtonElement;

  // State
  let currentToken = '';
  let allPosts: PostSummary[] = [];
  let editorMode: 'create' | 'edit' = 'create';
  let editingPath: string | null = null;
  let editingSha: string | null = null;
  let currentTags: string[] = [];
  let pendingDelete: PostSummary | null = null;
  let backupTimer: number | null = null;

  // Helpers
  function getStoredToken(): string | null {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  }

  function storeToken(token: string, persist: boolean): void {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    if (persist) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.setItem(TOKEN_KEY, token);
    }
  }

  function clearToken(): void {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  }

  function showToast(message: string, type: 'success' | 'error' | 'info' = 'info'): void {
    toastEl.textContent = message;
    toastEl.className = 'rounded-lg border px-4 py-2.5 text-xs font-medium';
    if (type === 'success') {
      toastEl.classList.add(
        'border-emerald-300',
        'bg-emerald-50',
        'text-emerald-800',
        'dark:border-emerald-800',
        'dark:bg-emerald-950/50',
        'dark:text-emerald-300'
      );
    } else if (type === 'error') {
      toastEl.classList.add(
        'border-rose-300',
        'bg-rose-50',
        'text-rose-800',
        'dark:border-rose-800',
        'dark:bg-rose-950/50',
        'dark:text-rose-300'
      );
    } else {
      toastEl.classList.add(
        'border-zinc-300',
        'bg-zinc-50',
        'text-zinc-800',
        'dark:border-zinc-700',
        'dark:bg-zinc-900',
        'dark:text-zinc-200'
      );
    }
    toastEl.classList.remove('hidden');
    window.setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 4500);
  }

  function showView(view: 'login' | 'dashboard' | 'editor'): void {
    if (view === 'login') {
      loginView.classList.remove('hidden');
      appView.classList.add('hidden');
      return;
    }
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');

    if (view === 'dashboard') {
      dashboardPanel.classList.remove('hidden');
      editorPanel.classList.add('hidden');
      navListBtn.classList.add('hidden');
      newPostBtn.classList.remove('hidden');
    } else {
      dashboardPanel.classList.add('hidden');
      editorPanel.classList.remove('hidden');
      navListBtn.classList.remove('hidden');
      newPostBtn.classList.add('hidden');
    }
  }

  async function refreshDeployStatus(): Promise<void> {
    if (!currentToken) return;
    try {
      const run = await getLatestWorkflowStatus(currentToken);
      if (!run) {
        deployBadge.textContent = '실행 이력 없음';
        return;
      }
      deployBadge.href = run.html_url;
      deployBadge.className =
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium hover:opacity-80';

      if (run.status === 'in_progress' || run.status === 'queued') {
        deployBadge.textContent = '● 배포 진행 중';
        deployBadge.classList.add(
          'bg-amber-100',
          'text-amber-800',
          'dark:bg-amber-950/60',
          'dark:text-amber-300'
        );
      } else if (run.status === 'completed' && run.conclusion === 'success') {
        deployBadge.textContent = '● 배포 성공';
        deployBadge.classList.add(
          'bg-emerald-100',
          'text-emerald-800',
          'dark:bg-emerald-950/60',
          'dark:text-emerald-300'
        );
      } else {
        deployBadge.textContent = `● 배포 실패 (${run.conclusion ?? run.status})`;
        deployBadge.classList.add(
          'bg-rose-100',
          'text-rose-800',
          'dark:bg-rose-950/60',
          'dark:text-rose-300'
        );
      }
    } catch {
      deployBadge.textContent = '배포 상태 조회 실패';
    }
  }

  async function loadPosts(): Promise<void> {
    postsLoading.classList.remove('hidden');
    postsEmpty.classList.add('hidden');
    postsList.innerHTML = '';

    try {
      const files = await listPostFiles(currentToken);
      const loaded = await Promise.all(
        files.map(async (file) => {
          const full = await getPostFile(currentToken, file.path);
          const parsed = parseMarkdownWithFrontmatter(full.content);
          const slug = file.name.replace(/\.(md|mdx)$/i, '');
          return {
            name: file.name,
            path: file.path,
            sha: full.sha,
            slug,
            frontmatter: parsed.frontmatter,
            body: parsed.body,
          } satisfies PostSummary;
        })
      );

      allPosts = loaded.sort(
        (a, b) =>
          new Date(b.frontmatter.pubDate).getTime() -
          new Date(a.frontmatter.pubDate).getTime()
      );

      populateCategoryOptions();
      renderPostsList();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '게시글 목록을 불러오지 못했습니다.',
        'error'
      );
    } finally {
      postsLoading.classList.add('hidden');
    }
  }

  function populateCategoryOptions(): void {
    const categories = Array.from(
      new Set(allPosts.map((p) => p.frontmatter.category).filter(Boolean))
    );

    const prevSelected = filterCategory.value;
    filterCategory.innerHTML = '<option value="all">모든 카테고리</option>';
    categoryDatalist.innerHTML = '';

    for (const cat of categories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      filterCategory.appendChild(opt);

      const dlOpt = document.createElement('option');
      dlOpt.value = cat;
      categoryDatalist.appendChild(dlOpt);
    }

    if (categories.includes(prevSelected)) {
      filterCategory.value = prevSelected;
    }
  }

  function renderPostsList(): void {
    const q = filterSearch.value.trim().toLowerCase();
    const cat = filterCategory.value;
    const status = filterStatus.value;

    const filtered = allPosts.filter((post) => {
      if (cat !== 'all' && post.frontmatter.category !== cat) return false;
      if (status === 'published' && post.frontmatter.draft) return false;
      if (status === 'draft' && !post.frontmatter.draft) return false;
      if (q) {
        const hay = [
          post.frontmatter.title,
          post.name,
          post.frontmatter.category,
          ...post.frontmatter.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    postsList.innerHTML = '';
    if (filtered.length === 0) {
      postsEmpty.classList.remove('hidden');
      return;
    }
    postsEmpty.classList.add('hidden');

    for (const post of filtered) {
      const row = document.createElement('div');
      row.className =
        'flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center';

      const info = document.createElement('div');
      info.className = 'min-w-0 flex-1';

      const metaLine = document.createElement('div');
      metaLine.className =
        'flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400';
      metaLine.innerHTML = `
        <span>${post.frontmatter.pubDate}</span>
        <span>·</span>
        <span class="rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">${escapeHtml(post.frontmatter.category)}</span>
        ${
          post.frontmatter.draft
            ? '<span class="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">임시저장</span>'
            : ''
        }
      `;

      const titleEl = document.createElement('div');
      titleEl.className =
        'mt-1 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100';
      titleEl.textContent = post.frontmatter.title || post.name;

      const subLine = document.createElement('div');
      subLine.className =
        'mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400 dark:text-zinc-500';
      const tagsStr = post.frontmatter.tags.map((t) => `#${t}`).join(' ');
      subLine.textContent = `${post.name}${tagsStr ? ` · ${tagsStr}` : ''}`;

      info.append(metaLine, titleEl, subLine);

      const actions = document.createElement('div');
      actions.className = 'flex shrink-0 items-center gap-2';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.textContent = '수정';
      editBtn.className =
        'rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';
      editBtn.addEventListener('click', () => openEditorForEdit(post));

      const previewLink = document.createElement('a');
      previewLink.href = `${BASE_PATH}/posts/${post.slug}/`;
      previewLink.target = '_blank';
      previewLink.rel = 'noopener noreferrer';
      previewLink.textContent = '미리보기';
      previewLink.className =
        'rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800';

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.textContent = '삭제';
      deleteBtn.className =
        'rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40';
      deleteBtn.addEventListener('click', () => openDeleteModal(post));

      actions.append(editBtn, previewLink, deleteBtn);
      row.append(info, actions);
      postsList.appendChild(row);
    }
  }

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Tags Chip Management
  function renderTagChips(): void {
    tagsChips.innerHTML = '';
    currentTags.forEach((tag, idx) => {
      const chip = document.createElement('span');
      chip.className =
        'inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200';
      chip.innerHTML = `<span>#${escapeHtml(tag)}</span>`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.textContent = '×';
      removeBtn.className = 'text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100';
      removeBtn.addEventListener('click', () => {
        currentTags.splice(idx, 1);
        renderTagChips();
        scheduleDraftBackup();
      });

      chip.appendChild(removeBtn);
      tagsChips.appendChild(chip);
    });
  }

  function addTag(raw: string): void {
    const cleaned = raw.replace(/^#/, '').trim();
    if (!cleaned || currentTags.includes(cleaned)) return;
    currentTags.push(cleaned);
    renderTagChips();
    scheduleDraftBackup();
  }

  // Live Preview
  function updatePreview(): void {
    const html = marked.parse(bodyTextarea.value || '*본문을 입력하면 이곳에 미리보기가 표시됩니다.*', {
      async: false,
      gfm: true,
      breaks: true,
    }) as string;
    previewEl.innerHTML = DOMPurify.sanitize(html);
  }

  // Draft Auto-Backup
  function scheduleDraftBackup(): void {
    if (backupTimer) window.clearTimeout(backupTimer);
    backupTimer = window.setTimeout(() => {
      const backup: DraftBackup = {
        mode: editorMode,
        path: editingPath,
        sha: editingSha,
        slug: slugInput.value,
        frontmatter: {
          title: titleInput.value,
          description: descInput.value,
          pubDate: pubDateInput.value,
          category: categoryInput.value,
          tags: [...currentTags],
          draft: draftToggle.checked,
        },
        body: bodyTextarea.value,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(DRAFT_BACKUP_KEY, JSON.stringify(backup));
    }, 500);
  }

  function checkDraftBackup(): void {
    const raw = localStorage.getItem(DRAFT_BACKUP_KEY);
    if (!raw) {
      draftBanner.classList.add('hidden');
      return;
    }
    try {
      const backup = JSON.parse(raw) as DraftBackup;
      if (!backup.frontmatter.title && !backup.body) {
        draftBanner.classList.add('hidden');
        return;
      }
      const timeStr = new Date(backup.savedAt).toLocaleString('ko-KR');
      draftRestoreText.textContent = `저장되지 않은 임시 초안이 있습니다 (${timeStr}).`;
      draftBanner.classList.remove('hidden');
    } catch {
      draftBanner.classList.add('hidden');
    }
  }

  function openEditorForCreate(): void {
    editorMode = 'create';
    editingPath = null;
    editingSha = null;

    const today = new Date().toISOString().slice(0, 10);
    titleInput.value = '';
    slugInput.value = `${today}-`;
    slugInput.disabled = false;
    slugPreview.textContent = sanitizeSlug(slugInput.value) || '...';
    pubDateInput.value = today;
    descInput.value = '';
    categoryInput.value = '일상';
    currentTags = [];
    renderTagChips();
    draftToggle.checked = false;
    bodyTextarea.value = '';

    updatePreview();
    checkDraftBackup();
    showView('editor');
  }

  function openEditorForEdit(post: PostSummary): void {
    editorMode = 'edit';
    editingPath = post.path;
    editingSha = post.sha;

    titleInput.value = post.frontmatter.title;
    slugInput.value = post.slug;
    slugInput.disabled = true;
    slugPreview.textContent = post.slug;
    pubDateInput.value = post.frontmatter.pubDate;
    descInput.value = post.frontmatter.description;
    categoryInput.value = post.frontmatter.category;
    currentTags = [...post.frontmatter.tags];
    renderTagChips();
    draftToggle.checked = post.frontmatter.draft;
    bodyTextarea.value = post.body;

    updatePreview();
    checkDraftBackup();
    showView('editor');
  }

  // Markdown Toolbar Insertion
  function insertAtCursor(before: string, after = '', placeholder = ''): void {
    const start = bodyTextarea.selectionStart;
    const end = bodyTextarea.selectionEnd;
    const selected = bodyTextarea.value.slice(start, end) || placeholder;
    const replacement = `${before}${selected}${after}`;

    bodyTextarea.setRangeText(replacement, start, end, 'select');
    bodyTextarea.focus();
    updatePreview();
    scheduleDraftBackup();
  }

  async function handleImageUpload(file: File): Promise<void> {
    if (!file.type.startsWith('image/')) {
      showToast('이미지 파일만 업로드할 수 있습니다.', 'error');
      return;
    }
    showToast(`이미지 업로드 중: ${file.name}...`, 'info');
    try {
      const { publicUrl } = await uploadImageFile(currentToken, file);
      const alt = file.name.replace(/\.[^.]+$/, '');
      insertAtCursor(`![${alt}](${publicUrl})\n`);
      showToast('이미지가 저장소에 업로드되었습니다.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '이미지 업로드에 실패했습니다.',
        'error'
      );
    }
  }

  // Delete Modal
  function openDeleteModal(post: PostSummary): void {
    pendingDelete = post;
    deleteModalTitle.textContent = post.frontmatter.title || post.name;
    deleteModalPath.textContent = post.path;
    deleteModal.classList.remove('hidden');
    deleteModal.classList.add('flex');
  }

  function closeDeleteModal(): void {
    pendingDelete = null;
    deleteModal.classList.add('hidden');
    deleteModal.classList.remove('flex');
  }

  // Attempt login
  async function authenticate(token: string, persist: boolean): Promise<void> {
    const { user } = await verifyAdminToken(token);
    currentToken = token;
    storeToken(token, persist);

    adminAvatar.src = user.avatar_url;
    adminUsername.textContent = `@${user.login}`;
    showView('dashboard');
    await Promise.all([loadPosts(), refreshDeployStatus()]);
  }

  // Event Listeners
  togglePatBtn.addEventListener('click', () => {
    const isPassword = patInput.type === 'password';
    patInput.type = isPassword ? 'text' : 'password';
    togglePatBtn.textContent = isPassword ? '숨김' : '표시';
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = patInput.value.trim();
    if (!token) return;

    loginError.classList.add('hidden');
    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = '검증 중...';

    try {
      await authenticate(token, rememberCheck.checked);
    } catch (err) {
      loginError.textContent =
        err instanceof Error ? err.message : '로그인에 실패했습니다.';
      loginError.classList.remove('hidden');
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = '관리자 로그인';
    }
  });

  logoutBtn.addEventListener('click', () => {
    clearToken();
    currentToken = '';
    patInput.value = '';
    showView('login');
  });

  refreshDeployBtn.addEventListener('click', () => refreshDeployStatus());
  refreshPostsBtn.addEventListener('click', () => loadPosts());
  newPostBtn.addEventListener('click', () => openEditorForCreate());
  navListBtn.addEventListener('click', () => {
    showView('dashboard');
    loadPosts();
  });

  filterSearch.addEventListener('input', () => renderPostsList());
  filterCategory.addEventListener('change', () => renderPostsList());
  filterStatus.addEventListener('change', () => renderPostsList());

  slugInput.addEventListener('input', () => {
    slugPreview.textContent = sanitizeSlug(slugInput.value) || '...';
    scheduleDraftBackup();
  });

  [titleInput, pubDateInput, descInput, categoryInput, draftToggle].forEach((el) => {
    el.addEventListener('input', () => scheduleDraftBackup());
    el.addEventListener('change', () => scheduleDraftBackup());
  });

  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(tagInput.value);
      tagInput.value = '';
    }
  });

  tagInput.addEventListener('blur', () => {
    if (tagInput.value.trim()) {
      addTag(tagInput.value);
      tagInput.value = '';
    }
  });

  bodyTextarea.addEventListener('input', () => {
    updatePreview();
    scheduleDraftBackup();
  });

  // Toolbar actions
  document.querySelectorAll<HTMLButtonElement>('[data-md-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.mdAction;
      switch (action) {
        case 'h2':
          insertAtCursor('\n## ', '\n', '소제목');
          break;
        case 'h3':
          insertAtCursor('\n### ', '\n', '작은 제목');
          break;
        case 'bold':
          insertAtCursor('**', '**', '굵은 텍스트');
          break;
        case 'italic':
          insertAtCursor('*', '*', '기울임 텍스트');
          break;
        case 'quote':
          insertAtCursor('\n> ', '\n', '인용구');
          break;
        case 'code':
          insertAtCursor('\n```ts\n', '\n```\n', '// 코드를 입력하세요');
          break;
        case 'link':
          insertAtCursor('[', '](https://)', '링크 텍스트');
          break;
        case 'hr':
          insertAtCursor('\n---\n');
          break;
      }
    });
  });

  // Image upload via button, drag & drop, paste
  uploadImageBtn.addEventListener('click', () => imageFileInput.click());
  imageFileInput.addEventListener('change', () => {
    const file = imageFileInput.files?.[0];
    if (file) handleImageUpload(file);
    imageFileInput.value = '';
  });

  bodyTextarea.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  bodyTextarea.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      e.preventDefault();
      handleImageUpload(file);
    }
  });
  bodyTextarea.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleImageUpload(file);
          break;
        }
      }
    }
  });

  // Draft restore/dismiss
  draftRestoreBtn.addEventListener('click', () => {
    const raw = localStorage.getItem(DRAFT_BACKUP_KEY);
    if (!raw) return;
    try {
      const backup = JSON.parse(raw) as DraftBackup;
      editorMode = backup.mode;
      editingPath = backup.path;
      editingSha = backup.sha;
      slugInput.value = backup.slug;
      slugInput.disabled = editorMode === 'edit';
      slugPreview.textContent = sanitizeSlug(backup.slug) || '...';
      titleInput.value = backup.frontmatter.title;
      descInput.value = backup.frontmatter.description;
      pubDateInput.value = backup.frontmatter.pubDate;
      categoryInput.value = backup.frontmatter.category;
      currentTags = [...backup.frontmatter.tags];
      renderTagChips();
      draftToggle.checked = backup.frontmatter.draft;
      bodyTextarea.value = backup.body;
      updatePreview();
      draftBanner.classList.add('hidden');
      showToast('임시 초안을 복구했습니다.', 'info');
    } catch {
      draftBanner.classList.add('hidden');
    }
  });

  draftDismissBtn.addEventListener('click', () => {
    localStorage.removeItem(DRAFT_BACKUP_KEY);
    draftBanner.classList.add('hidden');
  });

  // Save post
  savePostBtn.addEventListener('click', async () => {
    const title = titleInput.value.trim();
    const cleanSlug = sanitizeSlug(slugInput.value);

    if (!title) {
      showToast('제목을 입력해 주세요.', 'error');
      titleInput.focus();
      return;
    }
    if (!cleanSlug) {
      showToast('유효한 영문/숫자 슬러그를 입력해 주세요.', 'error');
      slugInput.focus();
      return;
    }

    const targetPath =
      editorMode === 'edit' && editingPath
        ? editingPath
        : `${POSTS_DIR}/${cleanSlug}.md`;

    const fm: PostFrontmatter = {
      title,
      description: descInput.value.trim() || title,
      pubDate: pubDateInput.value || new Date().toISOString().slice(0, 10),
      category: categoryInput.value.trim() || '일상',
      tags: [...currentTags],
      draft: draftToggle.checked,
    };

    const markdown = serializeMarkdownWithFrontmatter(fm, bodyTextarea.value);
    const commitMsg =
      editorMode === 'edit'
        ? `docs(post): update ${cleanSlug}`
        : `docs(post): create ${cleanSlug}`;

    savePostBtn.disabled = true;
    savePostBtn.textContent = '저장 중...';

    try {
      const res = await savePostFile(
        currentToken,
        targetPath,
        markdown,
        commitMsg,
        editingSha ?? undefined
      );
      editingPath = targetPath;
      editingSha = res.sha;
      editorMode = 'edit';
      slugInput.value = cleanSlug;
      slugInput.disabled = true;
      slugPreview.textContent = cleanSlug;

      localStorage.removeItem(DRAFT_BACKUP_KEY);
      draftBanner.classList.add('hidden');
      showToast('GitHub에 저장되었습니다! 잠시 후 GitHub Pages 배포가 진행됩니다.', 'success');
      window.setTimeout(() => refreshDeployStatus(), 2500);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '저장에 실패했습니다.',
        'error'
      );
    } finally {
      savePostBtn.disabled = false;
      savePostBtn.textContent = 'GitHub에 저장 & 배포';
    }
  });

  // Delete modal handlers
  deleteCancelBtn.addEventListener('click', () => closeDeleteModal());
  deleteConfirmBtn.addEventListener('click', async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    deleteConfirmBtn.disabled = true;
    deleteConfirmBtn.textContent = '삭제 중...';

    try {
      await deletePostFile(
        currentToken,
        target.path,
        target.sha,
        `docs(post): delete ${target.slug}`
      );
      closeDeleteModal();
      showToast(`'${target.frontmatter.title || target.name}' 글이 삭제되었습니다.`, 'success');
      await loadPosts();
      window.setTimeout(() => refreshDeployStatus(), 2500);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : '삭제에 실패했습니다.',
        'error'
      );
    } finally {
      deleteConfirmBtn.disabled = false;
      deleteConfirmBtn.textContent = '삭제하기';
    }
  });

  // Auto-restore session on load
  const savedToken = getStoredToken();
  if (savedToken) {
    authenticate(savedToken, Boolean(localStorage.getItem(TOKEN_KEY))).catch(() => {
      clearToken();
      showView('login');
    });
  } else {
    showView('login');
  }
}
