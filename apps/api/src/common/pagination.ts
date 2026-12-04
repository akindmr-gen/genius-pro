import { z } from "zod";
import { BadRequestException } from "@nestjs/common";

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export function parse<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new BadRequestException(r.error.flatten());
  return r.data;
}

export const paged = <T>(items: T[], total: number, page: number, pageSize: number) => ({ items, total, page, pageSize });
