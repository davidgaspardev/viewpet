/**
 * Blob storage facade for pet pictures.
 *
 * This module provides a backward-compatible API while implementing
 * dependency inversion. The actual storage implementation is determined
 * by `StorageProviderFactory` in `./storage/factory.ts`, which selects between:
 *
 * - LocalStorageProvider: writes to `public/uploads/` (development)
 * - S3StorageProvider: uploads to AWS S3 (production)
 * - Future providers: Cloudinary, R2, etc.
 *
 * High-level code (Server Actions, KVS) depends on this stable interface,
 * not on concrete storage implementations. This enables:
 *
 * - Easy swapping between storage backends
 * - Testing with mock providers
 * - Environment-specific configuration
 * - Zero changes to consuming code
 *
 * The KVS still stores only a string URL — image bytes never end up in
 * pets.json. Mirrors the production split: blobs in object storage, the
 * pointer in the KVS.
 */

import {
  StorageProviderFactory,
  SUPPORTED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  SaveImageException,
} from "./storage";
import type { SaveImageError } from "./storage";
import { validateImageUpload } from "./storage/interface";
import { detectImageMime, IMAGE_SIGNATURE_BYTES } from "./utils/image-type";

// Re-export types and constants for backward compatibility
export { SUPPORTED_IMAGE_MIMES, MAX_IMAGE_BYTES, SaveImageException };
export type { SaveImageError };

/**
 * Everything that can be wrong with a picture, checked without storing it.
 * Throws `SaveImageException`; resolves with the file under its real type.
 */
export async function checkPetImage(hashId: string, file: File): Promise<File> {
  validateImageUpload(hashId, file);

  // The declared type is the client's word: go by the content, and store the
  // file under the type it really is.
  const head = new Uint8Array(await file.slice(0, IMAGE_SIGNATURE_BYTES).arrayBuffer());
  const mime = detectImageMime(head);
  if (!mime) throw new SaveImageException("invalid_type");
  return mime === file.type ? file : new File([file], file.name, { type: mime });
}

/**
 * Persist an uploaded image and return the public URL to use in pets.json.
 * Throws `SaveImageException` for client-correctable problems.
 *
 * This is now a thin wrapper that delegates to the configured storage provider.
 * The provider is selected automatically based on environment variables.
 */
export async function savePetImage(
  hashId: string,
  file: File,
): Promise<string> {
  const verified = await checkPetImage(hashId, file);
  const provider = StorageProviderFactory.getInstance();
  return provider.saveImage(hashId, verified);
}
