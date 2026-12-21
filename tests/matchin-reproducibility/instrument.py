"""Install trace hooks into the browser's in-memory copy of Mathin 1.0."""

def instrument(html: str, adapter: str) -> str:
    def replace(text, old, new):
        if text.count(old) != 1:
            raise ValueError(f"Unexpected Mathin source at anchor: {old[:110]!r}")
        return text.replace(old, new)

    start = html.index("    function compare(reference,candidate,target,options={})")
    end = min(index for anchor in ("    const proveCondition=", "    function proveCondition(", "    function statementPredicate(")
              if (index := html.find(anchor, start)) != -1)
    code = html[start:end]
    code = replace(code, "      const cat=catalogue(options)", """
      const trace=options.__contour;
      const normalize=node=>trace?.canonical ? trace.canonical(node) : canonical(node,options);
      const cat=catalogue(options)""".lstrip("\n"))
    code = replace(code, "if(budget.limited)proof.limited=true;return found;",
                   "trace?.match(budget,found.length);if(budget.limited)proof.limited=true;return found;")
    code = replace(code, "      for(const rule of cat.manual)",
                   "      for(const rule of (trace?.automaticOnly ? [] : cat.manual))")
    code = replace(code, "if(guards.every(p=>proveRuleGuard(p)===true))return",
                   "if(guards.every(p=>proveRuleGuard(p)===true)){trace?.direct('manual',rule.id,directA,directB,directB,guards,binding);return")
    code = replace(code, "manual:true,rule_ids:[rule.id],guards}};",
                   "manual:true,rule_ids:[rule.id],guards}};}")
    # Keep the abstract graph contours strict while the native contour traces
    # the same exact endpoint shortcuts that run in the uninstrumented build.
    directed_log = "const logForms = compareLogarithms(directA,directB,context,fingerprint);"
    if directed_log in code:
        code = replace(code, directed_log, directed_log.replace("= compare", "= !trace?.exact && compare"))
        code = replace(code, "          proof.logarithmicForms = logForms;",
                       "          trace?.derived(directA,directB,logForms);\n          proof.logarithmicForms = logForms;")
    reverse_endpoint = "const reverse = compareReverseEndpoint(directA,directB,context,fingerprint);"
    if reverse_endpoint in code:
        code = replace(code, reverse_endpoint, reverse_endpoint.replace("= compare", "= !trace?.exact && compare"))
        code = replace(code, "        proof.endpointRewrite = reverse;", """        trace?.derived(directA,directB,{
          left:{tree:directA,steps:[]},right:{tree:reverse.output,steps:[{...reverse,path:[]}]}
        });
        proof.endpointRewrite = reverse;""")
    code = replace(code, "const fingerprint=n=>{try{",
                   "const fingerprint=n=>{if(trace?.exact)return key(n);try{")
    code = replace(code, "const expected=fingerprint(canonical(directB,options));",
                   "const expectedTree=normalize(directB),expected=fingerprint(expectedTree);")
    code = replace(code, "        const next=canonical(substitute(rule.rhs,binding),options);\n        if(fingerprint(next)===expected){", """
        const raw=substitute(rule.rhs,binding),next=normalize(raw);
        if(fingerprint(next)===expected && (!trace || trace.admit(raw,next,rule.id))){
          trace?.direct('registered',rule.id,directA,raw,next,guards,binding,expectedTree);
    """.strip("\n").rstrip())
    code = replace(code, "const add=(node,side,path=[],guards=[],depth=0)=>{",
                   "const add=(node,side,path=[],guards=[],depth=0,via=null)=>{")
    code = replace(code, "const normalized=canonical(node,options),id=fingerprint(normalized);if(seen[side].has(id))return null;",
                   """const normalized=normalize(node),id=fingerprint(normalized);
        if(trace && !trace.admit(node,normalized,via?.rule))return null;
        if(seen[side].has(id))return null;""")
    code = replace(code, "const record={node:normalized,side,path,guards,depth};",
                   """const record={node:normalized,side,path,guards,depth};
        if(trace){record.raw=node;record.via=via;trace.discover(record);}""")
    code = replace(code, "if(opposite){proof.rule_ids=", "if(opposite){trace?.join(record,opposite);proof.rule_ids=")
    code = replace(code, "        queue.push(record);return null;",
                   "        if(!trace?.directed||side===0)queue.push(record);return null;")
    code = replace(code, "const state=queue[cursor];if(state.depth>=limits.max_depth){proof.limited=true;continue;}",
                   "const state=queue[cursor];if(state.depth>=limits.max_depth){trace?.cut('depth');proof.limited=true;continue;}trace?.expand(state);")
    code = replace(code, "if(candidates.length>=128){proof.limited=true;break;}",
                   "if(candidates.length>=128){trace?.cut('ac_subsets');proof.limited=true;break;}")
    code = replace(code, "if(subsetBudget.limited)proof.limited=true;",
                   "if(subsetBudget.limited){trace?.cut('ac_subsets');proof.limited=true;}")
    code = replace(code, "if(++proof.transitions>limits.max_transitions||proof.states>=limits.max_states){proof.limited=true;",
                   """if(++proof.transitions>limits.max_transitions||proof.states>=limits.max_states){
            trace?.cut(proof.transitions>limits.max_transitions?'transitions':'states');proof.limited=true;""")
    code = replace(code, "const next=rewrite(state.node,path,replacement);result=add(next,state.side,[...state.path,rule.id],[...state.guards,...guards],state.depth+1);if(result)return result;",
                   """const next=rewrite(state.node,path,replacement);
          const via=trace?{previous:state,rule:rule.id,path,matched:piece.node,replacement,guards,binding}:null;
          result=add(next,state.side,[...state.path,rule.id],[...state.guards,...guards],state.depth+1,via);if(result)return result;""")
    html = html[:start] + code + html[end:]
    exports = (
        "return {toAST,fromAST,requirements,constant,prove,proveCondition,compare};",
        "return {toAST,fromAST,requirements,constant,prove,proveCondition,compare,membershipConditions,explain};",
        "return {toAST,fromAST,requirements,constant,prove,proveCondition,compare,membershipConditions,explain,logic};",
    )
    exports = [line for line in exports if line in html]
    if len(exports) != 1:
        raise ValueError("Unexpected Matchin runtime exports")
    html = replace(html, exports[0], exports[0][:-2] + ",contour: {primitiveConditions, substitute, matches, canonical}};")
    if "startMatchinInterface(core, dimensions, equivalence" in html:
        # Supply the same observer contract when the executors use separate scopes.
        adapter = """{
const module_fis_history = dimensions;
const module_fis_data = core.physics;
const module_measurements = {registry};
const {deriveRestrictions, solutionRangeMatch} = domain;
const {chooseTarget} = algebra;
""" + adapter + "\n}\n"
    return replace(html, "globalThis.__MatchinMathRuntime=mathRuntime;",
                   "globalThis.__MatchinMathRuntime=mathRuntime;\n" + adapter)
