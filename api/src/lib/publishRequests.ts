/**
 * Publish requests in storage (shared/src/publishRequests.ts): one per document at most, beside
 * its draft, `templates/{id}/publish-request.json`. Deleting a template deletes everything under
 * its id, its request included.
 */
import { blobNames, CONTAINERS, PublishRequestSchema, type PublishRequest } from '@modig/shared';
import {
  containerClient,
  ensureStorage,
  listBlobNames,
  readJson,
  writeJson,
  type WriteConditions,
} from './storage';

const { templates } = CONTAINERS;

/** The request for a document, with its ETag, or null when there is none. */
export async function loadPublishRequest(
  templateId: string,
): Promise<{ data: PublishRequest; etag: string } | null> {
  return readJson(templates, blobNames.templatePublishRequest(templateId), PublishRequestSchema);
}

export async function writePublishRequest(
  request: PublishRequest,
  conditions: WriteConditions = {},
): Promise<string> {
  return writeJson(
    templates,
    blobNames.templatePublishRequest(request.templateId),
    request,
    conditions,
  );
}

/** Deletes a document's request; false when it had none. */
export async function deletePublishRequest(templateId: string): Promise<boolean> {
  await ensureStorage();
  const deleted = await containerClient(templates)
    .getBlobClient(blobNames.templatePublishRequest(templateId))
    .deleteIfExists();
  return deleted.succeeded;
}

/** Every request there is, waiting or sent back. */
export async function loadPublishRequests(): Promise<PublishRequest[]> {
  const ids = (await listBlobNames(templates)).flatMap((name) => {
    const id = blobNames.templatePublishRequestPattern.exec(name)?.[1];
    return id ? [id] : [];
  });
  const loaded = await Promise.all(ids.map((id) => loadPublishRequest(id)));
  return loaded.flatMap((stored) => (stored ? [stored.data] : []));
}
