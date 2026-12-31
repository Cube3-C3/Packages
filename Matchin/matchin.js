(() => {
  'use strict';

  // The callback is first used when the editor loads its catalogue.
  const core = createMatchinEditorCore((bundle, source) => reader.buildCatalogue(bundle, source));
  const {registry, coreRegistry, expansion, physics} = core;
  const defaultCatalogue = () => physics.store.catalogue;
  const catalogue = options => options?.mathCatalogue || options?.physicsSession?.catalogue?.math || defaultCatalogue()?.math;
  const algebra = createMatchinAlgebra({registry, expand: expansion.expand, projectUnits: core.projectUnits});
  const createAlgebra = options => new algebra.Algebra(options);
  const syntax = createMatchinSyntax({
    algebra: createAlgebra, projectUnits: tree => core.projectUnits(tree, registry.measurements), expandScalar: expansion.scalar
  });
  const reader = createMatchinRegistryReader(core, syntax);
  const matcher = createMatchinRuleMatcher(catalogue);
  const domain = createMatchinDomain({coreRegistry, registry, expansion, algebra, syntax, catalogue, matcher});
  const mathRuntime = createMatchinRuleExecutor({catalogue, algebra: createAlgebra, syntax, matcher, domain, read: reader.read});

  const readNumber = node => syntax.numeric(syntax.toAST(node));
  const dimensions = createMatchinDimensions({physics, registry, readNumber});
  const {capture, compare, inspect, project, resolve} = dimensions;
  const providers = registry.semanticProviders;
  registry.semanticProviders = {...providers, fis_data: Object.freeze({
    ...providers.fis_data, history: Object.freeze({capture, compare, inspect, project, resolve})
  })};
  const physicalChecks = createMatchinPhysicalChecks({
    registry, expansion, defaultCatalogue, algebra, dimensions, domain, compareRegistered: mathRuntime.compare
  });
  const statementProof = createMatchinStatementProof({
    registry, variableSymbol: physics.structural.variableSymbol, catalogue, domain, dimensions,
    treeMatch: algebra.treeMatch, algebra, syntax, mathRuntime, solutionSets: createMatchinSolutionSets(mathRuntime, createAlgebra)
  });
  const equivalence = createMatchinEquivalence({
    registry, defaultCatalogue, dimensions, domain, algebra, physicalChecks, statementProof, mathRuntime, formulas:createMatchinFormulaChecks({physics,algebra,mathRuntime})
  });
  const createTasks = () => createMatchinTasks({
    createAlgebra,toAST:syntax.toAST,Editor: core.fields.FieldsEditor, functions: core.fields.dotchinRegistry.functions,
    variableSymbol: physics.structural.variableSymbol, catalogue,
    readNumber,
    scalarRealSafe: (node, context) => matcher.scalarRealSafe(syntax.toAST(node), context)
  });

  // Compatibility with the standalone builds and the reproducibility contour.
  globalThis.__MatchinMathRuntime=mathRuntime;
  if (typeof document === 'undefined') installMatchinProofWorker(core, dimensions, equivalence);
  else { globalThis.prepareTour?.(); startMatchinInterface(core, dimensions, equivalence, createMatchinProofQueue(physics.store), createTasks()); }
})();
