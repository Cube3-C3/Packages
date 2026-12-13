'use strict';

function createMatchinProofQueue(store) {
  const sources = [...document.querySelectorAll('script[data-proof-runtime]')];
  let worker = null, workerURL = null, sentInputs, active = null, waiting = [], serial = 0;

  function resetWorker() {
    worker?.terminate();
    if (workerURL) URL.revokeObjectURL(workerURL);
    worker = workerURL = null;
    sentInputs = undefined;
  }

  function finish(data, error) {
    const job = active;
    active = null;
    if (job?.resolve) {
      if (error) job.reject(error);
      else job.resolve(data);
    }
    // A field applies this result before the next request reads its history.
    queueMicrotask(pump);
  }

  function openWorker() {
    const code = sources.map(script => script.src
      ? 'importScripts(' + JSON.stringify(script.src) + ');'
      : script.textContent).join('\n');
    workerURL = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
    const instance = worker = new Worker(workerURL);
    const failed = event => {
      if (worker !== instance) return;
      event.preventDefault();
      resetWorker();
      finish(null, Error('Фоновая проверка недоступна'));
    };
    instance.onerror = failed;
    instance.onmessageerror = failed;
    instance.onmessage = ({data}) => {
      if (worker !== instance || data.id !== active?.id) return;
      if (workerURL) {
        URL.revokeObjectURL(workerURL);
        workerURL = null;
      }
      finish(data.result, data.error ? Error(data.error) : null);
    };
  }

  function pump() {
    if (active) return;
    while (waiting.length) {
      const job = waiting.shift();
      try {
        const request = job.prepare();
        if (!request) {
          job.resolve(null);
          continue;
        }
        if (!worker) openWorker();
        const inputs = store.catalogue?.proofInputs || null;
        const id = ++serial;
        worker.postMessage({id, request, ...(inputs !== sentInputs && {inputs})});
        sentInputs = inputs;
        active = {...job, id};
        return;
      } catch (error) {
        resetWorker();
        job.reject(error);
      }
    }
  }

  return {
    request(owner, prepare) {
      return new Promise((resolve, reject) => {
        waiting.push({owner, prepare, resolve, reject});
        queueMicrotask(pump);
      });
    },
    cancel(owner) {
      waiting = waiting.filter(job => {
        if (job.owner !== owner) return true;
        job.resolve(null);
        return false;
      });
      if (active?.owner === owner && active.resolve) {
        active.resolve(null);
        active = {id: active.id};
      }
    }
  };
}

function installMatchinProofWorker(core, dimensions, equivalence) {
  const {physics} = core;

  function captureAnchor(tree, options) {
    const {registry, physicsSession: session} = options;
    const initialPhysics = dimensions.capture(tree, {session, registry});
    const semantic = dimensions.project(tree, initialPhysics.rows);
    const initialSemanticDomain = equivalence.physicalRestrictions(semantic.tree, registry, {quantityRows: initialPhysics.rows});
    return {initialPhysics, initialSemanticDomain};
  }

  function inspect(reference, candidate, options, complete) {
    const choices = dimensions.resolve(candidate, {...options, reference, complete});
    const semantic = dimensions.compare(reference, candidate, {...options, resolvedCandidateRows: choices.rows});
    return {...semantic, quantityChoices: {decisions: choices.decisions, assumptions: choices.assumptions, status: choices.status}};
  }

  function restrictions(semantic, options, complete) {
    const {registry, physicsSession, autoODZ, initialSemanticDomain: first, preservedSemanticDomain} = options;
    const original = preservedSemanticDomain || first ||
      equivalence.physicalRestrictions(semantic.candidate, registry, {quantityRows: semantic.occurrences});
    const {effective} = equivalence.accumulateDomains(semantic.reference, semantic.candidate, {
      registry, physicsSession, autoODZ, originalDomain: original, firstDomain: first || original,
      referenceRows: semantic.scope?.rows, quantityRows: semantic.occurrences
    });
    effective.pending ||= !complete;
    if (first) {
      const current = new Map(effective.components.map(component => [component.id, component]));
      const initial = new Set(first.components.map(component => component.id));
      effective.components = [
        ...first.components.map(component => current.get(component.id) || component),
        ...effective.components.filter(component => !initial.has(component.id))
      ];
    }
    return effective;
  }

  function prove({mode, profile, selections, reference, candidate, options, complete, realign}) {
    const registry = profile === 'fields' ? core.fields.dotchinRegistry : profile === 'legacy' ? core.registry : profile;
    const session = physics.createSession(physics.store, selections);
    options = {...options, registry, physicsSession: session};
    let anchor = null, replayed = null;
    if (mode === 'start') {
      dimensions.resolve(candidate, {...options, complete: true});
      anchor = {
        ...captureAnchor(candidate, options),
        target: equivalence.chooseTarget(candidate),
        initialDomain: equivalence.deriveRestrictions(candidate, registry)
      };
    } else if (realign) {
      // A context change invalidates both the previous operand roles and the
      // accumulated domain. Rebuild them in order, never mixing two contexts.
      options = {registry, physicsSession:session, autoODZ:options.autoODZ,
        solutionSets:options.solutionSets, target:options.target, initialDomain:options.initialDomain};
      dimensions.resolve(reference, {...options, complete:true});
      anchor = captureAnchor(reference, options);
      options = {...options, ...anchor};
      replayed = [];
      for (const step of realign) {
        const verdict = equivalence.evaluate(reference, step, options.target, options);
        if (!verdict.accepted) {
          const semantic = inspect(reference, candidate, options, complete);
          return {anchor, proof:verdict, semantic, restrictions:restrictions(semantic, options, complete),
            selections:session.selectionState()};
        }
        replayed.push(verdict);
        options = {...options, previousTree:step, previousPhysics:verdict.semanticSnapshot,
          preservedSemanticDomain:verdict.preservedSemanticDomain};
      }
    }
    options = {...options, ...anchor};
    const semantic = inspect(reference, candidate, options, complete);
    const proof = mode === 'inspect' ? null : equivalence.evaluate(
      reference, candidate, options.target, {...options, admission: mode === 'start' || (mode === 'check' && !options.initialPhysics), confirmTreeReference: mode === 'confirm'}
    );
    // At admission the starting proof establishes the scope of the panel.
    const scope = proof?.accepted && mode === 'start' ? {...options, preservedSemanticDomain: proof.preservedSemanticDomain} : options;
    return {
      anchor, replayed, proof, semantic, restrictions: restrictions(semantic, scope, complete),
      selections: session.selectionState()
    };
  }

  globalThis.onmessage = ({data}) => {
    try {
      if (data.inputs) physics.store.installProofInputs(data.inputs);
      const result = prove(data.request);
      globalThis.postMessage({id: data.id, result});
    } catch (error) {
      globalThis.postMessage({id: data.id, error: error.message || 'Ошибка фоновой проверки'});
    }
  };
}
