import { inspectProject, type ProjectFinding } from "./inspector";
import type { Project } from "./types";

export interface BuildReadiness {
  findings: ProjectFinding[];
  errors: ProjectFinding[];
  warnings: ProjectFinding[];
  information: ProjectFinding[];
}

export function assessBuildReadiness(project: Project): BuildReadiness {
  const findings = inspectProject(project);
  return {
    findings,
    errors: findings.filter((finding) => finding.severity === "error"),
    warnings: findings.filter((finding) => finding.severity === "warning"),
    information: findings.filter((finding) => finding.severity === "info"),
  };
}

export function canStartBuild(
  readiness: BuildReadiness,
  warningsAcknowledged: boolean,
): boolean {
  return (
    readiness.errors.length === 0 &&
    (readiness.warnings.length === 0 || warningsAcknowledged)
  );
}
