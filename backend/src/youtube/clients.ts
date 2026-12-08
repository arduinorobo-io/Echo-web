export interface YouTubeLocale {
  gl: string;
  hl: string;
}

export interface YouTubeClientConfig {
  clientName: string;
  clientVersion: string;
  clientId: string;
  userAgent: string;
  osName?: string;
  osVersion?: string;
  deviceMake?: string;
  deviceModel?: string;
  androidSdkVersion?: string;
  buildId?: string;
  cronetVersion?: string;
  packageName?: string;
  friendlyName?: string;
  loginSupported: boolean;
  loginRequired?: boolean;
  useSignatureTimestamp: boolean;
  isEmbedded?: boolean;
  useWebPoTokens?: boolean;
}

export const USER_AGENT_WEB =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
export const ORIGIN_YOUTUBE_MUSIC = 'https://music.youtube.com';
export const REFERER_YOUTUBE_MUSIC = `${ORIGIN_YOUTUBE_MUSIC}/`;
export const API_URL_YOUTUBE_MUSIC = `${ORIGIN_YOUTUBE_MUSIC}/youtubei/v1/`;
export const ORIGIN_YOUTUBE_WWW = 'https://www.youtube.com';
export const API_URL_YOUTUBE_WWW = `${ORIGIN_YOUTUBE_WWW}/youtubei/v1/`;
export const YOUTUBE_CONSENT_COOKIE =
  'SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjMwODI5LjA3X3AwGgJlbiACGgYIgJnPpwY; CONSENT=YES+cb';

export const YouTubeClients = {
  WEB: {
    clientName: 'WEB',
    clientVersion: '2.20260213.00.00',
    clientId: '1',
    userAgent: USER_AGENT_WEB,
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,

  MWEB: {
    clientName: 'MWEB',
    clientVersion: '2.20260213.00.00',
    clientId: '2',
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,

  TVHTML5_SIMPLY_EMBEDDED_PLAYER: {
    clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    clientVersion: '2.0',
    clientId: '85',
    userAgent:
      'Mozilla/5.0 (SMART-TV; Linux; Tizen 4.0.0.2) AppleWebkit/605.1.15 (KHTML, like Gecko) SamsungBrowser/9.2 TV Safari/605.1.15',
    loginSupported: false,
    useSignatureTimestamp: false,
    isEmbedded: true,
  } satisfies YouTubeClientConfig,

  WEB_REMIX: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20260213.01.00',
    clientId: '67',
    userAgent: USER_AGENT_WEB,
    loginSupported: true,
    useSignatureTimestamp: true,
    useWebPoTokens: true,
  } satisfies YouTubeClientConfig,

  WEB_CREATOR: {
    clientName: 'WEB_CREATOR',
    clientVersion: '1.20260213.00.00',
    clientId: '62',
    userAgent: USER_AGENT_WEB,
    loginSupported: true,
    loginRequired: true,
    useSignatureTimestamp: true,
    useWebPoTokens: true,
  } satisfies YouTubeClientConfig,

  TVHTML5: {
    clientName: 'TVHTML5',
    clientVersion: '7.20260213.00.00',
    clientId: '7',
    userAgent:
      'Mozilla/5.0(SMART-TV; Linux; Tizen 4.0.0.2) AppleWebkit/605.1.15 (KHTML, like Gecko) SamsungBrowser/9.2 TV Safari/605.1.15',
    loginSupported: true,
    loginRequired: true,
    useSignatureTimestamp: true,
    useWebPoTokens: true,
  } satisfies YouTubeClientConfig,

  IOS: {
    clientName: 'IOS',
    clientVersion: '21.03.1',
    clientId: '5',
    userAgent: 'com.google.ios.youtube/21.03.1 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X;)',
    osVersion: '18.2.22C152',
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,

  IPADOS: {
    clientName: 'IOS',
    clientVersion: '21.03.3',
    clientId: '5',
    userAgent:
      'com.google.ios.youtube/21.03.3 (iPad7,6; U; CPU iPadOS 17_7_10 like Mac OS X; en-US)',
    osName: 'iPadOS',
    osVersion: '17.7.10.21H450',
    deviceMake: 'Apple',
    deviceModel: 'iPad7,6',
    friendlyName: 'iPadOS',
    packageName: 'com.google.ios.youtube',
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,

  ANDROID_VR_1_65_10: {
    clientName: 'ANDROID_VR',
    clientVersion: '1.65.10',
    clientId: '28',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    osName: 'Android',
    osVersion: '12L',
    deviceMake: 'Oculus',
    deviceModel: 'Quest 3',
    androidSdkVersion: '32',
    friendlyName: 'Android VR 1.65',
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,

  ANDROID_VR_1_43_32: {
    clientName: 'ANDROID_VR',
    clientVersion: '1.43.32',
    clientId: '28',
    userAgent:
      'com.google.android.apps.youtube.vr.oculus/1.43.32 (Linux; U; Android 12; en_US; Quest 3; Build/SQ3A.220605.009.A1; Cronet/107.0.5284.2)',
    osName: 'Android',
    osVersion: '12',
    deviceMake: 'Oculus',
    deviceModel: 'Quest 3',
    androidSdkVersion: '32',
    buildId: 'SQ3A.220605.009.A1',
    cronetVersion: '107.0.5284.2',
    packageName: 'com.google.android.apps.youtube.vr.oculus',
    friendlyName: 'Android VR 1.43',
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,

  VISIONOS: {
    clientName: 'VISIONOS',
    clientVersion: '0.1',
    clientId: '101',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    osName: 'visionOS',
    osVersion: '1.3.21O771',
    deviceMake: 'Apple',
    deviceModel: 'RealityDevice14,1',
    friendlyName: 'visionOS',
    loginSupported: false,
    useSignatureTimestamp: false,
  } satisfies YouTubeClientConfig,
} as const;

export const STREAM_FALLBACK_CLIENTS: YouTubeClientConfig[] = [
  YouTubeClients.VISIONOS,
  YouTubeClients.ANDROID_VR_1_65_10,
  YouTubeClients.TVHTML5,
  YouTubeClients.ANDROID_VR_1_43_32,
  YouTubeClients.IPADOS,
  YouTubeClients.IOS,
  YouTubeClients.WEB_CREATOR,
];

export function buildClientContext(
  client: YouTubeClientConfig,
  locale: YouTubeLocale,
  visitorData: string | null,
  dataSyncId: string | null,
) {
  return {
    client: {
      clientName: client.clientName,
      clientVersion: client.clientVersion,
      ...(client.osName ? { osName: client.osName } : {}),
      ...(client.osVersion ? { osVersion: client.osVersion } : {}),
      ...(client.deviceMake ? { deviceMake: client.deviceMake } : {}),
      ...(client.deviceModel ? { deviceModel: client.deviceModel } : {}),
      ...(client.androidSdkVersion ? { androidSdkVersion: client.androidSdkVersion } : {}),
      gl: locale.gl,
      hl: locale.hl,
      ...(visitorData ? { visitorData } : {}),
    },
    user: {
      lockedSafetyMode: false,
      ...(client.loginSupported && dataSyncId ? { onBehalfOfUser: dataSyncId } : {}),
    },
  };
}
