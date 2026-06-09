export type TraceEventType =
  | "http"
  | "https"
  | "fs_read"
  | "fs_write"
  | "child_process"
  | "eval"
  | "env_access";

export interface TraceEvent {
  type: TraceEventType;
  detail: string;
  timestamp: number;
}

export type Severity = "error" | "warning" | "info";

export interface Finding {
  severity: Severity;
  category: string;
  message: string;
  detail?: string;
}

export interface PackageInfo {
  name: string;
  version: string;
  description: string;
  main: string;
  hasInstallScript: boolean;
}
