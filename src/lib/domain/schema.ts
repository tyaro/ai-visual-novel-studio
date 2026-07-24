import Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import projectSchema from "../../../schemas/project-v1.schema.json";
import type { Project } from "./types";

export interface ProjectSchemaIssue {
  path: string;
  message: string;
}

export type ProjectSchemaResult =
  | { ok: true; project: Project }
  | { ok: false; issues: ProjectSchemaIssue[] };

const ajv = new Ajv2020({ allErrors: true, strict: false, validateFormats: false });
const validateProjectSchema = ajv.compile(projectSchema) as ValidateFunction<Project>;

export function parseProject(input: unknown): ProjectSchemaResult {
  if (validateProjectSchema(input)) {
    return { ok: true, project: structuredClone(input) };
  }
  return {
    ok: false,
    issues: (validateProjectSchema.errors ?? []).map(formatIssue),
  };
}

export function assertProject(input: unknown): Project {
  const result = parseProject(input);
  if (result.ok) return result.project;
  throw new Error(result.issues.map((issue) => `${issue.path}: ${issue.message}`).join(" / "));
}

function formatIssue(error: ErrorObject): ProjectSchemaIssue {
  return {
    path: error.instancePath || "/",
    message: error.message ?? "スキーマに一致しません。",
  };
}
