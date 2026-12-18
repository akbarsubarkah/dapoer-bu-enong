export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status = 400, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isHttpError(e: unknown): e is Error & { status: number; code?: string; details?: unknown } {
  return e instanceof Error && typeof (e as { status?: unknown }).status === "number";
}
