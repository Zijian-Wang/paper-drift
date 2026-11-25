'use strict';
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const old=fs.readFileSync(process.argv[2],'utf8'), next=fs.readFileSync(process.argv[3],'utf8');
function open(src,projection){
 const initial=src.slice(src.indexOf('const W=765'),src.indexOf("const canvas = document.querySelector('canvas');"));
 const constants=src.slice(src.indexOf('const clamp = '),src.indexOf('// Artist\'s layout'));
 const world=src.slice(src.indexOf('const survey = ['),src.indexOf('const game = '));
 return vm.runInNewContext(initial+constants+world+';({banks,center,depthAt,screenY,scaleAt,resize(h){UP=Math.round(clamp(h*.648-BOAT_Y,0,h-BASE_H));CY=BOAT_Y+UP;},projection(){return {UP,CY,horizon,lens,CAMERA_HEIGHT};}})');
}
const b=open(old), c=open(next);
let maxD=0, maxGround=0, n=0;
for(let z=-800;z<=5000;z+=37){
  const lhs=b.banks(z), rhs=c.banks(z);
  maxGround=Math.max(maxGround,...lhs.map((x,i)=>Math.abs(x-rhs[i])));
}
assert.equal(maxGround,0);
const results=[];
for(const h of [510,552,844,1359,1725,3600]){
 b.resize(h); c.resize(h);
 let prior=Infinity,minScale=Infinity,maxScale=0;
 for(let y=-40;y<=h+510;y+=.51){
  const z=c.depthAt(y),yy=c.screenY(z);
  assert(Number.isFinite(yy)&&Number.isFinite(z)&&z<prior);
  prior=z;
  n++;
  maxD=Math.max(maxD,Math.abs(yy-y));
  minScale=Math.min(minScale,c.scaleAt(y)); maxScale=Math.max(maxScale,c.scaleAt(y));
 }
 assert.equal(c.scaleAt(c.projection().CY),1);
 results.push({h,topWorldPrior:b.depthAt(0),topWorldLongLens:c.depthAt(0),minScale,maxScale});
}
assert(maxD<1e-7);
console.log(JSON.stringify({inversePairs:n,maxInversePx:maxD,maxBankCoordDrift:maxGround,results},null,2));
