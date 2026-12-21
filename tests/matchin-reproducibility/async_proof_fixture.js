(() => {
  const OriginalWorker = window.Worker;
  const parked = [];
  const fixture = window.proofFixture = {
    requests: [], started: new Set(), finished: new Set(),
    hold: false, delay: 0, forceUnknown: false,
    release() {
      this.hold = false;
      for (const send of parked.splice(0)) send();
    }
  };
  window.Worker = class extends OriginalWorker {
    constructor(url) {
      const wrapped = URL.createObjectURL(new Blob([
        'importScripts(' + JSON.stringify(url) + ');\n',
        "(" + function () {
          const handle = globalThis.onmessage;
          const runtime = globalThis.__MatchinMathRuntime;
          const compare = runtime.compare;
          globalThis.onmessage = event => {
            const {id, testDelay, testUnknown} = event.data;
            if (testDelay) {
              globalThis.postMessage({started: id});
              const deadline = performance.now() + testDelay;
              while (performance.now() < deadline) { /* Model sustained proof work in the worker. */ }
              globalThis.postMessage({finished: id});
            }
            if (testUnknown) runtime.compare = () => ({
              id:'trees', implemented:true, ok:false, status:'unknown', reason:'Тестовый предел доказательства'
            });
            try { handle(event); }
            finally { runtime.compare = compare; }
          };
        }.toString() + ')();'
      ], {type:'text/javascript'}));
      super(wrapped);
      fixture.worker = this;
      this.addEventListener('message', event => {
        URL.revokeObjectURL(wrapped);
        if (event.data.started) fixture.started.add(event.data.started);
        if (event.data.finished) fixture.finished.add(event.data.finished);
      });
    }
    postMessage(data) {
      fixture.requests.push(data);
      data.testDelay = fixture.delay;
      fixture.delay = 0;
      data.testUnknown = fixture.forceUnknown;
      const send = () => super.postMessage(data);
      if (fixture.hold) parked.push(send);
      else send();
    }
  };
})();
