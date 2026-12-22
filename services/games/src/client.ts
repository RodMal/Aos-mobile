/** Downloads the stored games for training (`pnpm games:fetch`). */

interface Page {
  games: unknown[];
  /** The last game's id; null when nothing is left. */
  next: number | null;
}

/** Every game stored after `after`, oldest first, and the id to go on from next time. */
export async function fetchGames(
  url: string,
  secret: string,
  after = 0,
  doFetch: (input: Request) => Promise<Response> = fetch,
): Promise<{ games: unknown[]; last: number }> {
  const games: unknown[] = [];
  let last = after;
  for (;;) {
    const res = await doFetch(
      new Request(`${url}?after=${last}`, { headers: { authorization: `Bearer ${secret}` } }),
    );
    if (!res.ok) throw new Error(`the game store answered ${res.status}`);
    const page = (await res.json()) as Page;
    if (page.next === null) return { games, last };
    games.push(...page.games);
    last = page.next;
  }
}
