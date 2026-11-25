const bankRockLandmarks={
  0:[170,1,67],6:[1232,-1,71],15:[3048,1,84],
  16:[3254,-1,108],17:[3380,1,105]
};
function makeOutcrop(index){
 const start=index*blockLength,seed=7139+index*181;
 const mark=bankRockLandmarks[index];
 const first=mark?mark[0]:start+45+rand(seed)*100;
 const e=ecologyAt(first),reach=rand(seed+1)<e.mix?e.to:e.from;
 const shoal=reach.name==='shoal',wet=reach.name==='wetland';
 // Leave longer unwalled stretches; large shore rocks are punctuation at
 // selected bends, not rungs across the boat's path.
 if(!mark&&mod(index,shoal?3:wet?7:5)!==1)return null;
 const side=mark?mark[1]:(rand(seed+7)<.5?-1:1);
 const rx=mark?mark[2]:shoal?78+rand(seed+2)*29:wet?63+rand(seed+2)*17:60+rand(seed+2)*20;
 const rz=rx*(.29+rand(seed+3)*.12);
 for(const z of mark?[first]:[first,start+30,start+87,start+152]){
  const b=banks(z),ix=side<0?0:1;
  // The rock foot shares the shore; around 1/4 of its physical width is dry.
  const x=b[ix]-side*rx*(shoal?.54:.64);
  let clear=true;
  // Check continuously around the shore rock's affected depth for a mobile
  // center passage. No clipping or clamping may move a deposit midstream.
  for(let j=-10;j<=10;j++){
   const f=j/10,at=z+4+f*(rz+61),lane=phoneLaneAt(at);
   const centerLine=clamp(center(at),lane[0],lane[1]);
   const safeMargin=(rx+70)*Math.sqrt(1-f*f)+14;
   if(lane[1]-lane[0]<29||side*(x-centerLine)<safeMargin){
    clear=false;break;
   }
  }
  if(clear){
   const choice=shoal?(mark&&index===16?0:mark&&index===17?1:mod(index,3)):wet?2:0;
   return {layer:'outcrop',id:'bank-rock-'+index,name:'lithic-boulder-'+choice,x,z,rx,rz,bankSide:side};
  }
 }
 return null;
}
