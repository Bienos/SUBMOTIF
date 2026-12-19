// Run with node tools/hardgroove_test.cjs. Record event times before Web Audio.
const fs = require("node:fs"), assert = require("node:assert/strict"), vm = require("node:vm");
const code = fs.readFileSync("site/jam.js","utf8");
const part = (a,b) => code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const events = [];
const env = {human: v=>v, events, offline:true, GROOVE:[0.8,0.6,0.95,0.65]};
for (const name of ["kick","bassNote","hat","tom","rim","clap","stab","ride","crash"]) {
  env[name] = (t,...args) => events.push({name,t,args});
}
vm.runInNewContext(part("const P = ", "const VIBES = ") +
  part("const VIBES = ", "    warehouse:") + "};" +
  part("function feelTimes(", "  let nextT") + `
  const v = VIBES.hardgroove, sd = 15/v.bpm;
  const S = {...v, vibe:'hardgroove', on:new Set(v.on), phase:"loop", phaseStep:0,
    pat:Object.fromEntries(Object.entries(v.p).map(([k,p])=>[k,P(p)]))};
  const stepDur=()=>sd;
  ` + part("  let nextT", "  // Tick from a Worker") + `
  this.run = swing => {
    S.n=0; S.step=0; nextT=0; S.swing=swing;
    events.length=0;
    for(let i=0;i<256;i++) advance();
    return events.slice();
  };
  this.state=S;
`,env);
for (const p of Object.values(env.state.pat)) assert.equal(p.length,16);
const a=env.run(.5), b=env.run(.56);
const lane=(ev,n)=>ev.filter(e=>e.name===n);
for(const n of ["kick","bassNote","clap","stab"]) assert.deepEqual(lane(a,n),lane(b,n));
assert.equal(lane(a,"hat").length,256);
const lag=lane(b,"hat")[1].t-lane(a,"hat")[1].t;
assert(lag>.005 && lag<.015);
assert(lane(b,"rim")[0].t>lane(a,"rim")[0].t);
assert.equal(lane(b,"tom").length,3*16+2);
env.state.pat.perc.fill(0);
assert(!env.run(.56).some(e=>e.name==="rim"||e.name==="tom"));
console.log("16 bars passed, ghost delay (ms)",lag*1000);
