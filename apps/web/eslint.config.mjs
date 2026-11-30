import path from "node:path";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const WEB_ROOT = path.resolve(import.meta.dirname);
const API_CLIENT_PATH = path.resolve(WEB_ROOT, "lib/api.ts");
const ALL_JS_TS_FILES = ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"];
const TS_FILES = ["**/*.{ts,tsx,mts,cts}"];

const GLOBAL_OBJECTS = new Set(["globalThis", "window", "self", "global"]);
const PROTECTED_GUARDRAIL_RULES = new Set([
  "no-restricted-imports",
  "@typescript-eslint/ban-ts-comment",
]);

/** Mensagens de supressão coletadas via AST para reemissão no postprocess sem serem silenciadas por eslint-disable irrestrito. */
const pendingDisableViolations = new Map();

function isInsideWebRoot(targetPath) {
  const rel = path.relative(WEB_ROOT, targetPath);
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function getEscapeMessage(specifier, filename) {
  const normalized = specifier.replace(/\\/g, "/");

  if (
    /^(?:apps\/api(?:\/|$)|@loja\/api(?:\/|$))/.test(normalized) ||
    /(?:^|\/)apps\/api(?:\/|$)/.test(normalized)
  ) {
    return `Import '${specifier}' viola a fronteira arquitetural: apps/web não pode importar de apps/api.`;
  }

  if (normalized.startsWith("@/")) {
    const resolvedAlias = path.resolve(WEB_ROOT, normalized.slice(2));
    if (!isInsideWebRoot(resolvedAlias)) {
      return `Import via alias '${specifier}' escapa da raiz de apps/web.`;
    }
    return null;
  }

  if (normalized.startsWith(".")) {
    const baseDir =
      filename && filename !== "<input>"
        ? path.dirname(path.resolve(WEB_ROOT, filename))
        : WEB_ROOT;
    const resolvedTarget = path.resolve(baseDir, normalized);
    if (!isInsideWebRoot(resolvedTarget)) {
      return `Import relativo '${specifier}' escapa da raiz de apps/web (proibido importar fora de apps/web ou de apps/api).`;
    }
  }

  return null;
}

function isLocallyBound(sourceCode, node, name) {
  let scope = sourceCode.getScope(node);
  while (scope) {
    const variable = scope.set.get(name);
    if (variable && variable.defs.length > 0) {
      return true;
    }
    scope = scope.upper;
  }
  return false;
}

function isFetchIdentifierReference(node) {
  const parent = node.parent;
  if (!parent) return false;

  if (parent.type === "UnaryExpression" && parent.operator === "typeof") {
    return false;
  }
  if (parent.type === "MemberExpression" && !parent.computed && parent.property === node) {
    return false;
  }
  if (parent.type === "Property" && !parent.computed && parent.key === node) {
    return false;
  }
  if (
    (parent.type === "VariableDeclarator" && parent.id === node) ||
    (parent.type === "FunctionDeclaration" && parent.id === node) ||
    (parent.type === "FunctionExpression" && parent.id === node) ||
    (parent.type === "ImportSpecifier" && parent.local === node) ||
    (parent.type === "ImportDefaultSpecifier" && parent.local === node)
  ) {
    return false;
  }
  if (parent.type.startsWith("TS")) {
    return false;
  }

  return true;
}

function parseDisableComment(commentText) {
  const trimmed = commentText.trim();
  const disableMatch = trimmed.match(/^(eslint-disable(?:-next-line|-line)?)(?:\s+([\s\S]*))?$/);
  if (disableMatch) {
    const directive = disableMatch[1];
    const rest = (disableMatch[2] ?? "").trim();

    let rulesPart = "";
    let description = "";
    if (rest.startsWith("--")) {
      description = rest.slice(2).trim();
    } else {
      const sepMatch = rest.match(/^([\s\S]*?)\s+--(?:\s+([\s\S]*))?$/);
      if (sepMatch) {
        rulesPart = (sepMatch[1] ?? "").trim();
        description = (sepMatch[2] ?? "").trim();
      } else {
        rulesPart = rest;
      }
    }

    if (!rulesPart) {
      return `Supressão '${directive}' deve listar explicitamente as regras (proibido eslint-disable irrestrito).`;
    }

    const rules = rulesPart
      .split(",")
      .map((rule) => rule.trim())
      .filter(Boolean);

    for (const rule of rules) {
      if (rule.startsWith("guardrails/") || PROTECTED_GUARDRAIL_RULES.has(rule)) {
        return `Proibido suprimir regra de guarda arquitetural/anti-supressão '${rule}'.`;
      }
    }

    if (description.length < 5) {
      return `Supressão '${directive}' exige justificativa após ' -- ' (mínimo 5 caracteres).`;
    }

    return null;
  }

  if (/^eslint(?:\s|$)/.test(trimmed) && !/^eslint-(?:disable|enable)(?:\s|$)/.test(trimmed)) {
    return "Configuração inline '/* eslint ... */' é proibida em apps/web; configure em eslint.config.mjs.";
  }

  return null;
}

const guardrailsPlugin = {
  rules: {
    "no-escape-web-root": {
      meta: {
        type: "problem",
        docs: {
          description: "Bloqueia imports de apps/api/** ou caminhos relativos que escapem de apps/web/",
        },
        schema: [],
      },
      create(context) {
        function checkLiteral(node, literalNode) {
          if (!literalNode || literalNode.type !== "Literal" || typeof literalNode.value !== "string") {
            return;
          }
          const message = getEscapeMessage(literalNode.value, context.filename);
          if (message) {
            context.report({ node: literalNode, message });
          }
        }

        return {
          ImportDeclaration(node) {
            checkLiteral(node, node.source);
          },
          ExportNamedDeclaration(node) {
            if (node.source) checkLiteral(node, node.source);
          },
          ExportAllDeclaration(node) {
            checkLiteral(node, node.source);
          },
          ImportExpression(node) {
            checkLiteral(node, node.source);
          },
          CallExpression(node) {
            if (node.callee.type === "Identifier" && node.callee.name === "require") {
              checkLiteral(node, node.arguments[0]);
            }
          },
          TSImportEqualsDeclaration(node) {
            if (node.moduleReference?.type === "TSExternalModuleReference") {
              checkLiteral(node, node.moduleReference.expression);
            }
          },
        };
      },
    },

    "no-fetch-outside-api": {
      meta: {
        type: "problem",
        docs: {
          description: "Restringe fetch() global exclusivamente a lib/api.ts (API-17)",
        },
        schema: [],
      },
      create(context) {
        const resolvedFile =
          context.filename && context.filename !== "<input>"
            ? path.resolve(WEB_ROOT, context.filename)
            : null;

        if (resolvedFile === API_CLIENT_PATH) {
          return {};
        }

        const sourceCode = context.sourceCode;
        const message = "fetch() global é proibido fora de lib/api.ts (API-17); centralize chamadas HTTP em lib/api.ts.";

        return {
          Identifier(node) {
            if (node.name !== "fetch") return;
            if (!isFetchIdentifierReference(node)) return;
            if (isLocallyBound(sourceCode, node, "fetch")) return;
            context.report({ node, message });
          },
          MemberExpression(node) {
            if (node.object.type !== "Identifier" || !GLOBAL_OBJECTS.has(node.object.name)) {
              return;
            }
            const isFetchProp =
              (!node.computed && node.property.type === "Identifier" && node.property.name === "fetch") ||
              (node.computed && node.property.type === "Literal" && node.property.value === "fetch");
            if (!isFetchProp) return;
            if (isLocallyBound(sourceCode, node, node.object.name)) return;
            context.report({ node, message });
          },
        };
      },
    },

    "require-disable-description": {
      meta: {
        type: "problem",
        docs: {
          description: "Exige lista explícita de regras e justificativa em comentários eslint-disable",
        },
        schema: [],
      },
      create(context) {
        return {
          Program() {
            const violations = [];
            for (const comment of context.sourceCode.getAllComments()) {
              const message = parseDisableComment(comment.value);
              if (message) {
                violations.push({
                  ruleId: "guardrails/require-disable-description",
                  severity: 2,
                  message,
                  line: comment.loc.start.line,
                  column: comment.loc.start.column + 1,
                  endLine: comment.loc.end.line,
                  endColumn: comment.loc.end.column + 1,
                });
              }
            }
            if (violations.length > 0) {
              pendingDisableViolations.set(context.filename, violations);
            }
          },
        };
      },
    },
  },
};

const guardrailsProcessor = {
  preprocess(text, filename) {
    pendingDisableViolations.delete(filename);
    return [text];
  },
  postprocess(messages, filename) {
    const extra = pendingDisableViolations.get(filename) ?? [];
    pendingDisableViolations.delete(filename);
    return [...messages[0], ...extra];
  },
  supportsAutofix: true,
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    name: "web/guardrails-camada-0",
    files: ALL_JS_TS_FILES,
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
    plugins: {
      guardrails: guardrailsPlugin,
    },
    processor: guardrailsProcessor,
    rules: {
      "guardrails/no-escape-web-root": "error",
      "guardrails/no-fetch-outside-api": "error",
      "guardrails/require-disable-description": "error",
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["apps/api", "apps/api/*", "apps/api/**", "@loja/api", "@loja/api/*"],
              message: "Fronteira arquitetural: apps/web não pode importar módulos de apps/api.",
            },
          ],
        },
      ],
    },
  },
  {
    name: "web/guardrails-ts-anti-supressao",
    files: TS_FILES,
    rules: {
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": "allow-with-description",
          minimumDescriptionLength: 10,
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
