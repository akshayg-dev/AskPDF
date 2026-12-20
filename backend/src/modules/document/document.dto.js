import { z } from 'zod';

export const renameDocumentDto = z.object({ title: z.string().trim().min(1).max(200) });

export const paginationDto = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const documentIdDto = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, 'Document id is invalid') });
