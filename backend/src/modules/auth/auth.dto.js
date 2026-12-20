import { z } from 'zod';

const bcryptPasswordSchema = z.string().max(128)
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password must not exceed 72 UTF-8 bytes');

const passwordSchema = bcryptPasswordSchema.min(10)
  .regex(/[A-Za-z]/, 'Password must include a letter')
  .regex(/[0-9]/, 'Password must include a number');

export const registerDto = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: passwordSchema,
});

export const loginDto = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: bcryptPasswordSchema.min(1),
});

export const changePasswordDto = z.object({
  currentPassword: bcryptPasswordSchema.min(1),
  newPassword: passwordSchema,
});

export const updateUserDto = z.object({ name: z.string().trim().min(2).max(80) });
