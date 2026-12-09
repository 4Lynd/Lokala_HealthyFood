import type { Env } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { OpenAPIHono, z } from '@hono/zod-openapi';

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export const bearerSecurity = [{ bearerAuth: [] }];

export function jsonErrorResponse(description: string) {
  return {
    description,
    content: {
      'application/json': {
        schema: ErrorResponseSchema,
      },
    },
  };
}

export function createOpenAPIApp<E extends Env = Env>(): OpenAPIHono<E> {
  const app = new OpenAPIHono<E>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: result.error.issues[0]?.message ?? 'Input tidak valid',
            },
          },
          400,
        );
      }
    },
  });

  app.onError((err, c) => {
    if (err instanceof HTTPException && err.status === 400) {
      return c.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Body JSON tidak valid' } },
        400,
      );
    }
    return c.json(
      { error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server' } },
      500,
    );
  });

  return app;
}
