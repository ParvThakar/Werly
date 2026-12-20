export type StorageErrorCode =
  | "UNAVAILABLE"
  | "QUOTA_EXCEEDED"
  | "TRANSACTION_FAILED"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "INVALID_IMAGE";

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly cause?: unknown;

  constructor(code: StorageErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.cause = cause;
  }
}

export function classifyDomError(error: unknown, fallbackMessage: string): StorageError {
  if (error instanceof StorageError) {
    return error;
  }
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  const message =
    error instanceof Error && error.message ? error.message : fallbackMessage;

  if (
    name === "QuotaExceededError" ||
    message.toLowerCase().includes("quota")
  ) {
    return new StorageError(
      "QUOTA_EXCEEDED",
      "Browser storage quota exceeded. Delete older snapshots in Library to free space.",
      error,
    );
  }
  if (name === "AbortError" || name === "TransactionInactiveError") {
    return new StorageError(
      "TRANSACTION_FAILED",
      `Storage transaction failed: ${message}`,
      error,
    );
  }
  return new StorageError("TRANSACTION_FAILED", message, error);
}
