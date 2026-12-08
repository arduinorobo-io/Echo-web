export type HashSource = 'HARDCODED' | 'CACHED' | 'REMOTE';

export interface GqlHashEntry {
  hash: string;
  previousHash?: string;
  source: HashSource;
}

const HARDCODED_DEFAULTS: Record<string, string> = {
  profileAttributes: '53bcb064f6cd18c23f752bc324a791194d20df612d8e1239c735144ab0399ced',
  libraryV3: '973e511ca44261fda7eebac8b653155e7caee3675abb4fb110cc1b8c78b091c3',
  fetchPlaylist: '346811f856fb0b7e4f6c59f8ebea78dd081c6e2fb01b77c954b26259d5fc6763',
  fetchLibraryTracks: '087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240',
  searchDesktop: '4801118d4a100f756e833d33984436a3899cff359c532f8fd3aaf174b60b3b49',
  queryArtistOverview: '5b9e64f43843fa3a9b6a98543600299b0a2cbbbccfdcdcef2402eb9c1017ca4c',
  getAlbum: 'b9bfabef66ed756e5e13f68a942deb60bd4125ec1f1be8cc42769dc0259b4b10',
  queryWhatsNewFeed: '3b53dede3c6054e8b7c962dd280eb6761c5d1c82b06b039f4110d76a62b4966b',
  addToPlaylist: '47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990',
  removeFromPlaylist: '47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990',
  moveItemsInPlaylist: '47b2a1234b17748d332dd0431534f22450e9ecbb3d5ddcdacbd83368636a0990',
  editPlaylistAttributes: '35a1a9ce3a2f4f8c32ee0e24c63c2069c6613c0a0b7e56d0e40dabe69a0b4f80',
  addToLibrary: '7c5a69420e2bfae3da5cc4e14cbc8bb3f6090f80afc00ffc179177f19be3f33d',
  removeFromLibrary: '7c5a69420e2bfae3da5cc4e14cbc8bb3f6090f80afc00ffc179177f19be3f33d',
  home: '23e37f2e58d82d567f27080101d36609009d8c3676457b1086cb0acc55b72a5d',
  canvas: '575138ab27cd5c1b3e54da54d0a7cc8d85485402de26340c2145f0f6bb5e7a9f',
};

const hashes = new Map<string, GqlHashEntry>(
  Object.entries(HARDCODED_DEFAULTS).map(([op, hash]) => [op, { hash, source: 'HARDCODED' }]),
);

export const SpotifyHashProvider = {
  getHash(operationName: string): string {
    const entry = hashes.get(operationName);
    if (!entry) {
      throw new Error(`No hash registered for GQL operation: ${operationName}`);
    }
    return entry.hash;
  },

  getPreviousHash(operationName: string): string | undefined {
    return hashes.get(operationName)?.previousHash;
  },

  updateHashes(
    remoteHashes: Record<string, { hash: string; previousHash?: string }>,
    source: HashSource,
  ): { updated: number; unchanged: number } {
    let updated = 0;
    let unchanged = 0;
    for (const [op, remote] of Object.entries(remoteHashes)) {
      const current = hashes.get(op);
      if (!current) continue;
      if (current.hash !== remote.hash) updated++;
      else unchanged++;
      hashes.set(op, {
        hash: remote.hash,
        previousHash: remote.previousHash,
        source,
      });
    }
    return { updated, unchanged };
  },

  getAll(): Record<string, GqlHashEntry> {
    return Object.fromEntries(hashes.entries());
  },
};
