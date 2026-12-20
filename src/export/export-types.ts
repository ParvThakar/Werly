export type ExportWorkflow =
  | "create-from-reference"
  | "update-existing-project";

export interface ExportFileEntry {
  path: string;
  mimeType: string;
  bytes: Uint8Array;
  description: string;
}

export interface ExportPackage {
  rootFolder: string;
  workflow: ExportWorkflow;
  createdAt: string;
  sourceSnapshotIds: string[];
  comparisonId: string | null;
  files: ExportFileEntry[];
  omittedFiles: Array<{ path: string; reason: string }>;
}
