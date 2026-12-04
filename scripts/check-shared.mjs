import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const result = await Promise.all(
    entries
      .filter(
        (entry) =>
          !["node_modules", "dist", ".expo", ".turbo", "build", "out", "coverage"].includes(
            entry.name,
          ),
      )
      .map((entry) =>
        entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
      ),
  );
  return result.flat().filter((file) => /\.[cm]?[jt]sx?$/.test(file));
}
function declarations(statement) {
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations
      .filter((node) => ts.isIdentifier(node.name))
      .map((node) => node.name.text);
  return statement.name && ts.isIdentifier(statement.name) ? [statement.name.text] : [];
}
const exported = new Set();
for (const file of await files(path.join(root, "packages"))) {
  if (/\.test\./.test(file)) continue;
  const source = ts.createSourceFile(
    file,
    await readFile(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const statement of source.statements) {
    if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      for (const name of declarations(statement)) exported.add(name);
    }
  }
}
const failures = [];
// Existing main-branch web scaffold uses a different decimal presentation model.
// Keep this exact baseline visible until a reviewed @pos/domain adapter replaces
// it. Do not exempt new files, names, or transport schema duplication.
const legacyTypeNames = new Map([
  ["apps/web/src/utils/taxCalculator.ts", new Set(["SupplyType", "InvoiceTotals"])],
]);
const nativeDialog = "packages/ui/src/components/DialogSurface.tsx";
const manualPopoverOwners = new Set([
  "packages/ui/src/components/PopoverPanel.tsx",
  "packages/ui/src/components/Toaster.tsx", // Notifications use their own top-layer lifecycle.
  "packages/ui/src/workspace/settings/invoice/InvoiceAssetSelect.tsx", // Existing settings-owned consumer.
]);
const migratedTableClasses = new Set([
  "cash-bank-table-wrap",
  "expense-table-wrap",
  "staff-table-region",
]);
const loadingClassOwners = new Map([
  ["pos-spinner", "packages/ui/src/components/Spinner.tsx"],
  ["pos-skeleton", "packages/ui/src/components/AsyncState.tsx"],
  ["pos-skeleton-panel", "packages/ui/src/components/AsyncState.tsx"],
  ["pos-skeleton-card", "packages/ui/src/components/AsyncState.tsx"],
]);
const paginationOwner = "packages/ui/src/components/Pagination.tsx";
const nativeSpinnerOwner = "apps/mobile/src/components/NativeSpinner.tsx";
const formControlOwner = "packages/ui/src/components/FormControls.tsx";
const filePickerOwner = "packages/ui/src/components/FilePicker.tsx";
const nativeInputOwner = "apps/mobile/src/components/NativeTextInput.tsx";
const nativeFormTags = new Set(["input", "select", "textarea"]);
const nativeWorkspaceOwners = new Map([
  ["h1", ["packages/ui/src/components/WorkspaceHeader.tsx", "WorkspaceHeader or WorkspaceTitle"]],
  ["form", ["packages/ui/src/components/WorkspaceForm.tsx", "WorkspaceForm"]],
  ["table", ["packages/ui/src/components/WorkspaceTable.tsx", "WorkspaceTable"]],
  ["button", ["packages/ui/src/components/Button.tsx", "Button or IconButton"]],
]);
const workspaceTabsOwner = "packages/ui/src/components/WorkspaceTabs.tsx";

function containsWorkspaceTitle(node) {
  if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
    if (node.tagName.getText() === "WorkspaceTitle") return true;
  }
  return ts.forEachChild(node, containsWorkspaceTitle);
}

function isBackControl(node) {
  const element = ts.isJsxSelfClosingElement(node) ? node.parent : node.parent.parent;
  if (!ts.isJsxElement(element) ||
      !["Button", "IconButton", "Link", "a", "button"].includes(element.openingElement.tagName.getText()))
    return false;
  const label = jsxString(element.openingElement, "aria-label") ?? jsxString(element.openingElement, "title") ??
    element.children.filter(ts.isJsxText).map((child) => child.text).join(" ").trim();
  return /^(back|return|exit)\b/i.test(label);
}

function jsxString(node, name) {
  const attribute = node.attributes.properties.find(
    (prop) => ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name) && prop.name.text === name,
  );
  const value = attribute?.initializer;
  if (value && ts.isStringLiteral(value)) return value.text;
  if (
    value &&
    ts.isJsxExpression(value) &&
    value.expression &&
    ts.isStringLiteralLike(value.expression)
  )
    return value.expression.text;
  return undefined;
}

function rendersLoadingLabel(node) {
  if (ts.isJsxText(node) || ts.isStringLiteralLike(node))
    return /^(?:Loading|Refreshing|Searching)(?:\s+[\p{L}\p{N}\s-]+)?(?:…|\.{3})?$/iu.test(node.text.trim());
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node))
    return node.expression ? rendersLoadingLabel(node.expression) : false;
  if (ts.isConditionalExpression(node))
    return rendersLoadingLabel(node.whenTrue) || rendersLoadingLabel(node.whenFalse);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
    return rendersLoadingLabel(node.right);
  return false;
}

function sharedUIIssue(node, relative) {
  const mobile = relative.startsWith("apps/mobile/src/");
  if (ts.isCallExpression(node) && relative !== formControlOwner) {
    const callee = ts.isPropertyAccessExpression(node.expression) ? node.expression.name : node.expression;
    const [element] = node.arguments;
    if (ts.isIdentifier(callee) && callee.text === "createElement" && element &&
        ts.isStringLiteralLike(element) && nativeFormTags.has(element.text))
      return "Use FormInput, FormSelect, FormTextarea, or FilePicker for native web form controls.";
  }
  if (mobile && relative !== nativeInputOwner && ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === "react-native") {
    const imports = node.importClause?.namedBindings;
    if (imports && ts.isNamedImports(imports) && imports.elements.some((item) =>
      !item.isTypeOnly && !node.importClause?.isTypeOnly && (item.propertyName ?? item.name).text === "TextInput"))
      return "Use NativeTextInput for native form inputs.";
  }
  if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
  const tag = node.tagName.getText();
  if (mobile) {
    if (tag === "ActivityIndicator" && relative !== nativeSpinnerOwner)
      return "Use the shared NativeSpinner for native loading indicators.";
    if (relative !== nativeInputOwner && (tag === "TextInput" || tag.endsWith(".TextInput")))
      return "Use NativeTextInput for native form inputs.";
    return;
  }
  if (nativeFormTags.has(tag) && relative !== formControlOwner)
    return "Use FormInput, FormSelect, FormTextarea, or FilePicker for native web form controls.";
  const owner = nativeWorkspaceOwners.get(tag);
  if (owner && relative !== owner[0]) return `Use the shared ${owner[1]}.`;
  if (tag === "ArrowLeft" && relative !== "packages/ui/src/components/WorkspaceBackButton.tsx" && isBackControl(node))
    return "Use WorkspaceBackButton for back navigation.";
  if (tag === "header" && relative !== nativeWorkspaceOwners.get("h1")[0] &&
      ts.isJsxElement(node.parent) && containsWorkspaceTitle(node.parent))
    return "Compose page titles and actions with WorkspaceHeader.";
  if (relative !== workspaceTabsOwner && ["tablist", "tab", "tabpanel"].includes(jsxString(node, "role")))
    return "Use WorkspaceTabGroup, WorkspaceTab or WorkspaceTabPanel for workspace tabs.";
  if (tag === "FormInput" && jsxString(node, "type") === "file" && relative !== filePickerOwner)
    return "Use FilePicker for file selection and reselecting the same file.";
  const classes = jsxString(node, "className")?.split(/\s+/) ?? [];
  if (ts.isJsxOpeningElement(node) && !classes.includes("sr-only") &&
      node.parent.children.some(rendersLoadingLabel))
    return "Use a shared spinner or skeleton for loading feedback and keep its status label screen-reader-only.";
  for (const name of classes) {
    const owner = loadingClassOwners.get(name);
    if (owner && owner !== relative)
      return "Compose the shared spinner or skeleton component instead of rendering its classes directly.";
  }
  if (
    relative !== paginationOwner && (tag === "button" || tag === "Button") &&
    ts.isJsxElement(node.parent)
  ) {
    const element = node.parent;
    const text = element.children.filter(ts.isJsxText).map((child) => child.text).join(" ").trim();
    if (/^Load more(?: items)?$/i.test(text)) return "Use LoadMoreButton to append a page of results.";
    if (/^(Previous|Next)$/.test(text)) {
      const group = element.parent;
      const isPageGroup = (ts.isJsxElement(group) || ts.isJsxFragment(group)) &&
        group.children.some((child) =>
          ts.isJsxElement(child) && child.openingElement.tagName.getText() === "span" &&
          /^\s*(?:\{\s*`)?\s*Page\b/.test(child.children.map((part) => part.getText()).join("")),
        );
      if (isPageGroup) return "Use PagePagination or PaginationControls for previous and next page controls.";
    }
  }
  if (relative !== nativeDialog && tag === "dialog")
    return "Use the shared Modal or Drawer instead of a native dialog.";
  if (!manualPopoverOwners.has(relative) && jsxString(node, "popover") === "manual")
    return "Use the shared PopoverPanel for manual workspace popovers.";
  if (tag === "div" && classes.some((name) => /(?:^|-)filters$/.test(name)))
    return "Group workspace filters with WorkspaceFilterSection.";
  if (
    tag === "div" &&
    classes.some((name) => migratedTableClasses.has(name))
  )
    return "Use the shared TableRegion for this workspace table container.";
}

const sourceDirectories = ["apps", "packages", "scripts"];
const sourceFiles = (
  await Promise.all(sourceDirectories.map((dir) => files(path.join(root, dir))))
).flat();
for (const file of sourceFiles) {
  const relative = path.relative(root, file);
  const source = ts.createSourceFile(
    file,
    await readFile(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const imports = new Map();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const specifier = statement.moduleSpecifier.text;
    const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
    if (imports.has(specifier)) {
      failures.push(
        `${relative}:${line}: duplicate import from '${specifier}' (first imported on line ${imports.get(specifier)}). Combine bindings into one declaration, using inline type modifiers as needed.`,
      );
    } else {
      imports.set(specifier, line);
    }
  }
  if (!relative.includes(`${path.sep}src${path.sep}`) || /\.test\./.test(file)) continue;
  const app = relative.startsWith(`apps${path.sep}`) ? relative.split(path.sep)[1] : null;
  if (app && /\.schema\.tsx?$/.test(file))
    failures.push(
      `${relative}: transport schemas belong in @pos/contracts (server storage/environment schemas must use explicit local names).`,
    );
  const portable = relative.startsWith(`packages${path.sep}`);
  const uiPath = relative.split(path.sep).join("/");
  const uiSource = /^(packages\/ui|apps\/(web|desktop|mobile))\/src\//.test(uiPath);
  for (const statement of source.statements) {
    if (app)
      for (const name of declarations(statement)) {
        if (exported.has(name)) {
          if (legacyTypeNames.get(relative.split(path.sep).join("/"))?.has(name)) {
            console.warn(
              `${relative}: known legacy '${name}' requires a future domain-adapter migration (see docs/shared-code.md).`,
            );
          } else
            failures.push(
              `${relative}: '${name}' already exists in packages; import it instead of declaring a local copy.`,
            );
        }
      }
    if (
      !(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) ||
      !statement.moduleSpecifier ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      continue;
    const specifier = statement.moduleSpecifier.text;
    const resolved = specifier.startsWith(".") ? path.resolve(path.dirname(file), specifier) : null;
    if (resolved?.startsWith(path.join(root, "apps") + path.sep)) {
      const targetApp = path.relative(path.join(root, "apps"), resolved).split(path.sep)[0];
      if (portable || targetApp !== app)
        failures.push(
          `${relative}: shared consumers cannot import another app's implementation (${specifier}).`,
        );
    }
    if (
      portable &&
      /^(node:|express(?:\/|$)|pg(?:\/|$)|drizzle-orm(?:\/|$)|jose(?:\/|$)|expo-|react-native)/.test(
        specifier,
      )
    ) {
      failures.push(
        `${relative}: platform/server import '${specifier}' is not allowed in portable packages.`,
      );
    }
  }
  function visit(node) {
    const issue = uiSource ? sharedUIIssue(node, uiPath) : undefined;
    if (issue) {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      failures.push(`${relative}:${line}: ${issue}`);
    }
    if (
      portable &&
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "process"
    ) {
      failures.push(
        `${relative}: portable packages cannot read process/environment configuration; inject it through an adapter.`,
      );
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (failures.length) {
  console.error([...new Set(failures)].join("\n"));
  process.exitCode = 1;
} else
  console.log(
    "Shared-code boundaries, canonical declarations, and duplicate import checks passed.",
  );
