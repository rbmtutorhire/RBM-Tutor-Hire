import type { LegalCurrentResponse, LegalDocument } from '@rbm/contracts';

import type { legal_documents, Prisma } from '../generated/prisma/client.js';
import { ApiError } from './errors.js';

type LegalReader = Pick<Prisma.TransactionClient, 'legal_documents'>;

export type CurrentLegalDocuments = {
  terms: legal_documents;
  privacy: legal_documents;
};

async function currentDocument(client: LegalReader, documentType: 'terms' | 'privacy', now: Date) {
  const document = await client.legal_documents.findFirst({
    where: {
      document_type: documentType,
      effective_at: { lte: now },
    },
    orderBy: [{ effective_at: 'desc' }, { created_at: 'desc' }],
  });

  if (document === null) {
    throw new ApiError('INTERNAL_ERROR', 'Current legal documents are not configured.');
  }

  return document;
}

export async function getCurrentLegalDocuments(
  client: LegalReader,
  now: Date = new Date(),
): Promise<CurrentLegalDocuments> {
  const terms = await currentDocument(client, 'terms', now);
  const privacy = await currentDocument(client, 'privacy', now);

  return { terms, privacy };
}

function serialize(document: CurrentLegalDocuments['terms']): LegalDocument {
  return {
    version: document.version,
    url: document.url,
    effective_at: document.effective_at.toISOString(),
    content_hash: document.content_hash,
  };
}

export function serializeLegalDocuments(documents: CurrentLegalDocuments): LegalCurrentResponse {
  return {
    terms: serialize(documents.terms),
    privacy: serialize(documents.privacy),
  };
}
