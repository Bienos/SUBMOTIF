// Run with node tools/hardgroove_test.cjs. Record event times before Web Audio.
const fs = require("node:fs"), assert = require("node:assert/strict"), vm = require("node:vm");
const code = fs.readFileSync("site/jam.js","utf8");
const part = (a,b) => code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const events = [];
const kit = {window:{}, atob};
vm.runInNewContext(fs.readFileSync("site/tribal-kit.js","utf8") + "\n" +
  part("function decodeKit(", "  function build(c)") + `
  this.buffers = decodeKit({createBuffer(ch, n, hz) {
    if (ch !== 1 || hz !== 24000 || n % 1) throw Error("invalid sample");
    const data = new Float32Array(n);
    return {getChannelData: () => data};
  }});
`, kit);
assert.equal(Object.keys(kit.buffers).length, 21);
for (const buf of Object.values(kit.buffers)) {
  const x = buf.getChannelData(0);
  assert(x.length > 1200 && x.length < 7200);
  assert(Math.max(...x) > .3 && Math.min(...x) < -.3);
  assert.equal(x[0],0);
  assert.equal(x[x.length-1],0);
}
const env = {human: v=>v, events, offline:true, GROOVE:[0.8,0.6,0.95,0.65]};
for (const name of ["sample","kick","bassNote","hat","tom","rim","clap","stab","ride","crash"]) {
  env[name] = (t,...args) => events.push({name,t,args});
}
vm.runInNewContext(part("const P = ", "const VIBES = ") +
  part("const VIBES = ", "    warehouse:") + "};" +
  part("const DROPS = ", "  const BUILD") +
  part("function feelTimes(", "  let nextT") + `
  const v = VIBES.hardgroove, sd = 15/v.bpm;
  const S = {...v, vibe:'hardgroove', on:new Set(v.on), phase:"loop", phaseStep:0,
    shape:v.sh, pat:Object.fromEntries(Object.entries(v.p).map(([k,p])=>[k,P(p)]))};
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
const hits = (ev,l) => lane(ev,"sample").filter(e=>e.args[0]===l);
const shakers = ev => hits(ev,"hats").filter(e=>e.args[1].startsWith("shaker"));
assert.equal(lane(b,"kick").length,64);
assert.equal(lane(b,"stab").length,0);
assert.deepEqual(hits(a,"clap"), hits(b,"clap"));
assert.equal(hits(b,"clap").length,64);
assert.equal(shakers(b).length,256);
const lag=shakers(b)[1].t-shakers(a)[1].t;
assert(lag>.005 && lag<.015);
assert(Math.abs(hits(b,"perc")[0].t-hits(a,"perc")[0].t-lag*.72)<1e-8);
const sounded = new Set();
for (const {args:[l,name,v,rate,pan]} of lane(b,"sample")) {
  assert(kit.buffers[name],name);
  assert(v>0 && v<.5 && rate>.5 && rate<1.6 && Math.abs(pan)<.6);
  sounded.add(name);
}
assert(sounded.size>=18);
const sd=15/env.state.bpm;
const phrase = bar => hits(b,"perc").filter(e=>Math.floor(e.t/(16*sd))===bar).map(e=>e.args[1]);
assert.notDeepEqual(phrase(0),phrase(1));
assert.notDeepEqual(phrase(3),phrase(7));
assert.notDeepEqual(phrase(7),phrase(15));
assert.equal(lane(b,"crash").length,0);
env.state.pat.perc[15]=0;
assert(!hits(env.run(.56),"perc").some(e=>Math.floor(e.t/sd)%16===15));
for (const name of ["perc","hats","clap"]) env.state.pat[name].fill(0);
assert(!env.run(.56).some(e=>["sample","hat","tom","rim","clap"].includes(e.name)));
console.log("16 bars passed, ghost delay (ms)",lag*1000,"recorded hits used",sounded.size);
