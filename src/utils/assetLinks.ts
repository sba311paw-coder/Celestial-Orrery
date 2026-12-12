import type { Express, Request, Response } from 'express';
import {
  ANDROID_ASSET_LINKS_RELATION,
  type AndroidAssetLinkEnv,
  buildAndroidAssetLinksPayload,
  DEFAULT_ANDROID_PACKAGE_NAME,
  type DigitalAssetLinkEntry,
  handleAssetLinks,
} from '../server/handlers/assetLinks';

export {
  ANDROID_ASSET_LINKS_RELATION,
  type AndroidAssetLinkEnv,
  buildAndroidAssetLinksPayload,
  DEFAULT_ANDROID_PACKAGE_NAME,
  type DigitalAssetLinkEntry,
};

/**
 * Express adapter for GET /.well-known/assetlinks.json.
 * Delegates to the shared runtime-neutral handleAssetLinks handler.
 */
export function registerAndroidAssetLinksRoute(
  app: Express,
  getEnv: () => AndroidAssetLinkEnv = () => process.env
): void {
  app.get('/.well-known/assetlinks.json', async (req: Request, res: Response) => {
    const host = req.get('host') || 'localhost';
    const webReq = new globalThis.Request(`${req.protocol}://${host}${req.originalUrl}`, {
      method: 'GET',
    });
    const env = getEnv();
    const webRes = await handleAssetLinks(webReq, {
      ANDROID_PACKAGE_NAME: env.ANDROID_PACKAGE_NAME,
      ANDROID_SHA256_FINGERPRINTS: env.ANDROID_SHA256_FINGERPRINTS,
    });
    res.status(webRes.status);
    webRes.headers.forEach((value, key) => {
      res.setHeader(key, value);
    });
    const bodyText = await webRes.text();
    if (bodyText.length === 0) {
      res.end();
      return;
    }
    res.send(bodyText);
  });
}
