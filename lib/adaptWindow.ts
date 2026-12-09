type Hit = { client: string; at: number };
export type AdaptWindow = { hits: Hit[] };

// Count bursts, not a teacher's accumulated day of work on a shared school IP.
export function reserveAdaptWindow(
  state: AdaptWindow,
  client: string,
  now: number,
) {
  const minute = 60_000;
  const hits = state.hits.filter((hit) => hit.at > now - 10 * minute);
  const recent = hits.filter((hit) => hit.at > now - minute);
  const personal = hits.filter((hit) => hit.client === client);
  const limits = [
    {
      list: recent.filter((hit) => hit.client === client),
      limit: 12,
      span: minute,
    },
    { list: personal, limit: 48, span: 10 * minute },
    { list: recent, limit: 40, span: minute },
  ];
  let retryAt = 0;
  for (const { list, limit, span } of limits) {
    if (list.length >= limit)
      retryAt = Math.max(retryAt, list[list.length - limit].at + span);
  }
  if (retryAt > now) return { retryAt };
  return { state: { hits: [...hits, { client, at: now }] } };
}
