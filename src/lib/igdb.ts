export interface IgdbGame {
  id: number;
  name: string;
  releaseYear?: number;
  coverUrl?: string;
}

interface RawIgdbGame {
  id: number;
  name: string;
  first_release_date?: number;
  cover?: {
    image_id?: string;
  };
}

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

export function isIgdbConfigured(): boolean {
  return Boolean(
    process.env.TWITCH_CLIENT_ID?.trim() &&
      process.env.TWITCH_CLIENT_SECRET?.trim()
  );
}

async function getAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  const clientSecret = process.env.TWITCH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET must be set.");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
  });

  const res = await fetch(`https://id.twitch.tv/oauth2/token?${params}`, {
    method: "POST",
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Twitch OAuth failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };

  cachedToken = data.access_token;
  // Refresh 60s before actual expiration
  tokenExpiresAt = Date.now() + Math.max(data.expires_in - 60, 60) * 1000;
  return cachedToken;
}

async function queryIgdb(apicalypseBody: string): Promise<RawIgdbGame[]> {
  const clientId = process.env.TWITCH_CLIENT_ID?.trim();
  if (!clientId) return [];

  let token = await getAccessToken();

  let res = await fetch("https://api.igdb.com/v4/games", {
    method: "POST",
    headers: {
      "Client-ID": clientId,
      Authorization: `Bearer ${token}`,
      "Content-Type": "text/plain",
    },
    body: apicalypseBody,
  });

  if (res.status === 401) {
    token = await getAccessToken(true);
    res = await fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": clientId,
        Authorization: `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body: apicalypseBody,
    });
  }

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`IGDB API error (${res.status}): ${body}`);
  }

  return (await res.json()) as RawIgdbGame[];
}

function mapRawGame(raw: RawIgdbGame): IgdbGame {
  const releaseYear = raw.first_release_date
    ? new Date(raw.first_release_date * 1000).getUTCFullYear()
    : undefined;
  const coverUrl = raw.cover?.image_id
    ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${raw.cover.image_id}.jpg`
    : undefined;

  return {
    id: raw.id,
    name: raw.name,
    releaseYear,
    coverUrl,
  };
}

export async function searchIgdbGames(
  query: string,
  limit = 10
): Promise<IgdbGame[]> {
  if (!isIgdbConfigured()) return [];

  const sanitized = query.replace(/["\\]/g, "").trim();
  if (!sanitized) return [];

  const boundedLimit = Math.min(Math.max(limit, 1), 25);
  const body = `search "${sanitized}"; fields id, name, first_release_date, cover.image_id; limit ${boundedLimit};`;

  const rawGames = await queryIgdb(body);
  return rawGames.map(mapRawGame);
}

export async function getIgdbGameById(id: number): Promise<IgdbGame | null> {
  if (!isIgdbConfigured() || !Number.isInteger(id) || id <= 0) return null;

  const body = `fields id, name, first_release_date, cover.image_id; where id = ${id}; limit 1;`;
  const rawGames = await queryIgdb(body);
  return rawGames.length > 0 ? mapRawGame(rawGames[0]) : null;
}
