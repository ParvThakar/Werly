import { SNAPSHOT_SCHEMA_VERSION, type Snapshot } from "../types/snapshot";

export type SnapshotValidationResult =
  | { valid: true; snapshot: Snapshot }
  | { valid: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isValidIsoDate(value: unknown): boolean {
  if (!isNonEmptyString(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

function validateBounds(bounds: unknown, prefix: string, errors: string[]) {
  if (!isRecord(bounds)) {
    errors.push(`${prefix}.bounds must be an object.`);
    return;
  }
  for (const field of ["x", "y", "docX", "docY"] as const) {
    if (!isFiniteNumber(bounds[field])) {
      errors.push(`${prefix}.bounds.${field} must be a finite number.`);
    }
  }
  for (const field of ["width", "height"] as const) {
    if (!isNonNegativeNumber(bounds[field])) {
      errors.push(`${prefix}.bounds.${field} must be a non-negative number.`);
    }
  }
}

/**
 * Runtime validator for Snapshot records. Ensures malformed or incompatible
 * records fail visibly rather than silently propagating invalid data.
 */
export function validateSnapshot(input: unknown): SnapshotValidationResult {
  const errors: string[] = [];

  if (!isRecord(input)) {
    return { valid: false, errors: ["Snapshot must be a non-null object."] };
  }

  if (!isNonEmptyString(input.id)) {
    errors.push("snapshot.id must be a non-empty string.");
  }

  if (input.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    errors.push(
      `snapshot.schemaVersion must equal ${SNAPSHOT_SCHEMA_VERSION}.`,
    );
  }

  for (const field of ["url", "normalizedUrl", "domain", "title"] as const) {
    if (typeof input[field] !== "string") {
      errors.push(`snapshot.${field} must be a string.`);
    }
  }

  if (!isNonEmptyString(input.url)) {
    errors.push("snapshot.url must be non-empty.");
  }

  if (!isValidIsoDate(input.capturedAt)) {
    errors.push("snapshot.capturedAt must be a valid ISO 8601 timestamp.");
  }

  // viewport
  if (!isRecord(input.viewport)) {
    errors.push("snapshot.viewport must be an object.");
  } else {
    if (!isNonNegativeNumber(input.viewport.width)) {
      errors.push("snapshot.viewport.width must be a non-negative number.");
    }
    if (!isNonNegativeNumber(input.viewport.height)) {
      errors.push("snapshot.viewport.height must be a non-negative number.");
    }
    if (
      !isFiniteNumber(input.viewport.devicePixelRatio) ||
      input.viewport.devicePixelRatio <= 0
    ) {
      errors.push("snapshot.viewport.devicePixelRatio must be > 0.");
    }
  }

  // document
  if (!isRecord(input.document)) {
    errors.push("snapshot.document must be an object.");
  } else {
    if (!isNonNegativeNumber(input.document.width)) {
      errors.push("snapshot.document.width must be a non-negative number.");
    }
    if (!isNonNegativeNumber(input.document.height)) {
      errors.push("snapshot.document.height must be a non-negative number.");
    }
  }

  // screenshot
  if (!isRecord(input.screenshot)) {
    errors.push("snapshot.screenshot must be an object.");
  } else {
    if (!isNonEmptyString(input.screenshot.storageKey)) {
      errors.push("snapshot.screenshot.storageKey must be a non-empty string.");
    }
    if (!isNonEmptyString(input.screenshot.mimeType)) {
      errors.push("snapshot.screenshot.mimeType must be a non-empty string.");
    }
    if (!isNonNegativeNumber(input.screenshot.width)) {
      errors.push("snapshot.screenshot.width must be a non-negative number.");
    }
    if (!isNonNegativeNumber(input.screenshot.height)) {
      errors.push("snapshot.screenshot.height must be a non-negative number.");
    }
    if (
      input.screenshot.scope !== "visible-viewport" &&
      input.screenshot.scope !== "full-page"
    ) {
      errors.push(
        'snapshot.screenshot.scope must be "visible-viewport" or "full-page".',
      );
    }
  }

  // dom
  let elementCount = 0;
  if (!isRecord(input.dom)) {
    errors.push("snapshot.dom must be an object.");
  } else {
    if (input.dom.coordinateSystem !== "viewport-and-document-css-px") {
      errors.push("snapshot.dom.coordinateSystem is invalid.");
    }
    if (
      !isRecord(input.dom.scroll) ||
      !isFiniteNumber(input.dom.scroll.x) ||
      !isFiniteNumber(input.dom.scroll.y)
    ) {
      errors.push("snapshot.dom.scroll must have finite x and y numbers.");
    }
    if (!isStringArray(input.dom.rootElementIds)) {
      errors.push("snapshot.dom.rootElementIds must be a string array.");
    }
    if (!isStringArray(input.dom.warnings)) {
      errors.push("snapshot.dom.warnings must be a string array.");
    }
    if (typeof input.dom.truncated !== "boolean") {
      errors.push("snapshot.dom.truncated must be a boolean.");
    }
    for (const countField of [
      "iframeCount",
      "crossOriginIframeCount",
      "canvasCount",
      "formControlsExcluded",
    ] as const) {
      if (!isNonNegativeNumber(input.dom[countField])) {
        errors.push(
          `snapshot.dom.${countField} must be a non-negative number.`,
        );
      }
    }
    if (!Array.isArray(input.dom.elements)) {
      errors.push("snapshot.dom.elements must be an array.");
    } else {
      elementCount = input.dom.elements.length;
      const seenIds = new Set<string>();
      for (let i = 0; i < input.dom.elements.length; i++) {
        const el = input.dom.elements[i];
        const prefix = `snapshot.dom.elements[${i}]`;
        if (!isRecord(el)) {
          errors.push(`${prefix} must be an object.`);
          continue;
        }
        if (!isNonEmptyString(el.id)) {
          errors.push(`${prefix}.id must be a non-empty string.`);
        } else if (seenIds.has(el.id)) {
          errors.push(`${prefix}.id "${el.id}" is duplicated.`);
        } else {
          seenIds.add(el.id);
        }
        if (el.parentId !== null && typeof el.parentId !== "string") {
          errors.push(`${prefix}.parentId must be a string or null.`);
        }
        if (!isStringArray(el.childIds)) {
          errors.push(`${prefix}.childIds must be a string array.`);
        }
        if (!isNonEmptyString(el.tagName)) {
          errors.push(`${prefix}.tagName must be a non-empty string.`);
        }
        if (typeof el.text !== "string") {
          errors.push(`${prefix}.text must be a string.`);
        }
        if (typeof el.visible !== "boolean") {
          errors.push(`${prefix}.visible must be a boolean.`);
        }
        if (!isNonEmptyString(el.fingerprint)) {
          errors.push(`${prefix}.fingerprint must be a non-empty string.`);
        }
        if (!isRecord(el.styles)) {
          errors.push(`${prefix}.styles must be an object.`);
        }
        if (!Array.isArray(el.assets)) {
          errors.push(`${prefix}.assets must be an array.`);
        }
        validateBounds(el.bounds, prefix, errors);
      }
    }
  }

  // extraction
  if (!isRecord(input.extraction)) {
    errors.push("snapshot.extraction must be an object.");
  } else {
    if (
      input.extraction.status !== "complete" &&
      input.extraction.status !== "partial"
    ) {
      errors.push('snapshot.extraction.status must be "complete" or "partial".');
    }
    if (!isStringArray(input.extraction.warnings)) {
      errors.push("snapshot.extraction.warnings must be a string array.");
    }
    if (!isNonNegativeNumber(input.extraction.elementCount)) {
      errors.push(
        "snapshot.extraction.elementCount must be a non-negative number.",
      );
    } else if (
      isRecord(input.dom) &&
      Array.isArray(input.dom.elements) &&
      input.extraction.elementCount !== elementCount
    ) {
      errors.push(
        "snapshot.extraction.elementCount must match snapshot.dom.elements.length.",
      );
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, snapshot: input as unknown as Snapshot };
}
