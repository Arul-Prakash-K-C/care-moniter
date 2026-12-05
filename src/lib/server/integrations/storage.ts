import type { IntegrationResult } from '$lib/server/integrations';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getServerEnv } from '$lib/server/config/env';
import { safeLog } from '$lib/server/logging';
import { AppError } from '$lib/server/errors';
import {
	DeleteObjectCommand,
	GetObjectCommand,
	HeadObjectCommand,
	PutObjectCommand,
	S3Client,
	type S3ClientConfig
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type PrivateObjectRef = { bucket: string; key: string; version?: string };
export type ObjectMetadata = { contentType: string; byteSize: number; checksum?: string };
export type PrivateObject = { body: Uint8Array; metadata: ObjectMetadata };
/** How the browser should treat a signed link: open it in place, or save it under a filename. */
export type DownloadDisposition = { type: 'inline' } | { type: 'attachment'; filename: string };

/** Private-by-default object storage port. Never expose public URLs. */
export interface ObjectStorageProvider {
	upload(
		ref: PrivateObjectRef,
		body: Uint8Array,
		metadata: ObjectMetadata
	): Promise<IntegrationResult<void>>;
	getMetadata(ref: PrivateObjectRef): Promise<IntegrationResult<ObjectMetadata>>;
	download(ref: PrivateObjectRef): Promise<IntegrationResult<PrivateObject>>;
	createAuthorizedDownload(
		ref: PrivateObjectRef,
		expiresInSeconds: number,
		disposition?: DownloadDisposition
	): Promise<IntegrationResult<{ url: string }>>;
	retire(ref: PrivateObjectRef): Promise<IntegrationResult<void>>;
	exists(ref: PrivateObjectRef): Promise<IntegrationResult<boolean>>;
}

function storageFailure(): IntegrationResult<never> {
	return { ok: false, code: 'storage_unavailable', retryable: true };
}

function contentDisposition(disposition: DownloadDisposition) {
	if (disposition.type === 'inline') return 'inline';
	// Plain ASCII fallback for old browsers, plus the RFC 5987 form for names with other characters.
	const ascii = disposition.filename.replace(/[^\x20-\x7e]|["\\]/g, '_');
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(disposition.filename)}`;
}

function httpStatus(error: unknown) {
	return (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
}

/** A missing object or bucket. HeadObject returns a bare 404, so the status counts too. */
function isMissingObject(error: unknown) {
	if (!(error instanceof Error)) return false;
	if (['NotFound', 'NoSuchKey', 'NoSuchBucket'].includes(error.name)) return true;
	return httpStatus(error) === 404;
}

class S3CompatibleObjectStorageProvider implements ObjectStorageProvider {
	private readonly client: S3Client;
	private readonly bucket: string;

	constructor(config: S3ClientConfig & { bucket: string }) {
		this.client = new S3Client(config);
		this.bucket = config.bucket;
	}

	async upload(ref: PrivateObjectRef, body: Uint8Array, metadata: ObjectMetadata) {
		try {
			await this.client.send(
				new PutObjectCommand({
					Bucket: ref.bucket,
					Key: ref.key,
					Body: body,
					ContentType: metadata.contentType,
					ContentLength: metadata.byteSize,
					Metadata: metadata.checksum ? { checksum: metadata.checksum } : undefined
				})
			);
			return { ok: true, value: undefined } as const;
		} catch (error) {
			safeLog('warn', 'Object storage upload failed', { errorName: (error as Error)?.name });
			return storageFailure();
		}
	}

	async getMetadata(ref: PrivateObjectRef): Promise<IntegrationResult<ObjectMetadata>> {
		try {
			const result = await this.client.send(
				new HeadObjectCommand({ Bucket: ref.bucket, Key: ref.key })
			);
			return {
				ok: true,
				value: {
					contentType: result.ContentType ?? 'application/octet-stream',
					byteSize: result.ContentLength ?? 0,
					checksum: result.ETag?.replaceAll('"', '')
				}
			} as const;
		} catch (error) {
			if (isMissingObject(error)) return { ok: false, code: 'not_found', retryable: false };
			// A record pointing at a bucket other than ours (e.g. one saved before storage was set up)
			// answers 403 and can never be read with these credentials, so treat it as missing.
			if (ref.bucket !== this.bucket && httpStatus(error) === 403)
				return { ok: false, code: 'not_found', retryable: false };
			safeLog('warn', 'Object storage metadata lookup failed', {
				errorName: (error as Error)?.name
			});
			return storageFailure();
		}
	}

	async download(ref: PrivateObjectRef): Promise<IntegrationResult<PrivateObject>> {
		try {
			const result = await this.client.send(
				new GetObjectCommand({ Bucket: ref.bucket, Key: ref.key })
			);
			if (!result.Body) return storageFailure();
			const body = await result.Body.transformToByteArray();
			return {
				ok: true,
				value: {
					body,
					metadata: {
						contentType: result.ContentType ?? 'application/octet-stream',
						byteSize: result.ContentLength ?? body.byteLength,
						checksum: result.ETag?.replaceAll('"', '')
					}
				}
			} as const;
		} catch (error) {
			// Never hand back an empty file as a success: callers would show or analyse a blank document.
			if (isMissingObject(error)) return { ok: false, code: 'not_found', retryable: false };
			safeLog('warn', 'Object storage download failed', { errorName: (error as Error)?.name });
			return storageFailure();
		}
	}

	async createAuthorizedDownload(
		ref: PrivateObjectRef,
		expiresInSeconds: number,
		disposition?: DownloadDisposition
	): Promise<IntegrationResult<{ url: string }>> {
		// Signing never contacts storage, so check the object first: otherwise a missing file
		// becomes a link that opens a raw storage error page in the browser.
		const present = await this.getMetadata(ref);
		if (!present.ok) return present;
		try {
			const expiresIn = Math.max(1, Math.min(expiresInSeconds, SIGNED_URL_SECONDS));
			const url = await getSignedUrl(
				this.client,
				new GetObjectCommand({
					Bucket: ref.bucket,
					Key: ref.key,
					ResponseContentDisposition: disposition && contentDisposition(disposition)
				}),
				{ expiresIn }
			);
			return { ok: true, value: { url } } as const;
		} catch (error) {
			safeLog('warn', 'Object storage signed URL failed', { errorName: (error as Error)?.name });
			return storageFailure();
		}
	}

	async retire(ref: PrivateObjectRef) {
		try {
			await this.client.send(new DeleteObjectCommand({ Bucket: ref.bucket, Key: ref.key }));
			return { ok: true, value: undefined } as const;
		} catch {
			return { ok: true, value: undefined } as const;
		}
	}

	async exists(ref: PrivateObjectRef): Promise<IntegrationResult<boolean>> {
		const result = await this.getMetadata(ref);
		return result.ok
			? ({ ok: true, value: true } as const)
			: result.code === 'not_found'
				? ({ ok: true, value: false } as const)
				: result;
	}
}

/** Signed links last at most 5 minutes and open inline. */
export const SIGNED_URL_SECONDS = 300;

/** Object key for one stored page (or voice note when pageNo is 0). Never contains file names. */
export function careStorageKey(circleId: string, documentId: string, pageNo: number, ext: string) {
	const safeExtension = ext
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '')
		.slice(0, 8);
	return `circles/${circleId}/documents/${documentId}/page-${pageNo}${safeExtension ? `.${safeExtension}` : ''}`;
}

/**
 * Development and test storage under `.data/storage`. It has no signed URLs:
 * createAuthorizedDownload returns `signed_url_unsupported`, so callers stream bytes through a
 * server endpoint that re-checks access (which they must support anyway).
 */
export class LocalDiskObjectStorageProvider implements ObjectStorageProvider {
	constructor(private readonly root: string) {}

	private file(ref: PrivateObjectRef) {
		const resolved = path.resolve(this.root, ref.key);
		// Keys come from careStorageKey, but never let one escape the storage root.
		if (!resolved.startsWith(path.resolve(this.root) + path.sep))
			throw new Error('Storage key escapes the storage root.');
		return resolved;
	}

	async upload(ref: PrivateObjectRef, body: Uint8Array, metadata: ObjectMetadata) {
		try {
			const target = this.file(ref);
			await mkdir(path.dirname(target), { recursive: true });
			await writeFile(target, body);
			await writeFile(`${target}.meta.json`, JSON.stringify(metadata));
			return { ok: true, value: undefined } as const;
		} catch {
			return storageFailure();
		}
	}

	async getMetadata(ref: PrivateObjectRef): Promise<IntegrationResult<ObjectMetadata>> {
		try {
			const target = this.file(ref);
			await stat(target);
			return { ok: true, value: JSON.parse(await readFile(`${target}.meta.json`, 'utf8')) };
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === 'ENOENT')
				return { ok: false, code: 'not_found', retryable: false };
			return storageFailure();
		}
	}

	async download(ref: PrivateObjectRef): Promise<IntegrationResult<PrivateObject>> {
		const metadata = await this.getMetadata(ref);
		if (!metadata.ok) return metadata;
		try {
			const body = new Uint8Array(await readFile(this.file(ref)));
			return { ok: true, value: { body, metadata: metadata.value } };
		} catch {
			return storageFailure();
		}
	}

	async createAuthorizedDownload(): Promise<IntegrationResult<{ url: string }>> {
		return { ok: false, code: 'signed_url_unsupported', retryable: false };
	}

	async retire(ref: PrivateObjectRef) {
		try {
			const target = this.file(ref);
			await rm(target, { force: true });
			await rm(`${target}.meta.json`, { force: true });
		} catch {
			// Retiring is best effort, like the S3 adapter.
		}
		return { ok: true, value: undefined } as const;
	}

	async exists(ref: PrivateObjectRef): Promise<IntegrationResult<boolean>> {
		const result = await this.getMetadata(ref);
		return result.ok
			? ({ ok: true, value: true } as const)
			: result.code === 'not_found'
				? ({ ok: true, value: false } as const)
				: result;
	}
}

/**
 * S3 when the bucket is configured. Without a bucket, a local-disk adapter outside production
 * only; production refuses (env validation also requires the bucket there).
 */
export function getObjectStorageProvider(): ObjectStorageProvider {
	const env = getServerEnv();
	if (env.STORAGE_BUCKET && env.STORAGE_ACCESS_KEY_ID && env.STORAGE_SECRET_ACCESS_KEY) {
		return new S3CompatibleObjectStorageProvider({
			region: env.STORAGE_REGION || 'ap-south-1',
			endpoint: env.STORAGE_ENDPOINT,
			forcePathStyle: env.STORAGE_FORCE_PATH_STYLE === 'true',
			credentials: {
				accessKeyId: env.STORAGE_ACCESS_KEY_ID,
				secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY
			},
			bucket: env.STORAGE_BUCKET
		});
	}
	if (process.env.NODE_ENV === 'production')
		throw new AppError('INTEGRATION_FAILURE', 'Private storage is not configured.', {
			safeMessage: 'File storage is not set up yet, so files cannot be uploaded or opened.'
		});
	return new LocalDiskObjectStorageProvider(path.resolve('.data/storage'));
}

/** The bucket name to put in PrivateObjectRef for the active provider. */
export function storageBucket() {
	return getServerEnv().STORAGE_BUCKET ?? 'local';
}
