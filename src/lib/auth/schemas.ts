import { z } from 'zod';

export const signUpSchema = z.object({
    email: z.string().trim().min(3).max(254).email('Enter a valid email address.'),
    password: z.string().min(1).max(200),
    name: z.string().trim().max(80).optional(),
});

export const signInSchema = z.object({
    email: z.string().trim().min(3).max(254),
    password: z.string().min(1).max(200),
});

export const adminPlanSchema = z
    .object({
        userId: z.string().uuid(),
        plan: z.enum(['free', 'pro']).optional(),
        disabled: z.boolean().optional(),
    })
    .refine((value) => value.plan !== undefined || value.disabled !== undefined, {
        message: 'Nothing to update.',
    });
