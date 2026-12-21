import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

export const askQuestionDto = z.object({
  question: z.string().trim().min(1).max(8000),
  conversationId: objectId.optional(),
  documentIds: z.array(objectId).min(1).max(25).optional().transform((ids) => ids ? [...new Set(ids)] : undefined),
});

export const conversationIdDto = z.object({ id: objectId });
export const renameConversationDto = z.object({ title: z.string().trim().min(1).max(160) });
export const pinConversationDto = z.object({ pinned: z.boolean() });
