// Запускает GitHub Actions (файл .github/workflows/render.yml).
export async function startRender(videoId = '') {
  const repo = process.env.GITHUB_REPO; // например "username/reels-bot"
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) throw new Error('Нет GITHUB_REPO или GITHUB_TOKEN');

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/render.yml/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ref: process.env.GITHUB_BRANCH || 'main',
        inputs: { video_id: videoId ? String(videoId) : '' },
      }),
    }
  );
  if (res.status !== 204) {
    throw new Error(`GitHub ответил ${res.status}: ${await res.text()}`);
  }
}
