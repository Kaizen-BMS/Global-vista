import "server-only";
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl as presignUrl } from "@aws-sdk/s3-request-presigner";
import { StorageProvider } from "@/lib/storage/StorageProvider";

/**
 * Backblaze B2 — same S3-compatible API as R2 (exposed via B2's own
 * endpoint, e.g. https://s3.us-west-004.backblazeb2.com), reusing
 * @aws-sdk/client-s3 exactly like R2Provider. Exists as a card-free
 * alternative to R2: Cloudflare requires a payment method on file even
 * for R2's free tier, Backblaze B2's free tier (10GB storage) does not.
 */
export class B2Provider extends StorageProvider {
  constructor() {
    super();
    const { B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, B2_ENDPOINT } = process.env;
    if (!B2_KEY_ID || !B2_APPLICATION_KEY || !B2_BUCKET || !B2_ENDPOINT) {
      throw new Error("B2Provider requires B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, and B2_ENDPOINT — not configured.");
    }
    this.bucket = B2_BUCKET;
    // Accept the endpoint with or without a scheme (Backblaze's own
    // dashboard shows it bare, e.g. "s3.us-east-005.backblazeb2.com").
    // Unlike R2 (region is always "auto"), B2's S3-compatible API expects
    // the real region embedded in the endpoint host, so it's parsed out
    // here rather than hardcoded.
    const endpoint = /^https?:\/\//.test(B2_ENDPOINT) ? B2_ENDPOINT : `https://${B2_ENDPOINT}`;
    const regionMatch = B2_ENDPOINT.match(/^s3\.([^.]+)\./);
    this.client = new S3Client({
      region: regionMatch ? regionMatch[1] : "us-east-005",
      endpoint,
      credentials: { accessKeyId: B2_KEY_ID, secretAccessKey: B2_APPLICATION_KEY },
    });
  }

  async upload(buffer, key, mimeType) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buffer, ContentType: mimeType }));
    return { key, provider: "b2" };
  }

  async delete(key) {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (err) {
      if (err.name !== "NoSuchKey") throw err;
    }
  }

  async getSignedUrl(key, expiresInSeconds = 300, disposition = "attachment") {
    const fileName = key.split("/").pop();
    const command = new GetObjectCommand({
      Bucket: this.bucket, Key: key,
      ResponseContentDisposition: `${disposition}; filename="${fileName}"`,
    });
    return presignUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async getPublicSignedUrl(key, expiresInSeconds = 600, disposition = "inline") {
    return this.getSignedUrl(key, expiresInSeconds, disposition);
  }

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
