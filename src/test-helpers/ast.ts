import ts from "typescript";

/** A `.tsx` file's syntax tree, with parent links. */
export const parseTsx = (text: string) =>
  ts.createSourceFile("source.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** Every node in a file's syntax tree. */
export const nodesOf = (file: ts.SourceFile) => {
  const nodes: ts.Node[] = [];
  const visit = (node: ts.Node) => {
    nodes.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return nodes;
};

const REQUIRE = "require";

/** The module a node names: an import, export, require or import() of it. */
const moduleOf = (node: ts.Node): ts.Node | undefined => {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return node.moduleReference.expression;
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    return node.argument.literal;
  }
  const loads =
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === REQUIRE));
  return loads ? node.arguments[0] : undefined;
};

/** Every module a file imports, re-exports, requires or loads, as written. */
export const specifiersOf = (path: string, source: string) => {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const named = moduleOf(node);
    if (named && ts.isStringLiteralLike(named)) found.push(named.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, source, ts.ScriptTarget.Latest));
  return found;
};
