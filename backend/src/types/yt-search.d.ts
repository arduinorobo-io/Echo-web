declare module 'yt-search' {
  export interface YtSearchVideo {
    type?: string;
    videoId: string;
    url?: string;
    title: string;
    description?: string;
    image?: string;
    thumbnail?: string;
    seconds: number;
    timestamp?: string;
    views?: number;
    author?: {
      name?: string;
      url?: string;
    };
  }

  export interface YtSearchResult {
    videos: YtSearchVideo[];
    all?: unknown[];
  }

  function yts(query: string | { videoId: string } | { listId: string }): Promise<YtSearchResult>;
  export = yts;
}
