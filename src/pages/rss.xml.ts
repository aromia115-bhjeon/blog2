import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPublishedPosts, SITE_DESCRIPTION, SITE_TITLE, withBase } from '../lib/posts';

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts();
  return rss({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    site: context.site ?? 'https://aromia115-bhjeon.github.io',
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: withBase(`/posts/${post.id}/`),
    })),
  });
}
