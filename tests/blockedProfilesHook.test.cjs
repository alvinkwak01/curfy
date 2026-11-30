const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const React=require('react');
const {act,create}=require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT=true;
const A='00000000-0000-4000-8000-000000000001';
async function fixture(){
 let raw=null,fail=false,state,root;
 const storage={getItem:async()=>{if(fail)throw Error('disk');return raw},setItem:async(_,v)=>{if(fail)throw Error('disk');raw=v}};
 function load(path){const m={exports:{}};const js=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText;
 new Function('require','module','exports',js)(name=>name==='react'?React:name.includes('async-storage')?storage:load('lib/leaderboardSafety.ts'),m,m.exports);return m.exports;}
 const use=load('lib/useBlockedProfiles.ts').useBlockedProfiles;
 function Probe(){state=use();return null;}
 async function mount(){await act(async()=>{root=create(React.createElement(Probe))});}
 await mount();return {get state(){return state},fail:()=>fail=true,recover:()=>fail=false,block:()=>act(async()=>state.block(A)),retry:()=>act(async()=>state.retry()),restart:async()=>{await act(async()=>root.unmount());await mount()},close:()=>act(async()=>root.unmount())};
}
test('actual hook restores blocked profiles after unmount/restart',async()=>{const f=await fixture();await f.block();await f.restart();assert.deepEqual(f.state.ids,[A]);assert.equal(f.state.ready,true);await f.close()});
test('actual hook fails closed on read error and retry restores the block list',async()=>{const f=await fixture();await f.block();f.fail();await f.restart();assert.equal(f.state.ready,false);assert.equal(f.state.failed,true);f.recover();await f.retry();assert.equal(f.state.ready,true);assert.deepEqual(f.state.ids,[A]);await f.close()});
test('failed save does not publish a false successful block; retry works',async()=>{const f=await fixture();f.fail();await assert.rejects(f.block());assert.deepEqual(f.state.ids,[]);f.recover();await f.block();assert.deepEqual(f.state.ids,[A]);await f.close()});
