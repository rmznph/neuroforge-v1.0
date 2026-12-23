import { z } from 'zod'

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  created_at: z.string(),
})

export const sessionSchema = z.object({
  access_token: z.string(),
  is_local: z.boolean().default(false),
  user: userSchema,
})

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
})

export type User = z.infer<typeof userSchema>
export type Session = z.infer<typeof sessionSchema>
export type Project = z.infer<typeof projectSchema>
