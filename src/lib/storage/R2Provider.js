import "server-only";
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl as presignUrl } from "@aws-sdk/s3-request-presigner";
import { StorageProvider } from "@/lib/storage/StorageProvider";

/**
 * Cloudflare R2 — S3-API-compatible, so this reuses @aws-sdk/client-s3
 * with R2's own endpoint instead of AWS's. Exists because LocalProvider's
 * files live on the app server's own disk under a gitignored `.storage`
 * folder, which is NOT guaranteed to survive every redeploy — R2 is
 * external storage, so uploaded resources/session media stay put no
 * matter what happens to the app's own filesystem on the next deploy.
 */
export class R2Provider extends StorageProvider {
  constructor() {
    super();
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
    if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
      throw new Error("R2Provider requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET — not configured.");
    }
    this.bucket = R2_BUCKET;
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
  }

  async upload(buffer, key, mimeType) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buffer, ContentType: mimeType }));
    return { key, provider: "r2" };
  }

  async delete(key) {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (err) {
      if (err.name !== "NoSuchKey") throw err;
    }
  }

  // `disposition` matches LocalProvider's signature for interface parity
  // (StorageService callers never need to know which provider is active);
  // ResponseContentDisposition bakes the same inline/attachment choice
  // into R2's own response headers instead of a separate app route.
  async getSignedUrl(key, expiresInSeconds = 300, disposition = "attachment") {
    const fileName = key.split("/").pop();
    const command = new GetObjectCommand({
      Bucket: this.bucket, Key: key,
      ResponseContentDisposition: `${disposition}; filename="${fileName}"`,
    });
    return presignUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  // R2's presigned URLs already require no session/cookies to fetch — a
  // third-party embed (Office Online Viewer) can use the exact same URL
  // LocalProvider needs a separate no-session route for.
  async getPublicSignedUrl(key, expiresInSeconds = 600, disposition = "inline") {
    return this.getSignedUrl(key, expiresInSeconds, disposition);
  }

  /** Reads the raw bytes directly — for callers that serve a file
   * themselves (e.g. a public share route whose own unguessable token IS
   * the authorization), same contract as LocalProvider.getBuffer. */
  async getBuffer(key) {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const chunks = [];
    for await (const chunk of res.Body) chunks.push(chunk);
    return Buffer.concat(chunks);
  }

  async exists(key) {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (err) {
      if (err.name === "NotFound" || err.$metadata?.httpStatusCode === 404) return false;
      throw err;
    }
  }
}
