const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync('lib/leaderboardSafety.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(mod,mod.exports);
const {readBlockedProfiles,blockProfile,publicDisplayName,reportEmailUrl}=mod.exports;
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
function disk(raw=null){return {raw,getItem:async function(){return this.raw},setItem:async function(_,v){this.raw=v}}}
test('block persists across restart, preserves existing blocks and deduplicates',async()=>{
 const s=disk(); assert.deepEqual(await readBlockedProfiles(s),[]);
 await blockProfile(s,A);await blockProfile(s,B);await blockProfile(s,A);
 assert.deepEqual(await readBlockedProfiles(s),[A,B]);
});
test('malformed storage fails closed rather than silently showing blocked profiles',async()=>{
 for(const raw of ['{','{}','[1]','["bad"]']) await assert.rejects(readBlockedProfiles(disk(raw)));
});
test('block write failure and failed readback are not reported as success',async()=>{
 const s=disk();s.setItem=async()=>{throw Error('full')};await assert.rejects(blockProfile(s,A));
 s.setItem=async()=>{};await assert.rejects(blockProfile(s,A));
});
test('storage read failure preserves prior blocked users and prevents overwrite',async()=>{
 const s=disk(JSON.stringify([A]));s.getItem=async()=>{throw Error('unavailable')};
 await assert.rejects(blockProfile(s,B));assert.equal(s.raw,JSON.stringify([A]));
});
test('invalid target cannot alter blocks or inject report URI fields',async()=>{
 await assert.rejects(blockProfile(disk(),'x'));assert.throws(()=>reportEmailUrl('x&bcc=evil'));
 const url=reportEmailUrl(A);assert.ok(url.startsWith('mailto:sleepingcurfy@gmail.com?'));assert.ok(decodeURIComponent(url).includes(A));
});
test('public display filter handles obvious abusive names, obfuscation, controls and links',()=>{
 for(const name of ['f.u.c.k','FＵＣＫ','f4ggot','kill yourself','www.example.com','\u202Ename','a'.repeat(41)]) assert.equal(publicDisplayName(name),'Sleeper',name);
 for(const name of ['Alvin','Night Owl','김민수','José','Scunthorpe']) assert.equal(publicDisplayName(name),name);
});
