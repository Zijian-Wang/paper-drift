'use strict';
const entryQuery=new URLSearchParams(location.search);
let trialRngState=Number(entryQuery.get('seed')||73125)>>>0;
const trialWeatherRandom=entryQuery.has('frame')||entryQuery.has('seed')?
 ()=>{trialRngState=(Math.imul(trialRngState,1664525)+1013904223)>>>0;return trialRngState/4294967296;}:Math.random;
const W=765, BASE_H=510, CX=398, BOAT_Y=350;
// Keep size and scale derivative at the boat, lengthen the lens and stand
// off proportionally. River survey and original set dressing stay in world space.
const oldHorizon=-285,oldLens=550,oldCameraHeight=BOAT_Y-oldHorizon;
const focalMultiplier=2.85,lens=oldLens*focalMultiplier,CAMERA_HEIGHT=oldCameraHeight*focalMultiplier,horizon=BOAT_Y-CAMERA_HEIGHT;
let UP=0,H=BASE_H,CY=BOAT_Y;
const canvas = document.querySelector('canvas');
function makeSceneContext(){
 if(typeof OffscreenCanvas==='function'&&typeof OffscreenCanvas.prototype.transferToImageBitmap==='function'){
  try{
   const context=new OffscreenCanvas(W,H).getContext('2d',{alpha:false});
   if(context)return context;
  }catch{/* Use the DOM canvas when offscreen 2D is unavailable. */}
 }
 const layer=document.createElement('canvas');layer.width=W;layer.height=H;
 return layer.getContext('2d',{alpha:false});
}
const g=makeSceneContext(),scene=g.canvas;
let transferScene=typeof scene.transferToImageBitmap==='function';
const display=canvas.getContext('2d',{alpha:false});
const view={left:0,top:0,width:W,height:H,dx:0,dy:0,drawW:W,drawH:H,ready:false};
let hullScale=1,speedNow=1.5;
let surroundPattern,paperFrame;
const originals = {};
let images = originals;
const textureRoot = new URL('./textures/', document.currentScript.src);
const grade={
 bank:'rgba(202,211,111,.70)',saturation:1.42,contrast:1.18,black:12
};
const jadeFoliage=new WeakMap();
const wetlandSpecies=/^flora-(?:wetland-|v2-(?:wet-|reed$|cattail$))/;
const wetlandNeighbors=/^(?:b-(?:low-arch|open-sedge|reed-sweep)|bank-(?:fern|sedge|bent-grass)|flora-v2-(?:fern|sage|oat|straw|shoal-hero-[ab]))$/;
const shoalGrasses=/^flora-v2-(?:sage|oat|straw|shoal-hero-[ab])$/;
const useWetlandShader=entryQuery.get('foliage')==='shader';
let wetlandShaderModule;

// The broad wetland paintings carry pigment up to both source borders.
function featherWetlandHeroAlpha(name,data,width,height){
 if(name!=='flora-v2-wet-hero-a'&&name!=='flora-v2-wet-hero-b')return;
 const band=Math.max(1,Math.round(width*.05));
 for(let x=0;x<band;x++){
  const alpha=smooth(x/band);
  const left=x*4+3,right=(width-1-x)*4+3;
  for(let y=0,row=0;y<height;y++,row+=width*4){
   data[row+left]*=alpha;data[row+right]*=alpha;
  }
 }
}
// Grade only pigment-bearing foliage, once per decoded resolution. Alpha and paper whites stay intact.
function gradeFoliage(name,image){
 if(!/^(flora-|bank-|b-(?:low-arch|open-sedge|reed-sweep)$)/.test(name))return image;
 const nativeWetland=wetlandSpecies.test(name),shared=wetlandNeighbors.test(name),gold=shoalGrasses.test(name);
 const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
 const sheet=createTrialCanvas(width,height),ctx=sheet.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0,width,height);
 // The compact pack uses rounded pixel dimensions but retains the original sprite aspect.
 sheet.spriteAspect=image.height/image.width;
 const pixels=ctx.getImageData(0,0,width,height),data=pixels.data;
 const alternate=shared?ctx.createImageData(width,height):null;
 const chroma=grade.saturation*grade.contrast;
 for(let y=0;y<height;y++){
  const root=clamp((y/height-.52)/.45,0,1);
  for(let i=y*width*4,end=i+width*4;i<end;i+=4){
   if(!data[i+3])continue;
   const r=data[i],g=data[i+1],b=data[i+2],luma=.213*r+.715*g+.072*b;
   const level=(luma-128)*grade.contrast+128-grade.black;
   const pigment=clamp((244-luma)/38,0,1);
   const red=r+(level+(r-luma)*chroma-r)*pigment;
   const green=g+(level+(g-luma)*chroma-g)*pigment;
   const blue=b+(level+(b-luma)*chroma-b)*pigment;
   data[i]=red;data[i+1]=green;data[i+2]=blue;
   if(nativeWetland||alternate){
    // Cool the leaf bodies and lower their roots into shade. The palest
    // painted tips and the warm cattail heads keep their existing accents.
    const light=smooth((luma-(gold?164:145))/(gold?76:90));
    const leaf=clamp((g-b-4)/29,0,1)*(gold?1:clamp((g-r+49)/47,0,1));
    const weight=pigment*leaf*(.91-.53*light);
    const jadeLevel=luma*(.64-.12*root)+7+16*light;
    const dst=alternate?alternate.data:data;
    dst[i]=mix(red,.73*jadeLevel-10+29*light,weight);
    dst[i+1]=mix(green,1.12*jadeLevel+7,weight);
    dst[i+2]=mix(blue,.74*jadeLevel+2-13*light,weight);
    dst[i+3]=data[i+3];
   }
  }
 }
 featherWetlandHeroAlpha(name,data,width,height);
 ctx.putImageData(pixels,0,0);
 if(alternate){
  const jade=createTrialCanvas(width,height);
  jade.spriteAspect=sheet.spriteAspect;
  jade.getContext('2d').putImageData(alternate,0,0);
  jadeFoliage.set(sheet,{image:jade,minWetland:gold?.085:.14});
 }
 return sheet;
}
function spriteAspect(image){return image.spriteAspect??image.height/image.width;}
function bankFoliage(item,name=item.name){
 const image=images[name],jade=jadeFoliage.get(image);
 if(!jade)return image;
 item.wetlandWeight??=biomeWeight(ecologyAt(item.z),'wetland');
 // Some shoal grasses enter early in the ecotone. Carry sage into that
 // middle distance, leaving the established shoal's gold artwork intact.
 return item.wetlandWeight>jade.minWetland?jade.image:image;
}
async function bakeWetlandShader(name,painted){
 if(!useWetlandShader)return painted;
 const native=wetlandSpecies.test(name),shared=jadeFoliage.get(painted);
 if(!native&&!(shared&&name.startsWith('b-')))return painted;
 try{
  wetlandShaderModule??=import(new URL('../wetland-shader.js',textureRoot));
  const {bakeWetlandPigment}=await wetlandShaderModule;
  const source=shared?.image||painted;
  const shaded=bakeWetlandPigment(source);
  if(!shaded)return painted;
  shaded.spriteAspect=spriteAspect(source);
  if(!shared)return shaded;
  shared.image=shaded;
 }catch{/* Keep the Canvas 2D material if the optional shader is unavailable. */}
 return painted;
}
const textures = {
 'pirate-art': 'pirate-art.bc96da64efee.webp',
 'a-flat-stone': 'a-flat-stone.1f65fb80c693.webp',
 'a-water-glaze': 'a-water-glaze.9896b3adaf76.webp',
 'b-low-arch': 'b-low-arch.0747e196eeab.webp',
 'b-open-sedge': 'b-open-sedge.1475fef14437.webp',
 'b-reed-sweep': 'b-reed-sweep.23f12c5d8753.webp',
 'bank-bent-grass': 'bank-bent-grass.89360ead9956.webp',
 'bank-fern': 'bank-fern.c1c63e706af3.webp',
 'bank-nasturtium': 'bank-nasturtium.e0aca5bd07a6.webp',
 'bank-sedge': 'bank-sedge.32ca13b7913c.webp',
 'bed-shadow-blue': 'bed-shadow-blue.9c9a184e9a5c.webp',
 'bed-shadow-flat': 'bed-shadow-flat.d3e022411d8b.webp',
 'bed-shadow-gold': 'bed-shadow-gold.e8b571bef1dc.webp',
 'bed-shadow-ochre': 'bed-shadow-ochre.e4ef977f452a.webp',
 'bed-shadow-slate': 'bed-shadow-slate.66a4f3bbb2c5.webp',
 'c-underwater-silt': 'c-underwater-silt.b4fd5d27a85e.webp',
 'c-wet-bank': 'c-wet-bank.6feca36e5686.webp',
 'deckle': 'deckle.9c1fc4d38f7f.webp',
 'drift-prop-branch': 'drift-prop-branch.a44493659dd1.webp',
 'drift-prop-litter-a': 'drift-prop-litter-a.60a4dab69bc5.webp',
 'drift-prop-litter-b': 'drift-prop-litter-b.233999171d3d.webp',
 'drift-prop-root-a': 'drift-prop-root-a.4562df7b5885.webp',
 'drift-prop-root-b': 'drift-prop-root-b.eb3213c3ea90.webp',
 'drift-prop-wrack-a': 'drift-prop-wrack-a.179e841087e6.webp',
 'drift-prop-wrack-b': 'drift-prop-wrack-b.3fad6bde0c33.webp',
 'flora-meadow-bent': 'flora-meadow-bent.7e3f0d43a97f.webp',
 'flora-meadow-flowers': 'flora-meadow-flowers.ef522d40a3f0.webp',
 'flora-meadow-olive': 'flora-meadow-olive.22f0fa8d3d7d.webp',
 'flora-meadow-verge': 'flora-meadow-verge.293b021904fc.webp',
 'flora-shoal-gold': 'flora-shoal-gold.046eeae916e6.webp',
 'flora-v2-bough': 'flora-v2-bough.9ecfcc770d7d.webp',
 'flora-v2-cattail': 'flora-v2-cattail.abe1d6cc339f.webp',
 'flora-v2-daisy': 'flora-v2-daisy.3366a684b7db.webp',
 'flora-v2-fern': 'flora-v2-fern.320ccd14a3a7.webp',
 'flora-v2-meadow-hero': 'flora-v2-meadow-hero.35c8bbc06b37.webp',
 'flora-v2-oat': 'flora-v2-oat.f5b817530fad.webp',
 'flora-v2-reed': 'flora-v2-reed.050efa3aa4a8.webp',
 'flora-v2-sage': 'flora-v2-sage.dca39d11fa22.webp',
 'flora-v2-shoal-hero-a': 'flora-v2-shoal-hero-a.f563301895ee.webp',
 'flora-v2-shoal-hero-b': 'flora-v2-shoal-hero-b.6009137c1b8f.webp',
 'flora-v2-straw': 'flora-v2-straw.b942fecd5c24.webp',
 'flora-v2-umbel': 'flora-v2-umbel.40a9c2beee08.webp',
 'flora-v2-wet-hero-a': 'flora-v2-wet-hero-a.8fd56739992f.webp',
 'flora-v2-wet-hero-b': 'flora-v2-wet-hero-b.461898cb1e9e.webp',
 'flora-v2-wet-hummock': 'flora-v2-wet-hummock.4fc214480396.webp',
 'flora-wetland-cattails': 'flora-wetland-cattails.dbea220232ca.webp',
 'flora-wetland-reeds': 'flora-wetland-reeds.584b8c189b14.webp',
 'flora-wetland-sedge': 'flora-wetland-sedge.531f3adcf05d.webp',
 'flora-wetland-sword': 'flora-wetland-sword.88813c4ca92c.webp',
 'folded-boat': 'folded-boat.d0c37451e08c.webp',
 'hull-shadow': 'hull-shadow.80604c13d089.webp',
 'leaf-sprig': 'leaf-sprig.d086d4ffabff.webp',
 'leaves': 'leaves.dbc08b4b0ebe.webp',
 'light-flash': 'light-flash.4ba3f3750ddb.webp',
 'light-fork': 'light-fork.4f99b3e86e38.webp',
 'light-lace': 'light-lace.af171c473086.webp',
 'light-ribbon': 'light-ribbon.cba64b4fbf04.webp',
 'light-ripple': 'light-ripple.36c84dcda3d6.webp',
 'light-spark': 'light-spark.d10849f8ffbc.webp',
 'light-star': 'light-star.18d2ee8fc73f.webp',
 'light-streak': 'light-streak.91c41c9d683f.webp',
 'lithic-boulder-0': 'lithic-boulder-0.ff585d34fbb0.webp',
 'lithic-boulder-1': 'lithic-boulder-1.0ccde96aab9f.webp',
 'lithic-boulder-2': 'lithic-boulder-2.5d644b2796dd.webp',
 'lithic-cobbles-chalk': 'lithic-cobbles-chalk.8e56842bf26b.webp',
 'lithic-cobbles-ochre': 'lithic-cobbles-ochre.85f8cf740014.webp',
 'lithic-cobbles-slate': 'lithic-cobbles-slate.2b9dbef852b3.webp',
 'lithic-immersed-gold': 'lithic-immersed-gold.5c28df18d073.webp',
 'lithic-immersed-olive': 'lithic-immersed-olive.8e7fd164308b.webp',
 'lithic-immersed-slate': 'lithic-immersed-slate.3f8e64d07643.webp',
 'lithic-wet-green': 'lithic-wet-green.b1894914af97.webp',
 'lithic-wet-ochre': 'lithic-wet-ochre.082895e52342.webp',
 'lithic-wet-slate': 'lithic-wet-slate.94091dbf394b.webp',
 'paper-tooth': 'paper-tooth.2df00cd5bf81.webp',
 'reeds-front': 'reeds-front.35f81293c1c3.webp',
 'reeds-right': 'reeds-right.cbbfebafcbfe.webp',
 'river-material': 'river-material.bd42275422b5.webp',
 'rock-bank-gravel': 'rock-bank-gravel.daaf8b534ff4.webp',
 'rock-exposed-cool': 'rock-exposed-cool.4c0ea55b2e7f.webp',
 'rock-exposed-tan': 'rock-exposed-tan.17181773c37d.webp',
 'shore-chalk': 'shore-chalk.901fbf5b31c8.webp',
 'shore-sienna': 'shore-sienna.59ba198fd74f.webp',
 'stone-blue': 'stone-blue.8c1014163505.webp',
 'stone-flat': 'stone-flat.25b10ae5a876.webp',
 'stone-gold': 'stone-gold.1912962af40b.webp',
 'stone-ochre': 'stone-ochre.98c81f15fd3b.webp',
 'stone-slate': 'stone-slate.0d965710b286.webp',
 'wash-deep': 'wash-deep.1dc67fc3d370.webp',
 'wash-leaf': 'wash-leaf.f392100166c5.webp',
 'wash-ochre': 'wash-ochre.5e3bd0f1748e.webp',
 'wash-paper': 'wash-paper.6829c5be05a6.webp',
 'wash-sage': 'wash-sage.be1d6e9ded93.webp',
 'wash-sun': 'wash-sun.82bc7243a0c9.webp',
 'watercolor-terrain': 'watercolor-terrain.4ca1c3469c92.webp',
 'wet-grain': 'wet-grain.5647d97ece39.webp',
};
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const mix = (a,b,t) => a+(b-a)*t;
const mod = (v,n) => ((v%n)+n)%n;
const smooth = x => { x=clamp(x,0,1); return x*x*(3-2*x); };
const rand = k => { const v=Math.sin(k*127.1+311.7)*43758.5453;return v-Math.floor(v); };
// Screen projection is the inverse of a single pinhole camera in the
// authored viewport. Only extreme top/bottom outside the usable frustum
// use their tangent continuations, holding perspective width at that edge.
const legacyDepth=y=>oldLens*(oldCameraHeight/(y-oldHorizon)-1);
const legacyScale=y=>{
 if(y<0)y=-55*(1-Math.exp(y/55));
 if(y>BASE_H)y=BASE_H+78*(1-Math.exp((BASE_H-y)/78));
 return (y-oldHorizon)/oldCameraHeight;
};
const legacyFar=legacyDepth(0),legacyNear=legacyDepth(BASE_H);
const legacyFarSlope=oldLens*oldCameraHeight/oldHorizon**2;
const legacyNearSlope=oldLens*oldCameraHeight/(BASE_H-oldHorizon)**2;
const legacyDepthAt=y=>y<0?legacyFar-y*legacyFarSlope:y>BASE_H?legacyNear-(y-BASE_H)*legacyNearSlope:legacyDepth(y);
const yDepth=q=>lens*(CAMERA_HEIGHT/(q-horizon)-1);
const projectionTop=horizon+CAMERA_HEIGHT*.42,projectionBottom=horizon+CAMERA_HEIGHT*1.70;
const projectionFar=yDepth(projectionTop),projectionNear=yDepth(projectionBottom);
const farSlope=lens*CAMERA_HEIGHT/(projectionTop-horizon)**2;
const nearSlope=lens*CAMERA_HEIGHT/(projectionBottom-horizon)**2;
function depthAt(y){
 const q=y-UP;
 return q<projectionTop?projectionFar+(projectionTop-q)*farSlope:
        q>projectionBottom?projectionNear-(q-projectionBottom)*nearSlope:yDepth(q);
}
function screenY(z,clipW=lens+z){
 return UP+(z>projectionFar?projectionTop+(projectionFar-z)/farSlope:
        z<projectionNear?projectionBottom+(projectionNear-z)/nearSlope:horizon+CAMERA_HEIGHT*lens/clipW);
}
function scaleAt(y){return clamp((y-UP-horizon)/CAMERA_HEIGHT,.42,1.70);}
// Artist's layout at the first bend, converted to world-space bank coordinates.
const survey = [
 [-35,367,586],[0,408,624],[27,431,688],[47,405,701],[71,319,696],
 [98,248,666],[129,155,621],[157,107,573],[189,67,534],[219,46,516],
 [240,37,524],[264,35,590],[290,43,675],[318,55,722],[353,76,750],
 [388,102,775],[422,147,791],[465,181,802],[510,212,811],[548,237,827]
].map(([y,l,r])=>({z:legacyDepthAt(y),l:(l-CX)/legacyScale(y),r:(r-CX)/legacyScale(y)})).reverse();
function slope(i,k){
 const a=survey[Math.max(0,i-1)],b=survey[i],c=survey[Math.min(survey.length-1,i+1)];
 if(a===b||b===c)return (c[k]-a[k])/(c.z-a.z);
 const pre=(b[k]-a[k])/(b.z-a.z),post=(c[k]-b[k])/(c.z-b.z);
 return pre*post<=0?0:2*pre*post/(pre+post);
}
for(let i=0;i<survey.length;i++){survey[i].dl=slope(i,'l');survey[i].dr=slope(i,'r');}
function wild(z){
 const c=185*Math.sin(z*.0064+.7)+112*Math.sin(z*.0113-1.2)+64*Math.sin(z*.0012);
 const h=300+19*Math.sin(z*.0046)+9*Math.sin(z*.018+.6);
 return [c-h,c+h];
}
function banks(z){
 const first=survey[0],last=survey[survey.length-1];
 if(z<first.z||z>last.z){
   const a=z<first.z?first:last, delta=z-a.z, w=wild(z), h=smooth(Math.abs(delta)/230);
   return [mix(a.l+a.dl*delta,w[0],h),mix(a.r+a.dr*delta,w[1],h)];
 }
 let lo=0,hi=survey.length-1;
 while(hi-lo>1){const m=(lo+hi)>>1;if(survey[m].z<=z)lo=m;else hi=m;}
 const a=survey[lo],b=survey[hi],span=b.z-a.z,f=(z-a.z)/span,f2=f*f,f3=f2*f;
 const h0=2*f3-3*f2+1,h1=-2*f3+3*f2,h2=(f3-2*f2+f)*span,h3=(f3-f2)*span;
 return [a.l*h0+b.l*h1+a.dl*h2+b.dl*h3,a.r*h0+b.r*h1+a.dr*h2+b.dr*h3];
}
const center = z => {const e=banks(z);return (e[0]+e[1])*.5;};
const startCenter = center(0);
const game = {t:0,s:0,x:0,v:0,cam:0,heading:-.45,weather:0,fromWeather:0,weatherMix:1,
 nextWeather:8+trialWeatherRandom()*4,stormSeen:false,thunderAt:Infinity,flash:0,bolt:0,hit:false,burn:0,epoch:0,
 wake:[],lastWake:-1,rockContact:null,rockDrag:0,keys:{},pointer:null,ready:false,pirateAt:Infinity,piratePoofAt:-Infinity};
function point(x,z){
 const dz=z-game.s,clipW=lens+dz,y=screenY(dz,clipW),k=scaleAt(y);
 return {x:CX+(x-game.cam)*k,y,k,clipW};
}
function stonePoint(u,z){const b=banks(z);return point(mix(b[0],b[1],u),z);}
function fromScreen(x,y){const z=legacyDepthAt(y);return {x:(x-CX)/legacyScale(y),z};}
const items=[];
function place(name,x,y,w,layer,angle=0){
 const p=fromScreen(x,y),k=legacyScale(y),b=banks(p.z);
 const item={name,z:p.z,u:(p.x-b[0])/(b[1]-b[0]),w:w/k,layer,angle,id:items.length+1};
 if(layer==='plant'||layer==='crown'){
  item.layer='plant';item.side=item.u<.5?0:1;
  const sign=item.side?1:-1;
  item.x=b[item.side]+sign*Math.max(item.w*.29+7,sign*(p.x-b[item.side]));
 }
 items.push(item);
}
for(const [name,x,y,w] of [
 ['ochre',192,266,90],['flat',250,285,52],['slate',429,194,72],['gold',466,207,40],['slate',479,160,53],
 ['gold',266,457,86],['flat',304,481,52],['blue',588,420,83],['flat',646,460,89],
 ['gold',176,405,47],['ochre',207,420,34]])place('stone-'+name,x,y,w,'bed');
for(const [name,x,y,w] of [
 ['fork',309,190,96],['ribbon',278,233,111],['spark',136,233,52],['lace',435,274,143],['flash',533,340,93],
 ['ripple',466,79,100],['star',530,421,80],['streak',242,335,139],['ripple',566,109,62],
 ['ribbon',393,427,123],['fork',565,460,98],['spark',338,213,34],['ribbon',524,23,73]
])place('light-'+name,x,y,w,'light');
place('reeds-front',99,447,162,'plant');place('reeds-right',629,247,171,'plant');
place('leaves',105,132,232,'crown');
place('leaf-sprig',45,44,113,'crown',-.26);place('leaf-sprig',123,31,104,'crown',.16);
place('reeds-front',13,269,87,'plant',-.14);
place('bank-fern',120,339,64,'crown',.17);
place('bank-sedge',671,146,47,'plant',-.14);
place('bank-nasturtium',163,465,55,'crown',.15);
place('bank-bent-grass',64,405,88,'plant',-.08);
place('bank-fern',718,238,64,'crown',.09);
// Glazes occupy the riverbed in world coordinates; rocks and moving light lie above them.
for(const [color,x,y,w,h,angle,alpha] of [
 ['sun',122,221,174,87,-.72,.68],['sun',163,294,145,65,.35,.40],
 ['sun',247,409,206,115,.38,.28],['sun',486,300,205,73,.37,.53],
 ['deep',623,290,233,69,.34,.74],['deep',704,322,110,65,.43,.37],
 ['deep',611,23,178,86,.47,.81],['deep',147,145,162,42,-.53,.47],
 ['deep',335,83,186,32,-.32,.46],['deep',553,360,145,56,.46,.19],
 ['sun',348,208,123,71,.25,.32],
 ['sun',518,394,158,51,-.24,.43],['sun',565,426,119,40,.2,.32],
 ['deep',469,444,141,48,.31,.23],
 ['leaf',70,89,170,85,-.42,.84],['leaf',117,71,150,76,-.33,.66],
 ['ochre',275,27,184,85,-.22,.68],['paper',231,56,166,54,-.28,.59],
 ['sage',679,218,179,74,-.06,.64],['ochre',687,148,190,51,-.48,.59],
 ['ochre',89,452,172,77,.26,.69],['sage',96,486,193,57,.19,.66]
]){
 const layer=(color==='sun'||color==='deep')?'wash':'land';
 place('wash-'+color,x,y,w,layer,angle);const p=items[items.length-1];p.aspect=h/w;p.opacity=alpha;
}
const stones=['ochre','blue','gold','slate','flat'];
const goldShoalHero='flora-v2-shoal-hero-b';
const bankRoot={'bank-sedge':.55,'bank-fern':.53,'bank-nasturtium':.45,'bank-bent-grass':.29,
 'flora-v2-shoal-hero-a':0.4987,[goldShoalHero]:0.6336};
const lights=['fork','lace','ripple','spark','ribbon','star','streak','flash'];
const reaches=[
 {name:'meadow',land:[205,192,94,.25],water:[145,178,128,.23],glaze:[96,139,123,.72],
  plants:['flora-meadow-bent','flora-meadow-olive','flora-meadow-verge','flora-meadow-bent','flora-meadow-olive','flora-meadow-flowers','bank-bent-grass','flora-meadow-verge']},
 {name:'wetland',land:[70,122,86,.39],water:[83,139,117,.49],glaze:[77,114,105,.73],
  plants:['flora-wetland-reeds','flora-wetland-cattails','flora-wetland-sedge','flora-wetland-reeds','flora-wetland-sword','flora-wetland-cattails','flora-wetland-sword','bank-fern']},
 {name:'shoal',land:[215,194,145,.30],water:[212,195,133,.54],glaze:[123,147,107,.76],
  plants:['rock-bank-gravel','flora-shoal-gold','rock-bank-gravel','flora-shoal-gold','flora-meadow-bent','rock-bank-gravel','flora-shoal-gold']},
 {name:'grove',land:[151,155,87,.25],water:[77,140,123,.21],glaze:[34,99,125,.84],
  plants:['bank-fern','flora-meadow-verge','bank-nasturtium','flora-wetland-sedge','bank-fern','flora-meadow-flowers','flora-shoal-gold']}
];
const reachLength=1550,blockLength=192,maxRiverBlocks=96;
const riverBlocks=new Map();
const shoalTriplets=new WeakMap();
const ecotoneStart=.10,ecotoneSpan=.80;
function ecotoneMix(phase){return smooth((phase-ecotoneStart)/ecotoneSpan);}
function ecologyAt(z){
 const n=Math.floor(z/reachLength),phase=z/reachLength-n;
 return {from:reaches[mod(n,4)],to:reaches[mod(n+1,4)],mix:ecotoneMix(phase)};
}
// Placement is shared world space, not screen decoration. The dense primary
// stands break up into occasional gaps; inland lobes and groundcover don't
// align to the same stations or form parallel rows.
const visualFlora={
 meadow:{lip:['meadow-blades','daisy'],mid:['umbel','daisy','umbel'],outer:['umbel','daisy'],tall:1.04,mega:226},
 wetland:{lip:['cattail','reed','cattail','fern'],mid:['reed','cattail','fern'],outer:['fern','reed','fern'],tall:1.15,mega:225},
 shoal:{lip:['oat','straw','straw'],mid:['sage','oat','straw'],outer:['sage','straw'],tall:1.03,mega:218},
 grove:{lip:['fern','daisy','umbel'],mid:['fern','umbel','fern'],outer:['fern','umbel'],tall:1.04,mega:216}
};
function biomeWeight(e,name){return (e.from.name===name?1-e.mix:0)+(e.to.name===name?e.mix:0);}
function reedGrowth(wet){
 return Math.pow(clamp((wet-.14)/.86,0,1),.74);
}
function addBankGrowth(all,index){
 const base=index*blockLength;
 for(let side=0;side<2;side++){
  const sign=side?1:-1;
  const add=(z,inset,w,pool,key,tall,contrast,reflect=false)=>{
   const name=pool[Math.floor(rand(key+11)*pool.length)];
   const isReed=name==='reed'||name==='cattail'||name.startsWith('wet-hero');
   const isMass=name==='wet-hummock';
   const e=(isReed||isMass)?ecologyAt(z):null;
   const wet=e?biomeWeight(e,'wetland'):1;
   const height=isReed?reedGrowth(wet):isMass?Math.pow(clamp((wet-.095)/.905,0,1),.63):1;
   if(height<=0||contrast<.035)return null;
   // Keep the world-space root fixed; scale blades from their own base.
   // Their last low silhouettes lose contrast before the neighboring reach.
   const wide=((name==='reed'||name==='cattail')?.56:.49)+.51*height;
   const texture=name==='meadow-blades'?'flora-meadow-bent':'flora-v2-'+name;
   const o={layer:'plant',floraV2:true,name:texture,side,x:banks(z)[side]+sign*inset,
     z,w:w*wide,id:key,aspect:tall*height/wide,contrast:contrast*smooth(height/(isReed?.28:.21)),
     reflect:reflect&&name!=='fern',ecoHeight:height,
     flip:rand(key+14)<.5?-1:1,angle:(rand(key+15)-.5)*.115};
   // Move only this grass station inland, retaining the released artwork and footprint.
   if(key===46041 && side===1 && name==='shoal-hero-b'){
    o.x+=104;
   }
   all.push(o);return o;
  };
  // Emergent stems closest to the water followed by low overlapping roots.
  // Alternate designed groupings between banks. Each bank gets a different
  // staggered station in roughly 340 world units; the foreground and the far
  // bank therefore don't mirror each other.
  for(let station=Math.floor((base-170)/348);station<=Math.floor((base+blockLength)/348);station++){
   const key=station*3803+side*2311+9503;
   const z=station*348+side*171+34+rand(key+8)*76;
   if(z<base||z>=base+blockLength)continue;
   const e=ecologyAt(z),wet=biomeWeight(e,'wetland');
   const next=e.from.name==='wetland'?e.to.name:e.from.name;
   function placeHero(zone,at,k,weight=1){
    const damp=zone==='wetland',dry=zone==='shoal';
    const w=(damp?375:dry?337:286)*(1+rand(k+5)*(damp?.20:.21))*(damp?1:(.73+.27*weight));
    const species=damp?(rand(k+12)<.5?'wet-hero-a':'wet-hero-b'):dry?(rand(k+12)<.5?'shoal-hero-a':'shoal-hero-b'):'meadow-hero';
    const tall=damp?1.20:dry?1.13:.94;
    const o=add(at,w*(damp?.303:dry?.345:.366)+rand(k+16)*7,w*(damp?.912:1),[species],k,tall,
       damp?.99:.99*smooth(weight/.40),damp);
    if(o){o.hero=true;o.flip=side?-1:1;}
   }
   if(wet>0){
    // Phased succession: incoming biomes get their own nearby roots while
    // the same seeded reed stations taper, instead of swapping the hero.
    if(wet>.14)placeHero('wetland',z,key);
    if(wet<.96){
     const direction=e.to.name==='wetland'?-1:1;
     const at=z+direction*(25+rand(key+28)*31);
     const neighborWeight=biomeWeight(ecologyAt(at),next);
     if(neighborWeight>.035)placeHero(next,at,key+911,neighborWeight);
    }
    if(wet>.10){
     const mound=z+13+22*rand(key+21),mw=251+59*rand(key+23);
     const o=add(mound,219+42*rand(key+25),mw,['wet-hummock'],key+20,.94,.99);
     if(o)o.backMass=true;
    }
   }else placeHero((rand(key+2)<e.mix?e.to:e.from).name,z,key);
  }
  for(let j=0;j<4;j++){
   const key=index*5081+side*1297+j*291+7111;
   const z=base+(j+.09+rand(key)*.77)*blockLength/4;
   const e=ecologyAt(z),zone=(rand(key+2)<e.mix?e.to:e.from).name,p=visualFlora[zone];
   const cover=.50+.35*Math.sin(z*.0093+side*4.4)+.17*Math.sin(z*.023+side*2.2);
   if(cover<(zone==='shoal'?.40:zone==='wetland'?.12:.24)&&rand(key+4)>.18)continue;
   const hero=j===1&&cover>.56,w=hero?p.mega*(.69+.22*rand(key+5)):(71+58*rand(key+5));
   // Protect the hierarchy: don't pile a medium tuft on the leading edge
   // of a large first-plane motif.
   if(all.some(o=>o.hero&&o.side===side&&Math.abs(o.z-z)<31))continue;
   const lip=zone==='meadow'?[p.lip[j%2]]:p.lip;
   const lipScale={meadow:j%2?1.31:1.72,wetland:1.40,shoal:1.32,grove:1}[zone];
   const rootInset={meadow:.12,wetland:.15,shoal:.17,grove:hero?.28:.23}[zone];
   const leafHeight=p.tall*(.87+.23*rand(key+6))*(zone==='wetland'?1.17:1);
   add(z,w*rootInset+2+rand(key+3)*10,w*lipScale,lip,key,leafHeight,.98,zone==='wetland');
   if(hero){
    const foot=55+34*rand(key+22),dz=3+rand(key+23)*10;
    add(z-dz,w*.32+rand(key+19)*35,foot,zone==='wetland'?['fern']:zone==='shoal'?['sage']:['daisy'],key+19,.81,1);
   }
  }
  for(let j=0;j<4;j++){
   const key=index*5171+side*1571+j*317+6177;
   const z=base+(.13+j+rand(key+1)*.74)*blockLength/4;
   const e=ecologyAt(z),zone=(rand(key+2)<e.mix?e.to:e.from).name,p=visualFlora[zone];
   if(rand(key+7)<(zone==='shoal'?.27:.10))continue;
   const cover=.52+.33*Math.sin(z*.0063+side*2.7)+.21*Math.sin(z*.0151+side*.73);
   const wet=zone==='wetland',mass=wet&&j>1&&rand(key+9)<.69;
   const w=(mass?296:j%2?125:164)*(.73+.31*rand(key+5));
   const inset=66+j*60+96*rand(key+6)+51*cover;
   const reed=wet&&!mass;
   const pool=mass?['wet-hummock']:reed?['reed']:j<3?p.mid:p.outer;
   const height=p.tall*(reed?1.02+.12*rand(key+8):.75+.21*rand(key+8));
   const o=add(z,inset*(reed?.54:1)+(mass?42:0),w*(reed?1.16:1),pool,key,height,mass?.99:reed?.91:.87+.07*rand(key+9));
   if(o&&mass)o.backMass=true;
  }
  // Far-bank colonies round off the scene when a curve exposes extra land.
  // Width and plant height vary independently; breaks leave visible wash.
  for(let j=0;j<3;j++){
   const key=index*3109+side*3911+j*571+2431;
   const z=base+(.05+j+.85*rand(key+1))*blockLength/3;
   const e=ecologyAt(z),zone=(rand(key+2)<e.mix?e.to:e.from).name,p=visualFlora[zone];
   const w=(zone==='wetland'?289:236)*(.7+.63*rand(key+5));
   const wet=zone==='wetland';
   const farReed=wet&&j===1;
   const pool=farReed?['reed']:wet?['wet-hummock']:p.outer;
   const inset=(farReed?266:375+j*170)+rand(key+6)*128;
   const height=farReed?1.04+.10*rand(key+7):.70+.20*rand(key+7);
   const o=add(z,inset,farReed?w*.84:w,pool,key,height,wet?.96:.83);
   if(o)o.backMass=true;
  }
  // An occasional oak bough comes in from an outer bank, not a repeating vignette.
  const key=index*7919+side*7877+319;
  const z=base+30+rand(key+2)*110,e=ecologyAt(z);
  const zone=(rand(key+3)<e.mix?e.to:e.from).name;
  if((zone==='meadow'||zone==='grove')&&rand(key+4)<.15){
   const w=340+rand(key+6)*128;
   add(z,w*.47,w,['bough'],key,1.04,.93);
   const bough=all[all.length-1];bough.canopy=true;bough.flip=side?-1:1;
  }
 }
}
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
const rockPalette={
 meadow:{bed:'lithic-immersed-olive',bank:'lithic-cobbles-chalk',wet:'lithic-wet-green',bedAlpha:.64},
 wetland:{bed:'lithic-immersed-slate',bank:'lithic-cobbles-slate',wet:'lithic-wet-slate',bedAlpha:.42},
 shoal:{bed:'lithic-immersed-gold',bank:'lithic-cobbles-ochre',wet:'lithic-wet-ochre',bedAlpha:.89},
 grove:{bed:'lithic-immersed-olive',bank:'lithic-cobbles-slate',wet:'lithic-wet-green',bedAlpha:.60}
};
// Build three compact translucent gravel banks once; individual tiny stones
// never consume draw calls. The moving water is composited above this bed.
function paintGravelField(c,variant,source){
 for(let j=0;j<238;j++){
  const key=25219+variant*701+j*13,r=Math.sqrt(rand(key)),a=Math.PI*2*rand(key+1);
  const x=210+Math.cos(a)*r*194,y=91+Math.sin(a)*r*76;
  const w=(6+rand(key+2)**2*34)*(1-.28*r),im=source[j%4===0?'lithic-immersed-slate':'lithic-immersed-gold'];
  c.save();c.translate(x,y);c.rotate((rand(key+3)-.5)*Math.PI);
  c.globalAlpha=(.37+.57*rand(key+4))*(1-r*.34);
  const h=w*im.height/im.width;
  c.drawImage(im,-w*.5,-h*.5,w,h);c.restore();
 }
}
function addRockGeology(all,index){
 const origin=index*blockLength;
 for(let side=0;side<2;side++){
  const sign=side?1:-1;
  // Continuous pockets of eroded cobbles alternate with open, painted soil.
  for(let j=0;j<10;j++){
   const key=30719+index*653+side*277+j*17;
   const z=origin+blockLength*(j+.17+.66*rand(key))/10;
   const e=ecologyAt(z),reach=rand(key+1)<e.mix?e.to:e.from,n=reach.name,p=rockPalette[n];
   const ridge=.5+.31*Math.sin(z*.030+side*1.6)+.19*Math.sin(z*.071+side*5.6);
   if(rand(key+2)>(n==='shoal'?.82:n==='meadow'?.58:n==='wetland'?.42:.43)*(.38+.62*ridge))continue;
   const b=banks(z),spread=(n==='shoal'?60:40)+(n==='wetland'?34:63)*rand(key+3);
   const edgeOffset=spread*.29+(rand(key+4)**2)*(n==='shoal'?64:40);
   const x=b[side]+sign*edgeOffset;
   const bankVariant=n==='shoal'&&rand(key+11)<.25?'lithic-cobbles-slate':p.bank;
   all.push({layer:'rockBank',name:bankVariant,x,z,w:spread,angle:(rand(key+5)-.5)*.58,flip:rand(key+6)<.5?-1:1,lod:rand(key+21)});
   // Saturated, thin wet stone seam sits just on the water side of the bank.
   if(rand(key+7)<(n==='shoal'?.81:n==='wetland'?.48:.69)){
    all.push({layer:'rockBed',name:p.wet,x:b[side]-sign*(5+rand(key+8)*10),z:z+1.2,w:spread*.60,
      angle:(rand(key+9)-.5)*.47,flip:rand(key+10)<.5?-1:1,opacity:n==='wetland'?.82:.91,lod:rand(key+21)});
   }
  }
  // Fully submerged shoal is composed in patches of different scales, rather
  // than a row of opaque individual stones. Water and caustics are above this.
  for(let j=0;j<5;j++){
   const key=81191+index*233+side*73+j*13,z=origin+blockLength*(j+.23+.65*rand(key))/5;
   const e=ecologyAt(z),reach=rand(key+1)<e.mix?e.to:e.from;
   if(reach.name!=='shoal')continue;
   // Overlapping shoal bars extend under the open lane, with gaps where
   // the painted channel can read as a deeper thread.
   const b=banks(z),f=.18+rand(key+2)*.29,w=182+rand(key+5)*151;
   all.push({layer:'rockGravel',name:'lithic-field-'+mod(key,3),x:mix(b[side],b[1-side],f),z,w,
     angle:(rand(key+3)-.5)*.84,flip:1,opacity:.81+.18*rand(key+8),lod:rand(key+9)*.56});
  }
  for(let j=0;j<11;j++){
   const key=varRockKey(index,side,j);
   const z=origin+blockLength*(j+.14+.69*rand(key))/11;
   const e=ecologyAt(z),reach=rand(key+1)<e.mix?e.to:e.from,n=reach.name,p=rockPalette[n];
   const bar=.5+.5*Math.sin(z*.017+side*2.42);
   if(rand(key+2)>(n==='shoal'?.95:n==='meadow'?.52:n==='wetland'?.24:.39)*(.68+.32*bar))continue;
   const b=banks(z);
   const f=n==='shoal'?.035+.40*(.48*bar+.52*rand(key+3)):.08+.21*rand(key+3);
   const x=mix(b[side],b[1-side],f);
   const w=((n==='shoal'?31:43)+rand(key+4)**1.85*(n==='shoal'?90:48))*(1-.56*smooth((f-.17)/.24));
   const name=n==='shoal'&&rand(key+5)<.36?'lithic-immersed-slate':p.bed;
   all.push({layer:'rockBed',name,x,z,w,angle:(rand(key+6)-.5)*1.30,flip:rand(key+7)<.5?-1:1,opacity:p.bedAlpha*(.71+.29*rand(key+9)),lod:rand(key+21)});
   if(n==='shoal'&&rand(key+14)<.82){
    const lensSide=.018+.10*rand(key+16);
    all.push({layer:'rockBed',name:'lithic-immersed-gold',x:mix(b[side],b[1-side],Math.min(.51,f+lensSide)),z:z+8+rand(key+15)*10,
      w:(21+rand(key+12)**2*50)*(1-.40*smooth((f-.17)/.24)),angle:(rand(key+13)-.5)*1.43,flip:1,opacity:.47+.30*rand(key+17),lod:rand(key+22)*.72});
   }
  }
 }
}
function varRockKey(index,side,j){return 51199+index*389+side*153+j*13;}
function paintRockGeology(o){
 // Tiny distant stamps blend out over depth before being culled. The
 // nearest bank/surface art is kept at native density and stays anchored.
 const lodStart=410+o.lod*1500;
 const dist=o.z-game.s;
 if(dist>=lodStart+380)return;
 const p=point(o.x,o.z),im=images[o.name]||bankPaint[o.name],w=o.w*p.k,h=w*im.height/im.width;
 if(p.x+w < 0||p.x-w>W||p.y+h < 0||p.y-h>H)return;
 const fade=dist<=lodStart?1:1-smooth((dist-lodStart)/380);
 const s=Math.sin(o.angle),c=Math.cos(o.angle);
 g.save();g.transform(c*o.flip,s*o.flip,-s,c,p.x,p.y);
 g.globalAlpha=(o.opacity??.99)*fade;
 g.drawImage(im,-w*.5,-h*(o.layer==='rockBank'?.76:.57),w,h);
 g.restore();
}

function riverBlock(index){
 let block=riverBlocks.get(index);if(block)return block;
 const near=index*blockLength,far=near+blockLength;
 const all=items.filter(p=>p.z>=near&&p.z<far);
 for(let i=Math.floor((near-30)/73)-1;i<=Math.ceil(far/73);i++){
   const z=i*73+rand(i+12)*26;
   if(z<legacyDepthAt(-16)&&z>legacyDepthAt(BASE_H+9))continue;
   const side=rand(i+2)<.5,at=side?.08+rand(i+8)*.23:.65+rand(i+7)*.25;
   const make=(name,u,w,layer,j,offset=0,angle=0)=>{
    if(z+offset>=near&&z+offset<far)all.push({name,u,w,z:z+offset,layer,id:i*17+j,angle});
   };
   if(i%2===0){
     make('wash-'+(side?'sun':'deep'),side?.17:.85,125+rand(i+9)*140,'wash',11,0,(rand(i+32)-.5)*.8);
     make('wash-'+(i%4?'sage':'ochre'),side?-.16:1.14,138+rand(i+14)*110,'land',12,4,(rand(i+5)-.5)*.7);
   }
   if(rand(i+33)>.23){
     const w=36+rand(i+29)*53;
     make('stone-'+stones[Math.floor(rand(i+17)*5)],at,w,'bed',1);
     if(rand(i+50)>.42)make('stone-'+stones[Math.floor(rand(i+51)*5)],at+.062,w*.61,'bed',2,-7);
   }
   make('light-'+lights[Math.floor(rand(i+64)*8)],.16+.7*rand(i+56),65+rand(i+93)*72,'light',3);
   if(rand(i+54)>.37)make('light-'+lights[Math.floor(rand(i+97)*8)],.06+rand(i+33)*.88,36+rand(i+35)*58,'light',4,23);
 }
 addBankGrowth(all,index);
 addRockGeology(all,index);
 const triplets=[];
 for(let j=0;j<6;j++){
  const key=index*37+j*9,z=near+(.05+.88*rand(key+2))*blockLength,e=ecologyAt(z);
  if((rand(key+3)<e.mix?e.to:e.from).name!=='shoal')continue;
  const u=j%2?.64+rand(key+4)*.30:.04+rand(key+5)*.27;
  all.push({layer:'shoalBed',name:'pebbles-'+j%3,u,z,w:133+rand(key+11)*103,angle:(rand(key+13)-.5)*.93,id:key});
  const members=[];
  for(let k=0;k<3;k++){
   const stone={layer:'bed',name:'stone-'+stones[Math.floor(rand(key+k+17)*5)],
    u:u+k*.023,z:z-k*2.5,w:(17+rand(key+k+7)*20)*(1-k*.17),angle:rand(key+k)-.5,id:key+k};
   members.push(stone);all.push(stone);
  }
  triplets.push(members);
 }
 const rock=makeOutcrop(index);if(rock)all.push(rock);
 block={items:all.sort((a,b)=>b.z-a.z),rock};
 registerShoalTriplets(triplets,block.items);
 if(riverBlocks.size>=maxRiverBlocks)riverBlocks.delete(riverBlocks.keys().next().value);
 riverBlocks.set(index,block);return block;
}
function registerShoalTriplets(triplets,items){
 if(!triplets.length)return;
 const bed=items.filter(o=>o.layer==='bed');
 const worldX=o=>{const b=banks(o.z);return mix(b[0],b[1],o.u);};
 for(const members of triplets){
  const xs=members.map(worldX);
  // Preserve the original painter order wherever an unrelated stone could
  // cover one of these three between its first and last draw.
  const interleaved=bed.slice(bed.indexOf(members[0])+1,bed.indexOf(members[2])).some(other=>
   !members.includes(other)&&members.some((o,i)=>Math.abs(xs[i]-worldX(other))<(o.w+other.w)*.72+14));
  if(interleaved)continue;
  const group={members,xs};
  for(const member of members)shoalTriplets.set(member,group);
 }
}
function outcropsBetween(near,far){
 const result=[];
 for(let i=Math.floor(near/blockLength);i<=Math.floor(far/blockLength);i++){
  const rock=riverBlock(i).rock;
  if(rock&&rock.z>=near&&rock.z<=far)result.push(rock);
 }
 return result;
}
function visibleDepthRange(from,to=from){
 return [from+depthAt(H+510),to+depthAt(-32)];
}
function visibleItems(){
 const [near,far]=visibleDepthRange(game.s),all=[];
 for(let i=Math.floor(far/blockLength);i>=Math.floor(near/blockLength);i--){
  for(const o of riverBlock(i).items){
   if(o.z<near||o.z>far)continue;
   if(o.layer==='plant'){
    const p=point(o.x,o.z),w=p.k*o.w;
    if(p.x+w<0||p.x-w>W||p.y-w*(o.canopy?2.1:o.hero?3.45:1.65)>H)continue;
   }
   all.push(o);
  }
 }
 return all;
}
let rows;function buildRows(){rows=Array.from({length:H},(_,y)=>({z:depthAt(y+.5),dz:depthAt(y)-depthAt(y+1),k:scaleAt(y+.5)}));}
buildRows();
let waterWrapped,wetSeamless;
let bankPaint;
async function freezePaint(layer){
 if(typeof createImageBitmap==='function'){
  try{return await createImageBitmap(layer);}
  catch{/* Decode the same painted pixels on older browsers. */}
 }
 return new Promise((resolve,reject)=>{
  const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Painted material'));
  im.src=layer.toDataURL('image/png');
 });
}
async function wrapMaterial(image){
 const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height,kx=w/image.width,ky=h/image.height;
 // Only the water bands of the source sheet are sampled, including the bank margins and hull refraction.
 const left=Math.floor(680*kx),width=Math.ceil(1122*kx)-left,wrap=Math.ceil(24*ky);
 const layer=createTrialCanvas(width,h+wrap);
 const c=layer.getContext('2d');
 c.drawImage(image,left,0,width,h,0,0,width,h);
 c.drawImage(layer,0,0,width,wrap,0,h,width,wrap);
 return {canvas:kx===1&&ky===1?await freezePaint(layer):layer,kx,ky,left};
}
async function prepareBankPaint(source,compact,staged=false){
 const jobs=[],sheets={};
 function sheet(key,width,height,paint){
  const layer=createTrialCanvas(width,height);
  const c=layer.getContext('2d');paint(c);
  if(compact){sheets[key]=layer;return;}
  const job=freezePaint(layer).then(im=>{sheets[key]=im;});
  if(staged)return job.then(()=>new Promise(requestAnimationFrame));
  jobs.push(job);
 }
 for(let v=0;v<3;v++){
  const job=sheet('lithic-field-'+v,420,182,c=>paintGravelField(c,v,source));
  if(staged)await job;
 }
 for(let v=0;v<3;v++){
  const job=sheet('pebbles-'+v,256,143,c=>{
   c.globalAlpha=.37;c.drawImage(source['wash-sun'],0,4,251,131);c.globalAlpha=1;
   for(let i=0;i<80;i++){
    const key=v*131+i*11,angle=rand(key+3)*Math.PI*2,r=Math.sqrt(rand(key+4));
    const x=128+Math.cos(angle)*r*108,y=70+Math.sin(angle)*r*58;
    const w=(7+rand(key+5)**2*27)*(1-.38*r),im=source['stone-'+stones[Math.floor(rand(key+7)*5)]];
    c.save();c.translate(x,y);c.rotate((rand(key+8)-.5)*.95);c.globalAlpha=.54+.40*rand(key+6);
    c.drawImage(im,-w*.5,-w*.27,w,w*im.height/im.width);c.restore();
   }
   c.globalCompositeOperation='source-atop';c.fillStyle='rgba(202,186,130,.16)';c.fillRect(0,0,256,143);
  });
  if(staged)await job;
 }
 await Promise.all(jobs);
 return sheets;
}
async function prepareArt(source,compact=false,previous=null){
 const same=(...names)=>previous&&names.every(name=>source[name]===previous.source[name]);
 const [water,bank,baked]=await Promise.all([
  same('river-material')?previous.water:wrapMaterial(source['river-material']),
  same('wash-sun','lithic-immersed-slate','lithic-immersed-gold',...stones.map(name=>'stone-'+name))?
   previous.bank:prepareBankPaint(source,compact,!!previous),
  compact&&trialActive&&typeof openingGround!=='undefined'?loadOpeningGround():null,
 ]);
 let wet=previous?.wet,pattern=previous?.pattern;
 if(!same('wet-grain')){
  const grain=source['wet-grain'],w=grain.width,h=grain.height;
  wet=createTrialCanvas(2*w,2*h);
  const c=wet.getContext('2d');
  for(let j=0;j<2;j++)for(let i=0;i<2;i++){c.save();
   c.translate(i*2*w,j*2*h);c.scale(i?-1:1,j?-1:1);c.drawImage(grain,0,0,w,h);c.restore();
  }
 }
 if(!same('paper-tooth')){
  const paper=source['paper-tooth'];
  pattern=g.createPattern(paper,'repeat');
  if((paper.naturalWidth||paper.width)!==paper.width||(paper.naturalHeight||paper.height)!==paper.height)
   pattern.setTransform(new DOMMatrix().scale(paper.width/(paper.naturalWidth||paper.width),paper.height/(paper.naturalHeight||paper.height)));
 }
 const trial=baked||(same('c-wet-bank','c-underwater-silt')?previous.trial:await prepareTrialGround(source,compact?.28:1));
 return {source,water,bank,wet,pattern,ink:same('shore-sienna','shore-chalk')?previous.ink:prepareEdgeInk(source),
  trial,triplets:previous?.triplets??new Map()};
}
function useArt(art){
 images=art.source;
 waterWrapped=art.water;bankPaint=art.bank;wetSeamless=art.wet;
 paperPattern=art.pattern;edgeInk=art.ink;trialGround=art.trial;
 tripletPaint=art.triplets;
}
function paintWaterStrip(sx,sy,sw,sh,x,y,w,h){
 const {canvas,kx,ky,left}=waterWrapped;
 g.drawImage(canvas,(sx-1)*kx-left,sy*ky,sw*kx,sh*ky,x,y,w,h);
}
const bankRowStep=5;
let waterClip;
// Resample the same river scanline on either side of the immersed folds.
// The two outer endpoints keep their original texture coordinates.
function refractRiverRow(flow,y,left,right,scale,sy,sh){
 const k=hullScale,t=(y-flow.top)/flow.height;
 if(t<=0||t>=1)return;
 const shape=Math.sin(Math.PI*t)**.68,cx=mix(flow.noseX,flow.tailX,t);
 const beam=(9+34*shape)*k,radius=beam+(12+5*shape)*k;
 const knots=[Math.round(cx-radius),Math.round(cx-beam),Math.round(cx),Math.round(cx+beam),Math.round(cx+radius)];
 const shift=(4.4+1.3*Math.sin(t*8+game.t*1.4))*shape*k;
 const offsets=[0,shift*(1+.23*flow.o.yaw),0,-shift*(1-.23*flow.o.yaw),0];
 for(let i=0;i<4;i++){
  const x0=knots[i],x1=knots[i+1],lo=Math.max(x0,Math.ceil(left+8*scale),0),hi=Math.min(x1,Math.floor(right-8*scale),W);
  if(hi<=lo)continue;
  const slope=(offsets[i+1]-offsets[i])/(x1-x0);
  const sx=700+(lo+offsets[i]+(lo-x0)*slope-left)/scale;
  paintWaterStrip(sx,sy,(hi-lo)*(1+slope)/scale,sh,lo,y,hi-lo,1);
 }
}
// Paper Drift dry-bank materials. No reads each frame. The atlas holds
// seamless watercolor swatches and pre-blended reaches.
// Batch the static dry plane into affine bands. The source depth at each
// shared y boundary is identical, so the band joins do not split the texture.
const dryAtlasW=560,dryAtlasH=420,dryAtlasSteps=6,dryAtlasColumn=dryAtlasW+2,dryAtlasRow=dryAtlasH+24;
function paintDryGround(){
 const land=images['watercolor-terrain'],kx=(land.naturalWidth||land.width)/land.width,ky=(land.naturalHeight||land.height)/land.height;
 for(let y=0;y<H;){
   const localY=y-UP, n=localY<-28?6:localY<=BASE_H+28?4:8;
   const h=Math.min(n,H-y);
   const z0=game.s+depthAt(y),z1=game.s+depthAt(y+h),zc=(z0+z1)/2;
   const step=scaleAt(y+h*.5)*1.10;
   const reach=Math.floor(zc/reachLength),phase=zc/reachLength-reach;
   const raw=ecotoneMix(phase)*dryAtlasSteps;
   const q=Math.floor(raw);
   const col=q===dryAtlasSteps?mod(reach+1,4):mod(reach,4),slot=q===dryAtlasSteps?0:q,nearNext=slot===dryAtlasSteps-1;
   const nextCol=nearNext?(col+1)%4:col,nextSlot=nearNext?0:slot+1;
   const sy=mod(466-z0*.82,dryAtlasH),sh=(z0-z1)*.82;
   const blend=smooth((raw-q-.19)/.62);
   let a=0,sx=mod((game.cam-CX/(step/1.10))/1.10+336,dryAtlasW);
   while(a<W-.001){
     const pixels=Math.min(dryAtlasW-sx,(W-a)/step),sw=pixels*step;
     if(blend<.999)g.drawImage(land,(col*dryAtlasColumn+sx+1)*kx,(slot*dryAtlasRow+sy)*ky,pixels*kx,sh*ky,a,y,sw+.12,h);
     if(blend>.001){
       g.globalAlpha=blend>.999?1:blend;
       g.drawImage(land,(nextCol*dryAtlasColumn+sx+1)*kx,(nextSlot*dryAtlasRow+sy)*ky,pixels*kx,sh*ky,a,y,sw+.12,h);
       g.globalAlpha=1;
     }
     a+=sw;sx=0;
   }
   y+=h;
 }
}
function terrain(flow){
 paintDryGround();
 const tex=images['river-material'],edgeL=[],edgeR=[];
 // Project one strip per scanline. The terrain image contains materials in channel coordinates.
 for(let y=0;y<H;y++){
  const row=rows[y],z=game.s+row.z,b=banks(z),l=CX+(b[0]-game.cam)*row.k,r=CX+(b[1]-game.cam)*row.k;
  const scale=(r-l)/402;
  const sy=mod(783-z*1.09+Math.sin(z*.002)*41,tex.height);
  const sh=Math.max(.12,row.dz*1.09);
  // Dry-bank pigment is bound to the world plane; it does not stretch when the river turns.

  const margin=10;
  paintWaterStrip(700-margin,sy,402+margin*2,sh,l-margin*scale,y,(402+margin*2)*scale,1);
  if(flow&&y>flow.top&&y<flow.top+flow.height)refractRiverRow(flow,y,l,r,scale,sy,sh);
  if(y%bankRowStep===0||y===H-1){edgeL.push([l+1,y]);edgeR.push([r-1,y]);}
 }
 waterClip=[...edgeL,...edgeR.reverse()];
}
function traceRiver(path){
 path.moveTo(...waterClip[0]);for(let i=1;i<waterClip.length;i++)path.lineTo(...waterClip[i]);path.closePath();
}
function clipRiver(path){
 if(path){g.clip(path);return;}
 g.beginPath();traceRiver(g);g.clip();
}
function stoneInsideWater(x,y,halfW,halfH){
 const pad=3; // Scene pixels for filtered image edges and bank antialiasing.
 const left=x-halfW-pad,right=x+halfW+pad,top=y-halfH-pad,bottom=y+halfH+pad;
 const last=waterClip.length-1,lastRow=waterClip.length/2-1;
 if(!(halfW>0&&halfH>0&&top>waterClip[0][1]&&bottom<waterClip[lastRow][1]))return false;
 // Each bank is linear between adjacent sampled rows. Include both endpoints
 // of every crossed segment, including the shorter strip at the bottom.
 const first=Math.floor(top/bankRowStep),end=Math.min(lastRow,Math.ceil(bottom/bankRowStep));
 for(let i=first;i<=end;i++){
  if(!(left>waterClip[i][0]&&right<waterClip[last-i][0]))return false;
 }
 return true;
}
function washPatch(o){
 const p=stonePoint(o.u,o.z),im=images[o.name],w=o.w*p.k,h=w*(o.aspect||.48);
 g.save();g.translate(p.x,p.y);g.rotate(o.angle);g.globalAlpha=o.opacity||.63;
 g.drawImage(im,-w/2,-h/2,w,h);g.restore();
}
function dryClip(){
 g.beginPath();g.rect(0,0,W,H);g.moveTo(...waterClip[0]);
 for(let i=1;i<waterClip.length;i++)g.lineTo(...waterClip[i]);g.closePath();g.clip('evenodd');
}
// Paper Drift: topographic banks only. Do not apply to water, physics, or collision.
const landformPalette={
 // Three non-overlapping pigment tones: damp cut, exposed face, and grassy/gravelled shelf.
 meadow:{cut:[76,83,50,.55],face:[160,143,80,.41],shelf:[177,173,93,.23]},
 wetland:{cut:[42,67,50,.59],face:[73,94,53,.31],shelf:[96,118,67,.19]},
 shoal:{cut:[108,101,74,.55],face:[167,146,102,.31],shelf:[203,181,129,.21]},
 grove:{cut:[61,81,46,.56],face:[119,114,58,.33],shelf:[118,135,68,.21]},
};
const landformShapes={
 // The meadow has broad rolling headlands. Reed margins instead break into low, narrow islands.
 meadow:[41,107,176,8,21,.68],
 wetland:[15,50,103,3.8,12,1.14],
 shoal:[52,71,137,5.4,17,.90],
 grove:[29,88,147,9,25,.83]
};

function landformAt(z,side,e=ecologyAt(z)){
 const a=landformShapes[e.from.name],b=landformShapes[e.to.name],t=e.mix;
 const s=side?1:-1,j=side*8.07;
 const slow=.55*Math.sin(z*.0089+j)+.28*Math.sin(z*.0191-j*1.7)+.17*Math.sin(z*.0398+j*2.2);
 const bays=.66*Math.sin(z*.0164-j)+.34*Math.sin(z*.0469+j*1.7);
 const nick=.52*Math.sin(z*.087-j*1.8)+.33*Math.sin(z*.144+j)+.15*Math.sin(z*.246+j*2.7);
 const ribbon=mix(a[5],b[5],t);
 const w1=mix(a[0],b[0],t)*(1+ribbon*.43*slow+.21*bays)+4*nick;
 const w2=w1+mix(a[1],b[1],t)*(1+.40*bays-.19*slow);
 const w3=w2+mix(a[2],b[2],t)*(1+.26*slow+.18*bays);
 const h1=Math.max(1.8,mix(a[3],b[3],t)*(1+.54*bays)+1.6*nick);
 const h2=Math.max(5,mix(a[4],b[4],t)*(1+.52*slow+.14*bays)+2.2*nick);
 return {s,lip:Math.max(3,w1),ledge:w2,hill:w3,h1,h2,slow,bays,nick};
}

// Piecewise-linear shores are the actual clip used by the game's water.
// For a decimated segment, report exactly how far any omitted original vertex
// extends onto dry ground past the proposed segment chord. Apply that margin
// to both ends; then the chord is inside dry ground at every interpolated y.
function landformSafeEdge(points,start,stop,sign){
 const a=points[start],b=points[stop];
 let offset=0;
 for(let j=start+1;j<stop;j++){
  const p=points[j],linear=mix(a[0],b[0],(p[1]-a[1])/(b[1]-a[1]));
  offset=Math.max(offset,sign*(p[0]-linear));
 }
 return offset;
}

function paintLandRelief(){
 const mid=waterClip.length/2;
 if(mid<2)return;
 const bands=['cut','face','shelf'];
 const step=Math.max(2,Math.ceil((mid-1)/124));
 const count=Math.ceil((mid-1)/step);
 const indices=Array.from({length:count+1},(_,i)=>Math.min(i*step,mid-1));
 const gradients=bands.map(key=>{
  const fill=g.createLinearGradient(CX,0,CX,H),stops=Math.max(4,Math.ceil(H/110));
  for(let i=0;i<=stops;i++){
   const y=i/stops*H,e=ecologyAt(game.s+depthAt(y));
   const a=landformPalette[e.from.name][key],b=landformPalette[e.to.name][key];
   const c=a.map((v,j)=>mix(v,b[j],e.mix));
   fill.addColorStop(i/stops,'rgba('+c.slice(0,3).map(Math.round).join(',')+','+c[3].toFixed(3)+')');
  }
  return fill;
 });
 const edges=[waterClip.slice(0,mid),waterClip.slice(mid).reverse()];
 const cols=edges.map((edge,side)=>{
  const sign=side?1:-1;
  const margins=Array(count+1).fill(0);
  for(let i=0;i<count;i++){
   const m=landformSafeEdge(edge,indices[i],indices[i+1],sign);
   margins[i]=Math.max(margins[i],m);
   margins[i+1]=Math.max(margins[i+1],m);
  }
  return indices.map((idx,i)=>{
   const [boundary,y]=edge[idx],z=game.s+depthAt(y+.5),k=scaleAt(y+.5),p=landformAt(z,side);
   const x=boundary+sign*(margins[i]+1.25);
   // Relief encoded in variable projected wall thickness and shelf depth.
   // The monochrome waterline remains the original geometry. Stroke positions
   // stay at the same ordered y, so terraces cannot fold into triangles.
   const thickness=Math.max(1.8,Math.min(19,p.h1*.46*(1+.27*p.bays)+2.5+1.5*p.nick))*k;
   const face=Math.max(3.2,(p.h1*.26+p.lip*.17)*(1+.19*p.slow))*k;
   const shelf=Math.max(2,Math.min(52,(p.ledge-p.lip)*(.24+.08*p.bays)))*k;
   return [y,x,x+sign*thickness,x+sign*(thickness+face),x+sign*(thickness+face+shelf)];
  });
 });
 // One fill per pigment, both sides batched; at any dry pixel at most one fill.
 // Being conservative about the shoreline avoids a full-frame complex clip.
 for(let b=0;b<bands.length;b++){
  g.beginPath();
  for(const c of cols){
   g.moveTo(c[0][b+1],c[0][0]);
   for(let i=1;i<c.length;i++)g.lineTo(c[i][b+1],c[i][0]);
   for(let i=c.length-1;i>=0;i--)g.lineTo(c[i][b+2],c[i][0]);
   g.closePath();
  }
  g.fillStyle=gradients[b];g.fill();
 }
}

function reachWash(material){
 const wash=g.createLinearGradient(0,0,0,H),steps=Math.ceil(H/72);
 for(let i=0;i<=steps;i++){
  const f=i/steps,e=ecologyAt(game.s+depthAt(f*H)),a=e.from[material],b=e.to[material];
  const c=a.map((ch,j)=>mix(ch,b[j],e.mix));
  wash.addColorStop(f,'rgba('+Math.round(c[0])+','+Math.round(c[1])+','+Math.round(c[2])+','+c[3]+')');
 }
 g.fillStyle=wash;g.fillRect(0,0,W,H);
}
let shoreCanvas,shoreG,shorePixels,edgeInk,shoreWidth,shoreHeight;
const shoreDilutedPigment=[134,165,147];
const shoreReedPigment=[65,99,70];

function makeShore(){
 const density=H>BASE_H*1.5?.68:.86;
 shoreWidth=Math.round(W*density);shoreHeight=Math.round(H*density);
 shoreCanvas ??= document.createElement('canvas');shoreCanvas.width=shoreWidth;shoreCanvas.height=shoreHeight;
 shoreG=shoreCanvas.getContext('2d');shorePixels=shoreG.createImageData(shoreWidth,shoreHeight);
}
function prepareEdgeInk(source){
 return ['shore-sienna','shore-chalk'].map(name=>{
  const im=source[name],c=createTrialCanvas(im.width,im.height);
  const pen=c.getContext('2d');pen.drawImage(im,0,0,c.width,c.height);
  return {data:pen.getImageData(0,0,c.width,c.height).data,w:c.width,h:c.height};
 });
}
function shoreNoise(depth,spacing,seed){
 const cell=depth/spacing,i=Math.floor(cell);
 return mix(rand(i+seed),rand(i+1+seed),smooth(cell-i));
}
function shore(){
 const pix=shorePixels.data;pix.fill(0);
 const sx=W/shoreWidth,sy=H/shoreHeight;
 for(let y=0;y<shoreHeight;y++){
  const screenY=(y+.5)*sy,z=game.s+depthAt(screenY),k=scaleAt(screenY);
  const b=banks(z),before=banks(z-2),after=banks(z+2);
  const wetland=biomeWeight(ecologyAt(z),'wetland');
  const color=shoreDilutedPigment.map((channel,c)=>mix(channel,shoreReedPigment[c],wetland*.91));
  for(let side=0;side<2;side++){
   const ink=edgeInk[side],sign=side?-1:1;
   // Pigment pools, feathering and paper grain share the bank's world coordinates.
   const slope=(after[side]-before[side])/4,normal=1/Math.hypot(1,slope);
   const x0=CX+(b[side]-game.cam)*k,scale=k/normal;
   const seed=side*181;
   const pools=shoreNoise(z,48,307+seed),tooth=shoreNoise(z,9,701+seed);
   const bloom=smooth((shoreNoise(z,72,463+seed)-.24)/.59);
   const lobes=shoreNoise(z,23,151+seed);
   const seam=(tooth-.5)*3.4+(pools-.5)*4.6;
   const dry=18+7*pools,wet=12+13*bloom+7*lobes;
   const edgeA=x0+sign*(seam-dry)*scale,edgeB=x0+sign*(seam+wet)*scale;
   const start=Math.max(0,Math.floor(Math.min(edgeA,edgeB)/sx));
   const end=Math.min(shoreWidth-1,Math.ceil(Math.max(edgeA,edgeB)/sx));
   const deposit=smooth((pools*.72+tooth*.28-.39)/.37);
   const rimCenter=4+5*lobes,rimWidth=2.8+2.6*pools;
   const dilution=.18+.53*bloom;
   const earth=wetland*(.34+.48*deposit);
   const bloomTint=Math.max(earth*.74,dilution);
   const period=ink.w-1,base=260+side*211-z;
   for(let x=start;x<=end;x++){
    const across=((x+.5)*sx-x0)*sign/scale,d=across-seam;
    const edge=d/(d<0?dry:wet);
    if(Math.abs(edge)>=1)continue;
    const v=25+edge*(d<0?25:ink.h-26);
    const along=base+slope*across*sign,u=along-Math.floor(along/period)*period;
    const ix=Math.floor(u),iy=Math.floor(v),fu=u-ix,fv=v-iy;
    const i=(iy*ink.w+ix)*4,out=(y*shoreWidth+x)*4,below=i+ink.w*4;
    // The drying rim comes and goes inside a softer wash. The diluted
    // water-side front spreads farther in pools and fades before its boundary.
    const rim=Math.max(0,1-Math.abs(d-rimCenter)/rimWidth);
    const pigment=deposit*rim*rim;
    const tone=1-.24*pigment;
    const fade=1-edge*edge;
    const wetEdge=clamp(edge*3,0,1);
    const tint=fade*mix(earth,bloomTint,wetEdge);
    const opacity=fade*(.82+.07*pools+.08*pigment)*(d<0?1:1-.23*edge);
    for(let c=0;c<3;c++){
     const top=mix(ink.data[i+c],ink.data[i+4+c],fu);
     const bottom=mix(ink.data[below+c],ink.data[below+4+c],fu);
     pix[out+c]=mix(mix(top,bottom,fv),color[c],tint)*tone;
    }
    const top=mix(ink.data[i+3],ink.data[i+7],fu);
    const bottom=mix(ink.data[below+3],ink.data[below+7],fu);
    pix[out+3]=mix(top,bottom,fv)*opacity;
   }
  }
 }
 shoreG.putImageData(shorePixels,0,0);g.drawImage(shoreCanvas,0,0,W,H);
}
function sprite(item,weather,flow,setBedClip){
 if(paintSubmergedTrialStone(item,setBedClip))return;
 const p=stonePoint(item.u,item.z);if(p.y < -80||p.y>H+215)return;
 if(item.layer==='light'&&flow)bendAtHull(p,flow);
 const im=images[item.name],w=item.w*p.k,h=w*im.height/im.width,t=game.t;
 const id=item.id;
 if(setBedClip){
  const x=w*.5+.7,y=h*.5;
  const radius=Math.max(Math.hypot(w*.54,h*.69),Math.hypot(x+y*.012,y+x*.007));
  setBedClip(!(w>0&&h>0&&Number.isFinite(item.angle)&&stoneInsideWater(p.x,p.y,radius,radius)));
 }
 g.save();g.translate(p.x,p.y);g.rotate(item.angle);
 if(item.layer==='bed'){
   const refract=Math.sin(t*1.13+item.z*.028);
   const shadow=images['bed-shadow-'+item.name.slice(6)];
   g.globalAlpha=.73;g.drawImage(shadow,-w*.54,-h*.44,w*1.04,h*1.13);
   g.globalAlpha=.97;g.transform(1,refract*.007,refract*.012,1,0,0);
   g.drawImage(im,-w*.5+refract*.7,-h*.5,w,h);
 }else{
   g.globalAlpha=(.89+.18*Math.sin(t*.98+id*3.12))*(1-weather.cover*.65);
   g.translate(Math.sin(t*.62+id)*2.7*p.k,Math.cos(t*.57+id)*1.6*p.k);
   g.scale(1+.075*Math.sin(t*.81+id),1+.11*Math.cos(t*.7+id));
   g.drawImage(im,-w/2,-h/2,w,h);
 }
 g.restore();
}
const tripletFrames=8;
let tripletPaint;
function makeTripletPaint(group,points){
 const mid=points[1],density=1.5;
 const parts=group.members.map((o,i)=>{
  const im=images[o.name],w=o.w*points[i].k/mid.k,h=w*im.height/im.width;
  return {o,im,w,h,x:(points[i].x-mid.x)/mid.k,y:(points[i].y-mid.y)/mid.k,pad:.64*Math.hypot(w,h)+4};
 });
 const left=Math.floor(Math.min(...parts.map(p=>p.x-p.pad))),top=Math.floor(Math.min(...parts.map(p=>p.y-p.pad)));
 const width=Math.ceil((Math.max(...parts.map(p=>p.x+p.pad))-left)*density);
 const height=Math.ceil((Math.max(...parts.map(p=>p.y+p.pad))-top)*density);
 let layer,c;
 if(typeof OffscreenCanvas==='function'){
  try{layer=new OffscreenCanvas(width*tripletFrames,height);c=layer.getContext('2d');}catch{}
 }
 if(!c){
  layer=document.createElement('canvas');layer.width=width*tripletFrames;layer.height=height;c=layer.getContext('2d');
 }
 for(let f=0;f<tripletFrames;f++){
  c.setTransform(density,0,0,density,f*width-left*density,-top*density);
  for(const {o,im,x,y,w,h} of parts){
   const ripple=Math.sin(f*2*Math.PI/tripletFrames+(o.z-group.members[1].z)*.028);
   c.save();c.translate(x,y);c.rotate(o.angle);
   c.globalAlpha=.73;c.drawImage(images['bed-shadow-'+o.name.slice(6)],-w*.54,-h*.44,w*1.04,h*1.13);
   c.globalAlpha=.97;c.transform(1,ripple*.007,ripple*.012,1,0,0);
   c.drawImage(im,-w*.5+ripple*.7/mid.k,-h*.5,w,h);c.restore();
  }
 }
 let source=layer;
 if(layer.transferToImageBitmap){try{source=layer.transferToImageBitmap();}catch{}}
 return {source,left,top,width,height,density,k:mid.k,
  vx:parts[2].x-parts[0].x,vy:parts[2].y-parts[0].y,
  radius:Math.max(...parts.map(p=>p.pad))};
}
function drawShoalTriplet(group,setBedClip){
 const points=group.members.map((o,i)=>point(group.xs[i],o.z)),mid=points[1];
 if(mid.x < -105*mid.k||mid.x>W+105*mid.k||mid.y < -42*mid.k||mid.y>H+42*mid.k)return;
 const vx=(points[2].x-points[0].x)/mid.k,vy=(points[2].y-points[0].y)/mid.k;
 let stamp=tripletPaint.get(group),a=1,b=0;
 if(stamp){
  const norm=stamp.vx*stamp.vx+stamp.vy*stamp.vy;
  a=(vx*stamp.vx+vy*stamp.vy)/norm;b=(vy*stamp.vx-vx*stamp.vy)/norm;
 }
 // Fit the end stones to their live projections. Refresh before changing the
 // footprint of an individual silhouette by one internal pixel.
 if(!stamp||Math.hypot(a-1,b)*stamp.radius*mid.k>.70||Math.abs(mid.k/stamp.k-1)>.48){
  if(stamp)stamp.source.close?.();
  else if(tripletPaint.size>=128){
   const oldest=tripletPaint.keys().next().value;tripletPaint.get(oldest).source.close?.();tripletPaint.delete(oldest);
  }
  stamp=makeTripletPaint(group,points);tripletPaint.set(group,stamp);a=1;b=0;
 }
 const phase=mod(Math.round((game.t*1.13+group.members[1].z*.028)*tripletFrames/(2*Math.PI)),tripletFrames);
 const ax=mid.k*a,ay=mid.k*b;
 if(setBedClip){
  const hw=stamp.width/(2*stamp.density),hh=stamp.height/(2*stamp.density);
  const cx=stamp.left+hw,cy=stamp.top+hh;
  const x=mid.x+ax*cx-ay*cy,y=mid.y+ay*cx+ax*cy;
  const halfW=Math.abs(ax)*hw+Math.abs(ay)*hh,halfH=Math.abs(ay)*hw+Math.abs(ax)*hh;
  setBedClip(!stoneInsideWater(x,y,halfW,halfH));
 }
 g.save();g.transform(ax,ay,-ay,ax,mid.x,mid.y);
 g.drawImage(stamp.source,phase*stamp.width,0,stamp.width,stamp.height,stamp.left,stamp.top,
  stamp.width/stamp.density,stamp.height/stamp.density);
 g.restore();
}
function bankSprite(o,weather,ctx=g,inkOnly=false){
 if(paintTrialGrass(o,weather,false,ctx))return;
 if(o.floraV2){
  const p=point(o.x,o.z),im=bankFoliage(o),w=o.w*p.k,h=w*spriteAspect(im)*o.aspect;
  const root=bankRoot[o.name]??.5,left=o.flip<0?1-root:root;
  if(p.x+w*(1-left+.08)<0||p.x-w*(left+.08)>W||p.y-h*(o.canopy?1.42:1)>H)return;
  const depth=clamp((p.k-.35)/.84,0,1),opacity=o.contrast*(.78+.22*depth);
  ctx.save();ctx.translate(p.x,p.y);
  if(!inkOnly&&!o.canopy&&!o.backMass){
   ctx.globalAlpha=(o.hero?.62:.47)*opacity*(1-.34*weather.cover);
   // The new single clump meets the bank at a compact root, with no broad grass mat.
   const contact=o.name===goldShoalHero?w*.48:w;
   ctx.drawImage(images['bed-shadow-flat'],-contact*.44,-contact*.073,contact*.89,contact*.145);
  }
  ctx.globalAlpha=opacity;ctx.rotate(o.angle);
  const breeze=(.012+.030*weather.wind)*Math.sin(game.t*(.83+weather.wind*.48)+o.id*.71);
  ctx.transform(o.flip,0,breeze,1,0,0);
  ctx.drawImage(im,-w*root,-h*(o.canopy?1.44:.96),w,h);
  ctx.restore();return;
 }

 const p=point(o.x,o.z),im=o.patch?bankPaint[o.patch]:bankFoliage(o),w=o.w*p.k,h=w*spriteAspect(im)*(o.aspect||1);
 const stone=!o.patch&&o.name==='rock-bank-gravel',supplied=o.flip!==undefined;
 const depth=clamp((p.k-.32)/.88,0,1),alpha=.85+.15*depth;
 ctx.save();ctx.translate(p.x,p.y);
 if(!inkOnly&&!o.patch){
  ctx.globalAlpha=(stone?.32:.43)*alpha*(1-.37*weather.cover);
  ctx.drawImage(images['bed-shadow-flat'],-w*.48,-w*.057,w*.94,w*(stone?.12:.14));
 }
 ctx.globalAlpha=alpha;
 ctx.rotate(o.angle);
 const breeze=stone?0:(.009+.034*weather.wind)*Math.sin(game.t*(.83+weather.wind*.49)+o.id*.71);
 ctx.transform(o.flip||1,0,breeze,1,0,0);
 ctx.drawImage(im,-w*(o.patch?.5:bankRoot[o.name]||.5),-h*(supplied?.95:1),w,h);ctx.restore();
}
function reedReflection(o,weather){
 if(paintTrialGrass(o,weather,true))return;
 if(o.floraV2){
  const p=point(o.x,o.z),im=bankFoliage(o),w=o.w*p.k*.92,h=w*spriteAspect(im)*.49;
  // The caller is already inside the water clip. Only the slanted reflection
  // protrudes into the channel; the dry source stays anchored to its root.
  g.save();g.translate(p.x,p.y);
  g.globalAlpha=.19*(1-weather.rain*.53);
  g.transform(o.flip,0,(o.side?1:-1)*(.30+.055*Math.sin(game.t*2.15+o.z*.08)),-1,0,0);
  g.drawImage(im,-w*.5,-h*.95,w,h);
  g.restore();return;
 }

 const p=point(banks(o.z)[o.side],o.z),im=bankPaint[o.patch],w=o.w*p.k*.85,h=w*im.height/im.width*.42;
 g.save();g.translate(p.x,p.y);g.globalAlpha=.20*(1-weather.rain*.48);
 g.transform(o.flip,0,.10*Math.sin(o.z+game.t*.95),-1,0,0);
 g.drawImage(im,-w*.5,-h*.95,w,h);g.restore();
}
function shoalBed(o){
 const p=stonePoint(o.u,o.z),w=o.w*p.k,im=bankPaint[o.name];
 g.save();g.translate(p.x,p.y);g.rotate(o.angle);g.globalAlpha=.80;
 g.drawImage(im,-w*.5,-w*.25,w,w*.5);g.restore();
}
function outcropPose(rock){
 const p=point(rock.x,rock.z),near=screenY(rock.z-rock.rz-game.s);
 return {p,near,halfW:rock.rx*p.k,halfD:Math.max(.7,(near-screenY(rock.z+rock.rz-game.s))*.5)};
}
function drawBankRockWater(rock,w){
 if(paintTrialOutcrop(rock,w,true))return;
 const {p,halfW,halfD}=outcropPose(rock);
 if(p.x+halfW*2<0||p.x-halfW*2>W||p.y+halfD*2<0||p.y-halfD*2>H)return;
 g.save();g.translate(p.x,p.y);
 // Broad softer painted shadow follows the lighting direction and is
 // clipped to the moving wet surface, never the papercraft or dry bank.
 g.globalAlpha=.52*(1-w.cover*.48);
 g.drawImage(images['bed-shadow-flat'],-halfW*.82,-halfD*.42,2.36*halfW,2.32*halfD);
 g.globalAlpha=.83;
 g.lineWidth=Math.max(.7,2.2*p.k);g.strokeStyle='rgba(41,67,59,.60)';
 g.beginPath();g.ellipse(0,0,halfW*.96,halfD*.95,0,.05*Math.PI,.99*Math.PI);g.stroke();
 const t=.5+.5*Math.sin(game.t*1.45+rock.z*.12);
 const shoal=biomeWeight(ecologyAt(rock.z),'shoal');
 const sign=-rock.bankSide;
 for(let j=0;j<3;j++){
  const spread=(5+j*10+t*4)*p.k,rw=halfW+spread,rh=halfD+spread*.50;
  g.lineWidth=Math.max(.58,(j?1.08:1.90)*p.k*(1+.26*shoal));
  g.strokeStyle='rgba(248,246,215,'+(((j===0?.83:j===1?.56:.27)+.08*shoal)*(1-w.cover*.35))+')';
  // Follow the face turned into the river. Leave the land side untraced.
  g.beginPath();
  g.moveTo(sign*.36*rw,-.91*rh);
  g.bezierCurveTo(sign*.90*rw,-.59*rh,sign*1.14*rw,.43*rh,sign*.82*rw,.71*rh);
  g.quadraticCurveTo(sign*.63*rw,rh*1.12,sign*.17*rw,rh*1.06);g.stroke();
 }
 if(game.rockContact?.id===rock.id){
  g.strokeStyle='rgba(255,246,208,.87)';g.lineWidth=2*p.k;g.beginPath();
  g.moveTo(sign*(halfW+p.k),2*p.k);
  g.quadraticCurveTo(sign*(halfW+5*p.k),halfD+4*p.k,sign*(halfW+9*p.k),halfD+(8+t*5)*p.k);
  g.stroke();
 }
 g.restore();
}
function drawBankRockShade(rock,w){
 if(trialShallowContact(rock))return;
 const {p,halfW,halfD}=outcropPose(rock);
 g.save();g.translate(p.x,p.y);g.globalAlpha=.48*(1-w.cover*.48);
 g.drawImage(images['bed-shadow-flat'],-halfW*.97,-halfD*.44,2.30*halfW,2.16*halfD);
 g.restore();
}
function drawBankRockBody(rock,w,ctx=g){
 if(paintTrialOutcrop(rock,w,false,ctx))return;
 const {p,near,halfW,halfD}=outcropPose(rock),im=images[rock.name];
 // Body optical width is tied to the solver's world footprint, not a
 // separate decorative multiplier. Only the visible height differs.
 const width=2.09*halfW;
 const height=width*im.height/im.width*(rock.name.endsWith('-1')?.95:1.15)*
  (1-.26*biomeWeight(ecologyAt(rock.z),'meadow'));
 if(p.x+width<0||p.x-width>W||near<0||p.y-height>H)return;
 ctx.save();ctx.translate(p.x,p.y);
 ctx.globalAlpha=1;
 ctx.drawImage(im,-width*.5,near-p.y-height*.96,width,height);
 ctx.restore();
}
const seasons=[
 {cover:0,rain:0,snow:0,wind:.09,tint:[222,227,214],opacity:0},
 {cover:.72,rain:0,snow:0,wind:.27,tint:[167,176,174],opacity:.19},
 {cover:.85,rain:.75,snow:0,wind:.53,tint:[91,124,137],opacity:.24},
 {cover:.79,rain:0,snow:1,wind:.76,tint:[218,229,225],opacity:.29},
 {cover:1,rain:1,snow:0,wind:1,tint:[65,85,106],opacity:.38}
];
function atmosphereState(){
 const a=seasons[game.fromWeather],b=seasons[game.weather],k=smooth(game.weatherMix),o={};
 for(const key of ['cover','rain','snow','wind','opacity'])o[key]=mix(a[key],b[key],k);
 const c=b.tint.map((v,i)=>Math.round(mix(a.tint[i],v,k)));o.tint='rgb('+c.join(',')+')';return o;
}
function waterPaint(w,flow){
 g.save();
 // The reflected wash follows the same world-depth blend as the bed,
 // including in tall viewports that can see the next reach.
 g.globalCompositeOperation='overlay';
 reachWash('glaze');
 g.restore();
 // Thin broken brush marks follow streamlines at independently changing phase and depth.
 g.save();g.globalCompositeOperation='soft-light';g.globalAlpha=.38;
 const grain=wetSeamless,dx=mod(-game.cam*.8,grain.width)-grain.width,dy=mod(game.s*.86,grain.height)-grain.height;
 for(let py=dy;py<H;py+=grain.height)for(let px=dx;px<W;px+=grain.width)g.drawImage(grain,px,py);
 g.restore();
 const near=game.s+depthAt(H+40),far=game.s+depthAt(-18);
 for(let i=Math.floor(near/22)-2;i<far/22+2;i++){
  if(i%4!==1&&i%4!==-1)continue;
  const z0=i*22+rand(i+6)*15,pulse=.5+.5*Math.sin(game.t*.72+i*3.5);
  const u=.08+.84*rand(i+19),length=4+rand(i+14)*11;
  for(let j=0;j<(i%3===0?2:1);j++){
   const vertices=[];
   for(let a=0;a<=8;a++){
    const f=a/8,uz=u+j*.019+.009*Math.sin(f*2.7+i+game.t*.23)+f*.015*(rand(i+24)-.5);
    const p=stonePoint(uz,z0+length*f+Math.sin(game.t*.41+i)*3);
    if(flow)bendAtHull(p,flow);
    const thick=Math.sin(Math.PI*f)**.75*(1.7+3.1*rand(i+j+2))*(.65+pulse*.45)*p.k;
    vertices.push([p.x,p.y,thick]);
   }
   g.beginPath();vertices.forEach(([x,y,r],i)=>i?g.lineTo(x-r*.45,y):g.moveTo(x,y));
   for(let a=vertices.length-1;a>=0;a--){const [x,y,r]=vertices[a];g.lineTo(x+r*.65,y);}
   g.closePath();g.fillStyle='rgba(246,244,207,'+((.25+.47*pulse)*(1-w.cover*.63))+')';g.fill();
  }
 }
}
// Rigid origami hull in [lateral, elevation, fore/aft] coordinates. Exterior
// faces have opposing normals; inside is open with separate wells and ridge.
const hullMesh=[
 [0,27,75],[0,13,-64],[-38,22,-4],[38,22,-4],
 [-18,1,28],[-17,1,-40],[18,1,28],[17,1,-40],
 [-26,9,1],[26,9,1],[0,8,48],[0,9,-46],[0,42,1],
 [-11,8,1],[11,8,1]
];
const hullPanels=[];
function panel(poly,out,color,tag){
 const [a,b,c]=poly.map(i=>hullMesh[i]),u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
 let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 if(n.reduce((d,x,i)=>d+x*out[i],0)<0){poly.reverse();n=n.map(x=>-x);}
 const norm=Math.hypot(...n);hullPanels.push({poly,n:n.map(x=>x/norm),color,tag});
}
for(const k of [-1,1]){
 const side=k<0?'port':'starboard',r=k<0?2:3,f=k<0?4:6,a=k<0?5:7,w=k<0?8:9,c=k<0?13:14;
 panel([0,r,f],[k,0,0],[198,176,132],side);
 panel([r,a,f],[k,0,0],[181,160,118],side);
 panel([r,1,a],[k,0,0],[195,172,126],side);
 panel([0,10,w,r],[-k,1,0],[242,224,179],'well');
 panel([r,w,11,1],[-k,1,0],[231,210,161],'well');
 panel([10,c,w],[0,1,0],[228,207,155],'floor');
 panel([w,c,11],[0,1,0],[225,202,151],'floor');
 panel([10,12,c],[k,1,0],[249,234,190],'ridge');
 panel([12,11,c],[k,1,0],[241,222,173],'ridge');
}
function hullPose(){
 const p=point(game.x,game.s),yaw=clamp(game.hullYaw||0,-.46,.46);
 return {p,z:game.s,w:atmosphereState(),sp:speedNow,yaw,angle:yaw*.78,bob:.18*Math.sin(game.t*1.7)};
}
const hullFocalLength=515,hullBeam=.74;
function hullProjection(o,x,h,z,size=hullScale,beam=hullBeam){
 const c=Math.cos(o.yaw),s=Math.sin(o.yaw);
 const lat=x*beam,u=lat*c+z*s,d=z*c-lat*s;
 // Camera behind the stern, 32° above the water, not directly overhead.
 const sinTilt=.530,cosTilt=.848,depth=h*cosTilt-d*sinTilt;
 const q=hullFocalLength/(hullFocalLength-depth),scale=.96*q;
 return [u*scale*size,(-(d*sinTilt+h*cosTilt)*scale+5-o.bob)*size,depth];
}
function hullWaterFrame(){
 const o=hullPose(),[bow,stern,port,starboard]=hullMesh.slice(0,4).map(v=>hullProjection(o,...v));
 const dx=bow[0]-stern[0],dy=bow[1]-stern[1],length=Math.hypot(dx,dy),fx=dx/length,fy=dy/length;
 const wetBow=hullProjection(o,0,7,72),wetStern=hullProjection(o,0,4,-63);
 const wetPort=hullProjection(o,-31,5,-5),wetStarboard=hullProjection(o,31,5,-5);
 const top=o.p.y+bow[1]-8*hullScale,height=stern[1]-bow[1]+25*hullScale;
 return {o,bow,stern,port,starboard,wetBow,wetStern,wetPort,wetStarboard,length,fx,fy,rx:-fy,ry:fx,
  top,height,noseX:o.p.x+bow[0]+fx*8*hullScale,tailX:o.p.x+stern[0]-fx*17*hullScale};
}
function bendAtHull(p,f){
 const x=p.x-f.o.p.x-f.stern[0],y=p.y-f.o.p.y-f.stern[1];
 const t=(x*f.fx+y*f.fy)/f.length;
 if(t<-.19||t>1.12)return;
 const cross=(x*f.rx+y*f.ry)/hullScale;
 const edge=36*Math.max(0,1-Math.abs(t*2-1)),near=1-smooth(Math.max(0,Math.abs(cross)-edge)/18);
 if(near<=0)return;
 const deflect=Math.sign(cross)*near*hullScale*(3.2+2.5*Math.sin(Math.PI*clamp(t,0,1)));
 p.x+=f.rx*deflect;p.y+=f.ry*deflect;
}
function hullWater(f,w){
 const k=hullScale,{bow,stern,fx,fy,rx,ry}=f;
 const phase=game.s*.049,turn=clamp(f.o.yaw/.46,-1,1);
 function edge(side,t,gap){
  const a=f.wetBow,b=f.wetStern,chine=side<0?f.wetPort:f.wetStarboard;
  const shape=Math.sin(t*Math.PI)**.83,flare=side*k*gap*shape;
  return [mix(a[0],b[0],t)+(chine[0]-mix(a[0],b[0],.54))*shape+rx*flare,
   mix(a[1],b[1],t)+(chine[1]-mix(a[1],b[1],.54))*shape+ry*flare];
 }
 function line(side,a,b,gap){
  for(let i=0;i<=7;i++){
   const t=mix(a,b,i/7),p=edge(side,t,gap+.72*Math.sin(t*12+phase));
   if(i===0)g.moveTo(...p);else g.lineTo(...p);
  }
 }
 function brush(side,a,b,gap,weight){
  const left=[],right=[];
  for(let i=0;i<=8;i++){
   const f=i/8,t=mix(a,b,f),p=edge(side,t,gap+.70*Math.sin(t*12+phase));
   const q=edge(side,t+.002,gap+.70*Math.sin((t+.002)*12+phase));
   const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)||1;
   const width=k*weight*.54*Math.sin(Math.PI*f)**.64*(.85+.15*Math.sin(t*31+side));
   left.push([p[0]-dy/len*width,p[1]+dx/len*width]);
   right.push([p[0]+dy/len*width,p[1]-dx/len*width]);
  }
  g.moveTo(...left[0]);for(let i=1;i<left.length;i++)g.lineTo(...left[i]);
  for(let i=right.length-1;i>=0;i--)g.lineTo(...right[i]);g.closePath();
 }
 g.save();g.translate(f.o.p.x,f.o.p.y);g.lineCap='round';g.lineJoin='round';
 for(const side of [-1,1]){
  const pressure=1-side*turn*.23;
  g.beginPath();line(side,.19,.89,10.5*pressure);
  for(let i=7;i>=0;i--)g.lineTo(...edge(side,mix(.19,.89,i/7),1));
  g.closePath();g.fillStyle='rgba(47,96,92,.17)';g.fill();
  for(const [a,b,gap,weight,opacity] of [[.19,.35,9.1,1.15,.58],[.39,.58,7.8,.83,.49],[.63,.89,10.7,1.04,.56],[.54,.73,16.1,.72,.31]]){
   const wobble=.012*Math.sin(phase+side*1.7+a*6.1);
   g.fillStyle='rgba(241,240,210,'+(opacity*pressure*(1-w.cover*.33))+')';g.beginPath();
   if(a===.63){
    const part=mix(a,b,.54+.12*Math.sin(phase*.27+side));
    brush(side,a+wobble,part-.009,gap*pressure,weight);brush(side,part+.010,b+wobble,gap*pressure,weight*.81);
   }else brush(side,a+wobble,b+wobble,gap*pressure,weight);
   g.fill();
  }
 }
 const nx=bow[0]+fx*1.4*k,ny=bow[1]+fy*1.4*k;
 g.beginPath();g.moveTo(nx-rx*8.6*k-fx*5*k,ny-ry*8.6*k-fy*5*k);
 g.quadraticCurveTo(nx-rx*1.5*k+fx*2*k,ny-ry*1.5*k+fy*2*k,nx+rx*4.1*k,ny+ry*4.1*k);
 g.strokeStyle='rgba(239,239,205,'+(.58-w.cover*.16)+')';g.lineWidth=1.08*k;g.stroke();
 for(let i=0;i<3;i++){
  for(const side of [-1,1]){
   const t=(i+mod(game.s/13+side*.11,1))/3,d=(4+23*t)*k,spread=(3.7+14*t)*k;
   const x=stern[0]-fx*d,y=stern[1]-fy*d,skew=1-side*turn*.20;
   g.strokeStyle='rgba(237,239,210,'+((1-t)*.48*(1-w.cover*.33))+')';g.lineWidth=(.66+.26*(1-t))*k;
   const drift=(side*.9+turn*2.8)*k;
   g.beginPath();g.moveTo(x+rx*side*spread*1.24*skew+fx*4*k,y+ry*side*spread*1.24*skew+fy*4*k);
   g.quadraticCurveTo(x+rx*side*spread*.82+drift-fx*2*k,y+ry*side*spread*.82-fy*2*k,
    x+rx*side*spread*.41+drift-fx*3.2*k,y+ry*side*spread*.41-fy*3.2*k);g.stroke();
  }
 }
 g.restore();
}
function hullVisible(vertices){
 const area=p=>p.reduce((s,i,j)=>{const a=vertices[i],b=vertices[p[(j+1)%p.length]];return s+a[0]*b[1]-b[0]*a[1];},0);
 return hullPanels.map(f=>({...f,area:area(f.poly),depth:f.poly.reduce((n,i)=>n+vertices[i][2],0)/f.poly.length}))
  .filter(f=>f.area>.65*hullScale*hullScale).sort((a,b)=>a.depth-b.depth);
}
function hullPath(vertices,poly,expand=0,ctx=g){
 let x=0,y=0;for(const i of poly){x+=vertices[i][0];y+=vertices[i][1]}x/=poly.length;y/=poly.length;
 ctx.beginPath();poly.forEach((i,j)=>{const [u,v]=vertices[i],a=expand/Math.max(1,Math.hypot(u-x,v-y)),p=u+(u-x)*a,q=v+(v-y)*a;j?ctx.lineTo(p,q):ctx.moveTo(p,q)});ctx.closePath();
}
const hullEdges=[];
for(const {poly} of hullPanels)for(let j=0;j<poly.length;j++){
 const p=poly[j],q=poly[(j+1)%poly.length],a=Math.min(p,q),b=Math.max(p,q);
 if(!hullEdges.some(pair=>pair[0]===a&&pair[1]===b))hullEdges.push([a,b]);
}
let phoneHullRows;
function phoneLaneAt(z){
 if(!phoneHullRows){
  const widths=new Map();
  for(let i=0;i<=16;i++){
   const pose={yaw:mix(-.46,.46,i/16),bob:0},v=hullMesh.map(p=>hullProjection(pose,...p,2,1));
   for(const [a,b] of hullEdges){
    const [x0,y0]=v[a],[x1,y1]=v[b];
    for(let dy=Math.floor(Math.min(y0,y1)/4)*4;dy<=Math.ceil(Math.max(y0,y1)/4)*4;dy+=4){
     const f=y0===y1?0:clamp((dy-y0)/(y1-y0),0,1),x=mix(x0,x1,f);
     const span=widths.get(dy)||[Infinity,-Infinity];
     span[0]=Math.min(span[0],x);span[1]=Math.max(span[1],x);widths.set(dy,span);
    }
   }
  }
  phoneHullRows=Array.from(widths,([dy,[l,r]])=>{
   const y=BOAT_Y+dy+.5;return {l,r,d:yDepth(y),k:(y-horizon)/CAMERA_HEIGHT};
  });
 }
 const e=banks(z),cam=(e[0]+e[1])*.5-startCenter;
 let low=e[0]+104,high=e[1]-104;
 for(const row of phoneHullRows){
  const b=banks(z+row.d);
  low=Math.max(low,cam+(b[0]-cam)*row.k+26-row.l);
  high=Math.min(high,cam+(b[1]-cam)*row.k-26-row.r);
 }
 return [low,high];
}
function safeBoatX(x,centerBanks){
 const pose=hullPose(),v=hullMesh.map(p=>hullProjection(pose,...p,hullScale,1));
 const gap=12*hullScale;
 let low=centerBanks[0]+52*hullScale,high=centerBanks[1]-52*hullScale;
 const top=Math.floor((CY+Math.min(...v.map(p=>p[1])))/bankRowStep)*bankRowStep;
 const bottom=Math.ceil((CY+Math.max(...v.map(p=>p[1])))/bankRowStep)*bankRowStep;
 const left=[],right=[];
 for(let y=top;y<=bottom+bankRowStep;y+=bankRowStep){
  const row=rows[y],bank=banks(game.s+row.z);
  left.push(game.cam+(bank[0]-game.cam)*row.k+1+gap);
  right.push(game.cam+(bank[1]-game.cam)*row.k-1-gap);
 }
 // Both outlines are linear between a hull vertex and the next river scanline.
 for(const [u,dy] of v){
  const f=(CY+dy-top)/bankRowStep,i=Math.floor(f);
  low=Math.max(low,mix(left[i],left[i+1],f-i)-u);
  high=Math.min(high,mix(right[i],right[i+1],f-i)-u);
 }
 for(const [a,b] of hullEdges){
  const [x0,y0]=v[a],[x1,y1]=v[b];
  const first=Math.floor((CY+Math.min(y0,y1)-top)/bankRowStep)+1;
  const last=(CY+Math.max(y0,y1)-top)/bankRowStep;
  for(let i=first;i<last;i++){
   const u=mix(x0,x1,(top+i*bankRowStep-CY-y0)/(y1-y0));
   low=Math.max(low,left[i]-u);high=Math.min(high,right[i]-u);
  }
 }
 return clamp(x,low,high);
}
// The low folds meet the water well inside the paper gunwales. Their projected
// beam and length turn with the hull; the rock's own waterline stays fixed.
function rockContactShape(rock,yaw=game.hullYaw||0,size=hullScale){
 const s=Math.sin(yaw),c=Math.cos(yaw);
 return {x:rock.x,z:rock.z+2*size,
  rx:rock.rx+size*Math.hypot(22*c,62*s),rz:rock.rz+size*Math.hypot(30*c,11*s)};
}
function slideOnRock(rock,x0,z0,x1,z1,steer){
 const b=rockContactShape(rock);
 const u=(x0-b.x)/b.rx,v=(z0-b.z)/b.rz,dx=(x1-x0)/b.rx,dz=(z1-z0)/b.rz;
 const motion=dx*dx+dz*dz,along=u*dx+v*dz,start=u*u+v*v-1;
 if(motion<1e-14)return null;
 const disc=along*along-motion*start;
 if(disc<0||along>=0&&(start>=0||(u+dx)**2+(v+dz)**2>=1))return null;
 const entry=start<=0?0:(-along-Math.sqrt(disc))/motion;
 if(entry<0||entry>1)return null;
 const nx=u+entry*dx,nz=v+entry*dz;
 const previous=game.rockContact;
 const side=rock.bankSide?-rock.bankSide:previous?.id===rock.id?previous.side:Math.abs(nx)>.025?Math.sign(nx):
   Math.abs(steer)>.2?Math.sign(steer):Math.sign(center(rock.z)-rock.x)||1;
 const angle=Math.atan2(side*nx,-nz),cx=b.rx*Math.cos(angle),cz=b.rz*Math.sin(angle);
 const tangent=Math.hypot(cx,cz),drift=z1-z0;
 const slide=Math.max(drift*.91,((x1-x0)*side*cx+drift*cz)/tangent*.89);
 const end=Math.min(Math.PI,angle+(1-entry)*slide/tangent);
 return {id:rock.id,side,x:b.x+side*b.rx*Math.sin(end),z:b.z-b.rz*Math.cos(end)};
}
function constrainBoatX(x,edges){
 return hullScale===1?clamp(x,edges[0]+52,edges[1]-52):safeBoatX(x,edges);
}
function updateWake(){
 const o=hullPose();if(game.t-game.lastWake<.083/o.sp)return;
 const tip=hullProjection(o,0,0,-60),y=o.p.y+tip[1],k=scaleAt(y);
 const x=hullScale===1?game.x+tip[0]:game.cam+(o.p.x+tip[0]-CX)/k;
 const beam=hullScale===1?5:5*hullScale/k;
 game.wake.unshift({x,z:game.s+depthAt(y),beam,age:game.t,turn:game.v/180,sp:o.sp,ink:pirateVisible()});
 if(game.wake.length>55*hullScale)game.wake.pop();game.lastWake=game.t;
}
const pirateReturnDelay=.18,piratePoofDuration=.74;
function pirateVisible(){
 return game.pirateAt!==Infinity||game.t-game.piratePoofAt<pirateReturnDelay;
}
function wake(){
 const knots=game.wake;
 if(knots.length<2)return;
 const history=Math.min(3.35,game.t-knots[knots.length-1].age);
 for(const side of [-1,1]){
  const end=Math.max(.016,history*(.94+side*.045));
  let p;
  for(const b of knots){
   const age=game.t-b.age,f=age/end;
   if(f>=1)break;
   const turn=clamp(b.turn,-1,1),curl=smooth((f-.38)/.62);
   const spread=(b.beam+age*(5.3+b.sp*1.4))*(1-curl*(.39+side*turn*.14));
   const push=turn*age*(6-2.8*curl);
   const q=point(b.x+side*spread+push,b.z-age*1.9);
   if(p){
    const grain=.5+.5*Math.sin(b.z*.35+side*1.62+.67*Math.sin(b.z*.113));
    const dry=smooth((grain-.04-f*.08)/.44),fade=(1-smooth((f-.55)/.45))*(1-age/4.0);
    if(dry*fade>.025){
     const ink=b.ink;
     const alpha=(ink?.30:.53+.05*b.sp/3)*fade*(.35+.65*dry);
     g.strokeStyle=(ink?'rgba(42,57,55,':'rgba(238,239,210,')+alpha+')';
     g.lineWidth=(.23+1.09*fade*(.58+.42*dry))*q.k*hullScale;
     g.beginPath();g.moveTo(p.x,p.y);g.lineTo(q.x,q.y);g.stroke();
    }
   }
   p=q;
  }
 }
}
function boatShadow(){
 const o=hullPose(),dx=4+Math.sin(game.t*.12)*4,dz=-6+Math.cos(game.t*.12)*3;
 const a=hullMesh.map(([x,h,z])=>hullProjection(o,x+dx*h/23,0,z+dz*h/23));
 g.save();g.translate(o.p.x+5*hullScale,o.p.y+4*hullScale);g.fillStyle='rgba(28,63,61,'+((1-o.w.cover*.61)*.33)+')';
 g.filter='blur('+String((2.5+o.w.cover*2)*hullScale)+'px)';hullPath(a,[0,2,1,3]);g.fill();g.restore();
}
// Sample real pigment washes from the original illustrated boat. Geometry
// controls the new folds; reuse the scanned paper and mottling, not its silhouette.
const hullPigmentUV={
 port:[[15,78],[27,97],[44,97]],starboard:[[31,99],[52,112],[65,116]],
 well:[[21,37],[34,63],[62,55]],floor:[[20,19],[12,59],[34,62]],
 ridge:[[35,69],[29,78],[51,64]]
};
const pirateFoldUV=[
 [97,3],[101,200],[3,96],[193,91],[49,134],[49,178],[147,132],[144,178],
 [38,114],[160,110],[99,66],[101,174],[100,47],[65,116],[128,116]
];
const pirateSprites={
 folds:[0,0,197,203],flag:[200,0,156,90],cloud:[0,209,224,208],curls:[234,209,246,196]
};
function placeHullPigment(ctx,[a,b,c],[A,B,C]){
 const x=b[0]-a[0],y=b[1]-a[1],X=c[0]-a[0],Y=c[1]-a[1],det=x*Y-y*X;
 const p=((B[0]-A[0])*Y-(C[0]-A[0])*y)/det,q=((B[1]-A[1])*Y-(C[1]-A[1])*y)/det,
 r=((C[0]-A[0])*x-(B[0]-A[0])*X)/det,s=((C[1]-A[1])*x-(B[1]-A[1])*X)/det;
 ctx.transform(p,q,r,s,A[0]-p*a[0]-r*a[1],A[1]-q*a[0]-s*a[1]);
}
function drawHullPigment(v,f,ctx,ink){
 const im=images['folded-boat'];
 ctx.save();ctx.clip();ctx.globalAlpha=f.tag==='ridge'?.74:.66;
 if(ink)ctx.globalCompositeOperation='multiply';
 placeHullPigment(ctx,hullPigmentUV[f.tag],f.poly.map(i=>v[i]));
 ctx.drawImage(im,0,0,im.width,im.height);ctx.restore();
}
function drawPirateFolds(ctx,v,face,art){
 const [sx,sy,width,height]=pirateSprites.folds;
 for(let i=2;i<face.poly.length;i++){
  const ids=[face.poly[0],face.poly[i-1],face.poly[i]];
  let uv=ids.map(id=>pirateFoldUV[id]);
  // Use the painted outer facets when a turn exposes the back of either wall.
  if((face.tag==='port'||face.tag==='starboard')&&!ids.includes(1))
   uv=face.tag==='port'?[[7,101],[51,174],[88,186]]:[[188,99],[113,183],[142,171]];
  hullPath(v,ids,.27*hullScale,ctx);
  ctx.save();ctx.clip();placeHullPigment(ctx,uv,ids.map(id=>v[id]));
  ctx.drawImage(art,sx,sy,width,height,0,0,width,height);ctx.restore();
 }
}
const inkPanels={port:[57,60,55],starboard:[51,55,53],well:[69,73,68],floor:[60,65,62],ridge:[86,88,80]};
function piratePennant(pose){
 if(!pirateVisible())return null;
 if(pose.pennant)return pose.pennant;
 const k=hullScale,mastZ=54,base=hullProjection(pose,0,11,mastZ),top=hullProjection(pose,0,55,mastZ);
 const width=(39+.6*Math.sin(game.t*3.6))*k,height=21*k;
 const flutter=Math.sin(game.t*3.6)*1.1*k;
 return pose.pennant={base,top,width,height,flutter,left:Math.min(base[0],top[0])-k,right:top[0]+width+k,
  upper:top[1]-2.7*k,bottom:Math.max(base[1],top[1]+height+Math.max(0,flutter))+k,
  depth:pose.p.clipW+mastZ*Math.cos(pose.yaw)*k};
}
function paintPiratePennant(ctx,rig){
 const k=hullScale,{base,top,width,height,flutter}=rig,[x,y]=top;
 ctx.save();ctx.lineCap='round';ctx.beginPath();ctx.moveTo(base[0],base[1]);ctx.lineTo(x,y-1.4*k);
 ctx.strokeStyle='#594a36';ctx.lineWidth=1.65*k;ctx.stroke();
 ctx.beginPath();ctx.moveTo(base[0]-.25*k,base[1]);ctx.lineTo(x-.25*k,y-1.8*k);
 ctx.strokeStyle='#b59a6d';ctx.lineWidth=.64*k;ctx.stroke();
 ctx.transform(1,flutter/width,0,1,x,y);
 const art=originals['pirate-art'];
 if(art)ctx.drawImage(art,...pirateSprites.flag,0,0,width,height);
 else{
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(width,0);ctx.lineTo(width*.84,height*.5);
  ctx.lineTo(width,height);ctx.lineTo(0,height);ctx.closePath();ctx.fillStyle='#eec355';ctx.fill();
 }
 ctx.restore();
}
function paintPiratePoof(pose,age){
 const art=originals['pirate-art'];
 if(!art){paintFallbackPoof(pose,age);return;}
 const p=age/piratePoofDuration,spread=smooth((p-.28)/.40);
 g.save();g.translate(pose.p.x,pose.p.y);g.scale(hullScale,hullScale);
 if(p>.24){
  const size=mix(.58,1.06,spread)+.07*smooth((p-.72)/.28);
  g.save();g.scale(size,size);g.globalAlpha=.97*smooth((p-.24)/.23)*(1-smooth((p-.64)/.36));
  g.drawImage(art,...pirateSprites.curls,-99,-99,189,150);g.restore();
 }
 if(p<.56){
  const impact=smooth(p/.095),size=.70+.30*impact+.17*spread;
  g.globalAlpha=impact*(1-smooth((p-.28)/.28));g.scale(size,size);
  g.drawImage(art,...pirateSprites.cloud,-50,-57,100,93);
 }
 g.restore();
}
function paintFallbackPoof(pose,age){
 const p=age/piratePoofDuration,open=smooth((p-.22)/.72);
 const opacity=smooth(p/.17)*(1-smooth((p-.38)/.62));
 if(opacity<=0)return;
 g.save();g.translate(pose.p.x+7*open*hullScale,pose.p.y-(13+9*open)*hullScale);g.scale(hullScale,hullScale);
 if(p<.52){
  const core=.90*opacity*(1-smooth((p-.24)/.28));
  g.globalAlpha=core;g.fillStyle='#ecdfbe';g.beginPath();g.ellipse(0,1,31,23,-.2,0,Math.PI*2);g.fill();
 }
 for(let i=0;i<7;i++){
  const angle=i*Math.PI*2/7-.43;
  const reach=mix(21,48,open),size=(15+rand(760+i)*6)*mix(1,.67,open);
  const x=Math.cos(angle)*reach,y=Math.sin(angle)*reach*.72;
  g.save();g.translate(x,y);g.rotate(angle*.31+i*.36);g.scale(size,size);
  g.globalAlpha=opacity*(.85+.15*rand(i+889));
  const wash=g.createRadialGradient(-.26,-.22,.18,0,0,1.13);
  wash.addColorStop(0,'#fff2ce');wash.addColorStop(.72,'#e8d8b6');wash.addColorStop(1,'#b7a281');
  g.beginPath();
  g.moveTo(-.91,.04);g.bezierCurveTo(-1.02,-.43,-.8,-.67,-.46,-.69);
  g.bezierCurveTo(-.28,-1.03,.24,-1.07,.49,-.72);
  g.bezierCurveTo(.89,-.76,1.1,-.36,.94,-.03);
  g.bezierCurveTo(1.05,.31,.81,.60,.54,.63);
  g.bezierCurveTo(.29,.89,-.13,.86,-.34,.66);
  g.bezierCurveTo(-.77,.67,-1.03,.34,-.91,.04);g.closePath();
  g.fillStyle=wash;g.fill();
  g.strokeStyle='rgba(164,139,103,.36)';g.lineWidth=.055;g.stroke();
  g.beginPath();g.moveTo(-.56,.1);
  g.bezierCurveTo(-.62,-.52,.35,-.61,.5,-.13);
  g.bezierCurveTo(.62,.24,.13,.39,-.03,.15);
  g.strokeStyle='rgba(255,245,210,.76)';g.lineWidth=.12;g.lineCap='round';g.stroke();g.restore();
 }
 g.restore();
}
function boat(ctx=g,o=hullPose()){
 const rig=piratePennant(o);
 const art=rig&&originals['pirate-art'];
 const v=hullMesh.map(([x,h,z])=>hullProjection(o,x,h,z)),visible=hullVisible(v);
 ctx.save();ctx.translate(o.p.x,o.p.y);
 const facing=new Set();
 for(const f of visible){
  const [nx,ny,nz]=f.n,light=clamp(.31+(-nx*.35+ny*.33+nz*.12)*.6-o.w.cover*.11,.1,.63);
  const color=rig?inkPanels[f.tag]:f.color;
  const tint=(mix)=>color.map((ch,i)=>Math.round(ch+(mix+.13*(i===0?1:i===2?-1:0))*22)).join(',');
  const grad=ctx.createLinearGradient(-35*hullScale,-68*hullScale,33*hullScale,66*hullScale);
  grad.addColorStop(0,'rgb('+tint(light+.26)+')');grad.addColorStop(1,'rgb('+tint(light-.48)+')');
  hullPath(v,f.poly,.16*hullScale,ctx);ctx.fillStyle=grad;ctx.fill();
  if(art){drawPirateFolds(ctx,v,f,art);continue;}
  drawHullPigment(v,f,ctx,!!rig);
  for(let i=0;i<f.poly.length;i++){const a=f.poly[i],b=f.poly[(i+1)%f.poly.length];facing.add([Math.min(a,b),Math.max(a,b)].join(':'));}
 }
 for(const [a,b,alpha] of [[0,2,.92],[0,3,.90],[2,1,.84],[3,1,.84],[10,12,.87],[11,12,.78],[4,5,.4],[6,7,.4]]){
  if(!facing.has([Math.min(a,b),Math.max(a,b)].join(':')))continue;
  const inkEdge=b===1||(a>=4&&b!==12);
  ctx.strokeStyle=rig?'rgba(188,184,150,'+alpha*.66+')':
   inkEdge?'rgba(110,86,52,'+alpha*.61+')':'rgba(255,244,211,'+alpha+')';
  ctx.lineWidth=.90*hullScale;ctx.beginPath();ctx.moveTo(v[a][0],v[a][1]);ctx.lineTo(v[b][0],v[b][1]);ctx.stroke();
 }
 if(rig)paintPiratePennant(ctx,rig);
 ctx.restore();
}

function paintRainRipples(w){
 if(w.rain<=.01)return;
 const t=game.t;
 g.save();
 for(let i=0;i<45*w.rain;i++){
  const offset=rand(i+17),phase=mod(t*.89+offset,1),cycle=Math.floor(t*.89+offset);
  const x=rand(i*17+cycle*113)*W,y=rand(i*41+cycle*19)*H;
  g.strokeStyle='rgba(225,239,221,'+((1-phase)*w.rain*.55)+')';
  g.lineWidth=.7;g.beginPath();g.ellipse(x,y,1+phase*8,.5+phase*2.7,0,0,Math.PI*2);g.stroke();
 }
 g.restore();
}
const flameSprites=[
 [
  {x:3,y:53,w:45,h:59,rootX:0.4872,rootY:0.9048,body:0.8258},
  {x:50,y:2,w:81,h:110,rootX:0.4864,rootY:0.9499,body:0.9081},
  {x:141,y:53,w:44,h:59,rootX:0.4905,rootY:0.9034,body:0.8234},
 ],
 [
  {x:3,y:169,w:41,h:59,rootX:0.4644,rootY:0.9082,body:0.8312},
  {x:50,y:118,w:84,h:110,rootX:0.4862,rootY:0.9509,body:0.9097},
  {x:141,y:169,w:45,h:59,rootX:0.4787,rootY:0.9064,body:0.8283},
 ],
];
// A and B each use the left well, a center or forward fold, and the right well.
const fireLayouts=[
 [
  {face:[2,8,11],weights:[.35,.35,.30]},
  {face:[10,12,13],weights:[.21,.15,.64]},
  {face:[10,9,3],weights:[.33,.53,.14]},
 ],
 [
  {face:[2,8,11],weights:[.20,.69,.11]},
  {face:[10,14,9],weights:[.72,.25,.03]},
  {face:[3,9,11],weights:[.25,.21,.54]},
 ],
];
function chooseFireStrike(fromTransform){
 const variant=fireStrike?1-fireStrike.variant:Number(Math.random()>=.5);
 const along=(Math.random()-.5)*.12;
 const anchors=fireLayouts[variant].map(({face,weights},index)=>{
  const [a,b,c]=face.map(vertex=>hullMesh[vertex]);
  const [u,v,w]=weights,jitter=index===1?along:0;
  return a.map((value,axis)=>value*(u+jitter)+b[axis]*(v-jitter)+c[axis]*w);
 });
 return {variant,anchors,fromTransform};
}
function projectedFireRoots(pose){
 return fireStrike.anchors.map(anchor=>{
  const [x,y]=hullProjection(pose,...anchor);
  return [pose.p.x+x,pose.p.y+y];
 });
}
function paintFlameLick({sprite,x,y,width,height,phase,opacity},wind){
 const spread=.97+.08*Math.sin(phase+1.6);
 const bend=.092*Math.sin(phase*.74)+.041*Math.sin(phase*1.49)-.07*wind;
 g.save();g.translate(x,y);g.transform(spread,0,bend,1,0,0);
 g.globalAlpha=opacity*(.96+.04*Math.sin(phase*1.31));
 const left=-width*sprite.rootX,top=-height*sprite.rootY;
 if(flameArt)g.drawImage(flameArt,sprite.x,sprite.y,sprite.w,sprite.h,left,top,width,height);
 else if(flameFallback?.complete&&flameFallback.naturalWidth)g.drawImage(flameFallback,left,top,width,height);
 g.restore();
}
function boatFlames(pose){
 if(!(game.burn>0&&fireStrike))return [];
 const age=fireDuration-game.burn;
 const grow=smooth(age/6.6),ebb=smooth((age-7)/3),phase=age*9.3;
 const scale=mix(.50,1.62,grow)*mix(1,.19,ebb);
 const opacity=1-smooth((age-9.45)/.55),sideGrowth=mix(.32,1,smooth(age/3));
 const body=24*scale*(1+.07*Math.sin(phase)+.035*Math.sin(phase*2.37));
 const roots=projectedFireRoots(pose),cos=Math.cos(pose.yaw),sin=Math.sin(pose.yaw);
 return flameSprites[fireStrike.variant].map((sprite,index)=>{
  const [x,y]=roots[index],anchor=fireStrike.anchors[index];
  const depth=pose.p.clipW+(anchor[2]*cos-anchor[0]*sin)*hullScale;
  const flicker=index===1?phase:age*(index===0?11.9:8.6)+index+1.2;
  const ratio=index===1?1:sideGrowth*(.45+.022*Math.sin(flicker));
  const height=body*ratio/sprite.body,width=height*sprite.w/sprite.h;
  const reach=.60*width+.22*height+1;
  return {sprite,x,y,width,height,phase:flicker,opacity,depth,
   bounds:{left:x-reach,top:y-height-1,width:2*reach,height:height*1.12+2}};
 });
}
function skyEvents(w){
 const t=game.t;
 if(w.opacity>.001){g.save();g.globalAlpha=w.opacity;g.fillStyle=w.tint;g.fillRect(0,0,W,H);g.restore();}
 if(w.rain>.01){
  g.lineWidth=.9;g.strokeStyle='rgba(231,241,231,'+(w.rain*.46)+')';g.beginPath();
  for(let i=0;i<120*w.rain;i++){
   const x=mod(rand(i+11)*W-t*(71+67*w.wind),W+24)-12,y=mod(rand(i+71)*H+t*(270+rand(i+113)*180),H+20)-10;
   g.moveTo(x,y);g.lineTo(x-2.5-w.wind*2,y+7+rand(i+150)*4);
  }
  g.stroke();
 }
 if(w.snow>.01){
  // Keep the taller phone projection populated and composite the flakes as one pass.
  const count=Math.ceil(Math.min(300,120*H/BASE_H)*w.snow);
  g.fillStyle='rgba(255,248,228,'+(.8*w.snow)+')';g.beginPath();
  for(let i=0;i<count;i++){
   const y=mod(rand(i+97)*H+t*(18+rand(i+28)*24),H+12)-6,x=mod(rand(i+66)*W+t*17+Math.sin(t*.75+i)*12,W+12)-6;
   const r=1.05+rand(i+82)*2.45;
   g.moveTo(x+r,y);g.arc(x,y,r,0,Math.PI*2);
  }
  g.fill();
 }
 if(game.flash>0){g.fillStyle='rgba(255,249,225,'+(game.flash*.28)+')';g.fillRect(0,0,W,H);}
 if(game.bolt>0){
  const [x,y]=game.hit&&fireStrike?projectedFireRoots(hullPose())[1]:[W*(.12+.76*rand(game.epoch+11)),275];
  g.beginPath();for(let i=0;i<=12;i++){const f=i/12,bx=x-(1-f)*65+(i&&i<12?(rand(i+game.epoch*15)-.5)*37:0);
    if(i===0)g.moveTo(bx,-5);else g.lineTo(bx,y*f);}
  g.strokeStyle='rgba(255,248,213,'+Math.min(1,game.bolt*8)+')';g.lineWidth=2.1;g.stroke();
 }
}
let paperPattern;
// Standing scenery is painted back to front. Clip W is the perspective
// divisor: smaller is nearer. The hull and scenery use different focal lengths.
// The water, reflections and contact glaze have already been painted below both.
const hullPaintSurface=document.createElement('canvas');
const hullPaintCtx=hullPaintSurface.getContext('2d',{willReadFrequently:true});
const hullSliceSurface=document.createElement('canvas');
const hullSliceCtx=hullSliceSurface.getContext('2d');
function projectedHull(pose) {
 const points=hullMesh.map(v=>hullProjection(pose,...v));
 const anchorW=pose.p.clipW;
 // Grass can interleave with the footprint. Keep its established blade slices.
 const depths=hullMesh.map(([x,h,z])=>anchorW+(z*Math.cos(pose.yaw)-x*hullBeam*Math.sin(pose.yaw))*hullScale);
 // Rigid water-contact objects order as wholes. Use the centre of the four
 // lowest hull vertices (keel), including height and yaw, from the color pass.
 const keelDepth=(points[4][2]+points[5][2]+points[6][2]+points[7][2])/4;
 const keelW=anchorW*(hullFocalLength-keelDepth)/hullFocalLength;
 const xs=points.map(p=>p[0]+pose.p.x),ys=points.map(p=>p[1]+pose.p.y);
 const rig=piratePennant(pose);
 if(rig){xs.push(rig.left+pose.p.x,rig.right+pose.p.x);ys.push(rig.upper+pose.p.y,rig.bottom+pose.p.y);}
 const pad=Math.ceil(1.1*hullScale)+1;
 const left=Math.floor(Math.min(...xs))-pad,top=Math.floor(Math.min(...ys))-pad;
 return {points,depths,keelW,left,top,width:Math.ceil((Math.max(...xs)-left+pad+1)/8)*8,height:Math.ceil((Math.max(...ys)-top+pad+1)/8)*8,
  near:Math.min(...depths),far:Math.max(...depths)};
}
// Interpolate the same visible faces and perspective division used by the color pass.
// Each colored sample is assigned once, including antialiased silhouette pixels.
function hullDepthRaster(pose,box) {
 const {width,height,points,depths}=box,field=new Float64Array(width*height).fill(NaN);
 const sx=pose.p.x-box.left,sy=pose.p.y-box.top,local=points.map(([x,y,d])=>[x+sx,y+sy,1/(hullFocalLength-d)]);
 for(const face of hullVisible(points)){
  for(let k=2;k<face.poly.length;k++){
   const ii=[face.poly[0],face.poly[k-1],face.poly[k]], [a,b,c]=ii.map(i=>local[i]);
   const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
   if(Math.abs(den)<1e-6)continue;
   const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(width,Math.ceil(Math.max(a[0],b[0],c[0])));
   const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(height,Math.ceil(Math.max(a[1],b[1],c[1])));
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const u=((b[1]-c[1])*(x+.5-c[0])+(c[0]-b[0])*(y+.5-c[1]))/den;
    const v=((c[1]-a[1])*(x+.5-c[0])+(a[0]-c[0])*(y+.5-c[1]))/den,t=1-u-v;
    if(Math.min(u,v,t)<-.0001)continue;
    field[y*width+x]=(u*a[2]*depths[ii[0]]+v*b[2]*depths[ii[1]]+t*c[2]*depths[ii[2]])/(u*a[2]+v*b[2]+t*c[2]);
   }
  }
 }
 return field;
}
function overlapsHull(item,box){
 let p=point(item.x,item.z),left,right,top,bottom;
 if(item.layer==='outcrop'){
  const pose=outcropPose(item),w=pose.halfW*2.30;
  left=p.x-.55*w;right=p.x+.55*w;top=pose.near-w;bottom=pose.near+w*.18;
 }else if(item.floraV2){
  const name=trialGrassName(item),im=images[name||item.name];
  const isTrial=!!name,atStone=item.z>2890;
  const root=isTrial?trialRoots[name]:(bankRoot[item.name]??.5);
  const flip=name==='b-reed-sweep'?(item.side?1:-1):item.flip;
  if(isTrial&&item.hero&&!atStone)p=point(mix(item.x,banks(item.z)[item.side],.69),item.z);
  const width=item.w*p.k*(isTrial?(atStone?.57:item.hero?.82:1.06):1);
  const h=width*spriteAspect(im)*item.aspect;
  const expansion=h*.13+3,base=flip<0?1-root:root;
  left=p.x-base*width-expansion;right=p.x+(1-base)*width+expansion;
  top=p.y-h*(item.canopy?1.53:1.06)-width*.09;bottom=p.y+width*.16;
 }else{
  const w=item.w*p.k;
  left=p.x-w;right=p.x+w;top=p.y-w*2;bottom=p.y+w*.3;
 }
 return right>box.left&&left<box.left+box.width&&bottom>box.top&&top<box.top+box.height;
}
// Outer rim of the projected folded mesh, from bow along starboard to stern
// and back along port. The wells and internal fold lines are not contour edges.
const hullRim=[0,3,7,1,5,2];
function strokeHullRim(ctx,pose,box) {
 ctx.save();ctx.translate(pose.p.x,pose.p.y);ctx.beginPath();
 hullRim.forEach((id,i)=>{const [x,y]=box.points[id];if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
 ctx.closePath();ctx.lineJoin='round';
 ctx.strokeStyle='rgba(42,66,64,.80)';ctx.lineWidth=2.05*hullScale;ctx.stroke();
 ctx.strokeStyle='rgba(253,244,207,.94)';ctx.lineWidth=.86*hullScale;ctx.stroke();ctx.restore();
}
function rimDepthAt(pose,box,i) {
 const x=box.left+i%box.width+.5-pose.p.x,y=box.top+Math.floor(i/box.width)+.5-pose.p.y;
 let best=Infinity,depth=0;
 for(let j=0;j<hullRim.length;j++){
  const from=hullRim[j],to=hullRim[(j+1)%hullRim.length],a=box.points[from],b=box.points[to];
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1);
  const dist=(x-a[0]-t*dx)**2+(y-a[1]-t*dy)**2;
  if(dist>=best)continue;
  best=dist;const wa=(1-t)/(hullFocalLength-a[2]),wb=t/(hullFocalLength-b[2]);
  depth=(wa*box.depths[from]+wb*box.depths[to])/(wa+wb);
 }
 return depth;
}
function contourBuffer(readback) {
 const c=document.createElement('canvas');return c.getContext('2d',{willReadFrequently:readback});
}
const rimInk=contourBuffer(true),rimMask=contourBuffer(true),rimLift=contourBuffer(false);
function resetRimBuffer(ctx,w,h) {
 if(ctx.canvas.width!==w)ctx.canvas.width=w;
 if(ctx.canvas.height!==h)ctx.canvas.height=h;
 ctx.clearRect(0,0,w,h);
}
function drawStandingItem(item,weather,ctx,inkOnly=false){
 if(item.layer==='plant')bankSprite(item,weather,ctx,inkOnly);
 else drawBankRockBody(item,weather,ctx);
}
function standingInk(item,weather,box) {
 resetRimBuffer(rimMask,box.width,box.height);
 rimMask.save();rimMask.translate(-box.left,-box.top);
 drawStandingItem(item,weather,rimMask,true);rimMask.restore();
 return rimMask.getImageData(0,0,box.width,box.height).data;
}
function depthAtRockInk(i,depth,rocks) {
 // Preserve grass slicing except where it conflicts with painted rock. Keep
 // the original face raster intact for neighbouring antialiased samples.
 for(const e of rocks){
  if(!e.rockInk[i*4+3])continue;
  depth=e.rockInFront?Math.max(depth,e.depth+Number.EPSILON*Math.max(1,e.depth)):Math.min(depth,e.depth);
 }
 return depth;
}
function occludedRim(pose,box,weather,events,field,rocks){
 const {width:w,height:h,left,top}=box;
 resetRimBuffer(rimInk,w,h);rimInk.save();rimInk.translate(-left,-top);
 strokeHullRim(rimInk,pose,box);rimInk.restore();
 const base=rimInk.getImageData(0,0,w,h);
 let coverage=null;
 const samples=[];
 for(let i=0;i<w*h;i++){
  if(!base.data[4*i+3])continue;
  let depth=field?field[i]:NaN;
  // Same depth for the mask test and the subsequent hull slice, including
  // the subpixel antialiasing just outside the painted hull.
  if(!Number.isFinite(depth)&&field){depth=rimDepthAt(pose,box,i);field[i]=depth;}
  samples.push(i);
 }
 for(const e of events){
  if(!e.candidate||e.rockInFront===false)continue;
  const alpha=e.rockInk||standingInk(e.item,weather,box);
  for(const i of samples){
   const a=alpha[i*4+3];
   if(!a||(field&&e.cross&&depthAtRockInk(i,field[i],rocks)<=e.depth))continue;
   if(!coverage)coverage=new Float32Array(w*h);
   // Union of actual foreground opacity, including semitransparent blade tips.
   coverage[i]+=(1-coverage[i])*(a/255);
  }
 }
 if(!coverage)return null;
 for(const i of samples)base.data[i*4+3]=Math.round(base.data[i*4+3]*coverage[i]);
 resetRimBuffer(rimLift,w,h);rimLift.putImageData(base,0,0);
 return rimLift.canvas;
}

function makeHullSlices(pose,box,planes,field,rocks) {
 const {width,height,left,top}=box;
 if(hullPaintSurface.width!==width)hullPaintSurface.width=width;
 if(hullPaintSurface.height!==height)hullPaintSurface.height=height;
 hullPaintCtx.clearRect(0,0,width,height);hullPaintCtx.save();hullPaintCtx.translate(-left,-top);
 boat(hullPaintCtx,pose);hullPaintCtx.restore();
 const rgba=hullPaintCtx.getImageData(0,0,width,height),src=new Uint32Array(rgba.data.buffer);
 const rig=pose.pennant;
 const slices=Array.from({length:planes.length+1},()=>null);
 for(let i=0;i<src.length;i++){
  if(!rgba.data[i*4+3])continue;
  let d=field[i];
  if(Number.isNaN(d)&&rig){
   const x=left+i%width+.5-pose.p.x,y=top+Math.floor(i/width)+.5-pose.p.y;
   if(x>=rig.left&&x<=rig.right&&y>=rig.upper&&y<=rig.bottom)d=rig.depth;
  }
  if(Number.isNaN(d)){
   // A subpixel fringe of a stroked face can lack a centre sample.
   // Copy the nearest covered face, defaulting to the nearest hull vertex.
   for(const off of [-1,1,-width,width,-width-1,-width+1,width-1,width+1]){
    if(Number.isFinite(field[i+off])){d=field[i+off];break;}
   }
   if(!Number.isFinite(d)){
    const x=left+i%width+.5-pose.p.x,y=top+Math.floor(i/width)+.5-pose.p.y;
    let best=Infinity;box.points.forEach((p,j)=>{const dist=(p[0]-x)**2+(p[1]-y)**2;if(dist<best){best=dist;d=box.depths[j];}});
   }
  }
  if(rocks.length)d=depthAtRockInk(i,d,rocks);
  let slot=0;while(slot<planes.length&&d<=planes[slot])slot++;
  if(!slices[slot]){const image=hullSliceCtx.createImageData(width,height);slices[slot]={image,words:new Uint32Array(image.data.buffer)};}
  slices[slot].words[i]=src[i];
 }
 // WebKit can defer drawImage from a canvas. Upload every slice to its own
 // source rectangle before drawing, so later slices cannot replace earlier ones.
 const painted=slices.filter(Boolean);
 if(!painted.length)return ()=>{};
 const atlasHeight=painted.length*height;
 if(hullSliceSurface.width!==width)hullSliceSurface.width=width;
 if(hullSliceSurface.height!==atlasHeight)hullSliceSurface.height=atlasHeight;
 for(const [i,part] of painted.entries()){
  part.sourceY=i*height;
  hullSliceCtx.putImageData(part.image,0,part.sourceY);
 }
 return index=>{
  const part=slices[index];
  if(part)g.drawImage(hullSliceSurface,0,part.sourceY,width,height,left,top,width,height);
 };
}
function paintStandingScene(all,weather,pose=hullPose()) {
 const box=projectedHull(pose),events=[];
 for(const item of all){
  if(item.layer!=='plant'&&item.layer!=='outcrop')continue;
  // The card uses one camera plane. The collision lip positions the stone
  // painting vertically and is independent of its perspective divisor.
  const depth=point(item.x,item.z).clipW;
  const candidate=depth<box.far&&overlapsHull(item,box);
  const rockInFront=item.layer==='outcrop'?depth<box.keelW:undefined;
  events.push({item,depth,rockInFront,candidate,cross:candidate&&depth>=box.near});
 }
 const flames=boatFlames(pose);
 // Only split the hull at a fire plane if scenery can interleave with the flames.
 const splitFire=flames.some(flame=>events.some(e=>e.depth>=box.near&&e.depth<flame.depth&&overlapsHull(e.item,flame.bounds)));
 for(const flame of flames.sort((a,b)=>b.depth-a.depth))
  events.push({flame,depth:splitFire?flame.depth:box.near-.005});
 const poofAge=game.t-game.piratePoofAt;
 // The cloud sits in front of the hull and below foreground scenery.
 if(poofAge>=0&&poofAge<piratePoofDuration)events.push({depth:box.near-.01});
 events.sort((a,b)=>b.depth-a.depth);
 // With only rock contacts, one direct hull draw preserves even faint AA.
 const splitGrass=events.some(e=>e.cross&&e.item.layer==='plant');
 const planes=splitGrass||splitFire?[...new Set(events.filter(e=>e.cross||splitFire&&e.flame).map(e=>e.depth))]:[];
 const field=planes.length?hullDepthRaster(pose,box):null;
 const rocks=field?events.filter(e=>e.cross&&e.item.layer==='outcrop'):[];
 for(const e of rocks)e.rockInk=standingInk(e.item,weather,box);
 const occluders=events.filter(e=>e.candidate&&e.rockInFront!==false);
 const rim=occluders.length?occludedRim(pose,box,weather,occluders,field,rocks):null;
 const drawSlice=planes.length?makeHullSlices(pose,box,planes,field,rocks):()=>boat(g,pose);
 let next=0;
 for(const e of events){
  // Nonoverlapping objects can be moved past a hull slice without changing a pixel.
  const split=next<planes.length?planes[next]:planes.length?box.near:box.keelW;
  if(next<=planes.length&&(planes.length?e.depth<=split:e.depth<split))drawSlice(next++);
  if(e.item)drawStandingItem(e.item,weather,g);
  else if(e.flame)paintFlameLick(e.flame,weather.wind);
  else paintPiratePoof(pose,poofAge);
 }
 while(next<=planes.length)drawSlice(next++);
 if(rim)g.drawImage(rim,box.left,box.top);
}


function draw(){
 const w=atmosphereState(),all=visibleItems(),flow=hullWaterFrame();terrain(flow);paintTrialGround();
 g.save();dryClip();for(const a of all)if(a.layer==='land')washPatch(a);
 g.globalCompositeOperation='multiply';g.fillStyle=grade.bank;g.fillRect(0,0,W,H);
 g.restore();
 paintLandRelief();
 const mobile=hullScale===2,path=mobile&&typeof Path2D==='function'?new Path2D():null;
 if(path)traceRiver(path);
 g.save();clipRiver(path);
 reachWash('water');
 for(const a of all)if(a.layer==='wash')washPatch(a);
 for(const a of all)if(a.layer==='rockGravel'||a.layer==='rockBed')paintRockGeology(a);
 for(const a of all)if(a.layer==='shoalBed')shoalBed(a);
 let bedClipped=true;
 const setBedClip=mobile?required=>{
  if(required===bedClipped)return;
  if(required){g.save();clipRiver(path);}else g.restore();
  bedClipped=required;
 }:null;
 for(const a of all)if(a.layer==='bed'){
  const triplet=shoalTriplets.get(a);
  if(!triplet)sprite(a,w,null,setBedClip);
  else if(a===triplet.members[0])drawShoalTriplet(triplet,setBedClip);
 }
 if(setBedClip)setBedClip(true);
 paintRiverProps('water',w);
 waterPaint(w,flow);
 for(const a of all)if(a.reflect)reedReflection(a,w);
 for(const a of all)if(a.layer==='light')sprite(a,w,flow);
 paintRainRipples(w);
 boatShadow();wake();hullWater(flow,w);for(const a of all)if(a.layer==='outcrop')drawBankRockWater(a,w);
 g.restore();shore();
 paintRiverProps('shore',w);
 g.save();dryClip();for(const a of all)if(a.layer==='rockBank')paintRockGeology(a);g.restore();
 for(const a of all)if(a.layer==='outcrop')drawBankRockShade(a,w);
 paintStandingScene(all,w);
 skyEvents(w);
 g.save();g.globalCompositeOperation='soft-light';g.globalAlpha=.21;g.fillStyle=paperPattern;g.fillRect(0,0,W,H);g.restore();
}
function viewportPaper(cw,ch){
 const coarse=window.matchMedia?.('(pointer: coarse)').matches;
 const mobile=Math.min(cw,ch)<700 && !!coarse && (window.navigator?.maxTouchPoints??1)>0;
 const pad=mobile?0:Math.max(0,Math.min(25,(Math.min(cw,ch)-1)/2));
 const innerW=Math.max(1,cw-pad*2),innerH=Math.max(1,ch-pad*2);
 const width=mobile?innerW:Math.min(innerW,innerH*16/9);
 return {mobile,dx:(cw-width)/2,dy:pad,width,height:innerH};
}
function setupProjection(){
 const r=canvas.getBoundingClientRect(),cw=r.width,ch=r.height||BASE_H;
 if(cw<=0||ch<=0)return;
 const v=viewportPaper(cw,ch),shape=v.width/v.height;
 const size=v.mobile?2:1;
 if(size!==hullScale){
  hullScale=size;speedNow=v.mobile?3:1.5;
  game.wake.length=0;game.lastWake=-1;
 }
 const height=shape<W/BASE_H?Math.min(3600,Math.ceil(v.height*W/v.width)):BASE_H;
 if(height!==H){H=height;UP=Math.round(clamp(H*.648-BOAT_Y,0,H-BASE_H));CY=BOAT_Y+UP;
  scene.height=H;buildRows();if(game.ready)makeShore();view.ready=false;}
}
function present(){
 const r=canvas.getBoundingClientRect(),cw=r.width,ch=r.height||BASE_H;
 if(cw<=0||ch<=0)return;
 const density=clamp(window.devicePixelRatio||1,1,2),bw=Math.max(1,Math.round(cw*density)),bh=Math.max(1,Math.round(ch*density));
 const resized=canvas.width!==bw||canvas.height!==bh;
 if(resized){canvas.width=bw;canvas.height=bh;}
 const v=viewportPaper(cw,ch),dw=v.width,dh=v.height,dx=v.dx,dy=v.dy,sh=Math.min(H,dh*W/dw);
 view.left=0;view.top=clamp(CY-sh*.69,0,H-sh);
 Object.assign(view,{width:W,height:sh,dx,dy,drawW:dw,drawH:dh,ready:true});
 const x0=Math.round(dx*bw/cw),y0=Math.round(dy*bh/ch),pw=bw-x0*2,ph=bh-y0*2;
 if(resized||!paperFrame||paperFrame.bw!==bw||paperFrame.bh!==bh||
    paperFrame.x0!==x0||paperFrame.y0!==y0||paperFrame.mobile!==v.mobile){
  if(!v.mobile){
   const wash=display.createLinearGradient(0,0,bw*.85,bh);
   wash.addColorStop(0,'#e8debc');wash.addColorStop(.5,'#f4ecd5');wash.addColorStop(1,'#e6dab7');
   display.fillStyle=wash;display.fillRect(0,0,bw,bh);
   display.save();surroundPattern??=display.createPattern(images['paper-tooth'],'repeat');
   display.globalCompositeOperation='soft-light';display.globalAlpha=.33;display.fillStyle=surroundPattern;display.fillRect(0,0,bw,bh);display.restore();
  }
  paperFrame={bw,bh,x0,y0,mobile:v.mobile};
 }
 display.imageSmoothingEnabled=true;
 display.imageSmoothingQuality=pw>=2*W&&ph>=2*sh?'low':'high';
 let bitmap;
 if(transferScene){
  try{bitmap=scene.transferToImageBitmap();}
  catch{transferScene=false;}
 }
 try{display.drawImage(bitmap||scene,view.left,view.top,W,sh,x0,y0,pw,ph);}
 finally{bitmap?.close();}
 display.imageSmoothingQuality='high';
 // Place the paper edge in presentation coordinates so none of the four
 // painted borders disappears when the landscape camera crops the scene.
 if(!v.mobile){
  const rim=images.deckle,e=26,k=Math.min(pw/W,ph/BASE_H),t=e*k;
  const kx=(rim.naturalWidth||rim.width)/rim.width,ky=(rim.naturalHeight||rim.height)/rim.height;
  display.drawImage(rim,0,0,W*kx,e*ky,x0,y0,pw,t);
  display.drawImage(rim,0,(BASE_H-e)*ky,W*kx,e*ky,x0,y0+ph-t,pw,t);
  display.drawImage(rim,0,e*ky,e*kx,(BASE_H-e*2)*ky,x0,y0+t,t,ph-t*2);
  display.drawImage(rim,(W-e)*kx,e*ky,e*kx,(BASE_H-e*2)*ky,x0+pw-t,y0+t,t,ph-t*2);
 }

}
const fireDuration=10;
let flameArt,flameFallback,flameLoading,fireStrike,boltFromTransform=false;
function loadFlameArt(){
 if(flameArt)return Promise.resolve(flameArt);
 if(flameLoading)return flameLoading;
 flameLoading=new Promise(resolve=>{
  const image=new Image();
  image.fetchPriority='low';
  image.onload=async()=>{
   if(image.decode){try{await image.decode();}catch{/* The loaded image is still drawable. */}}
   flameArt=image;flameLoading=null;resolve(image);
  };
  image.onerror=()=>{flameLoading=null;resolve(null);};
  image.src=new URL('flame-ab.1d6e977b4547.webp',textureRoot).href;
 });
 return flameLoading;
}
function strikeLightning(hit,fromTransform=false){
 game.flash=1;game.bolt=.23;game.hit=hit;boltFromTransform=fromTransform;
 if(hit){
  fireStrike=chooseFireStrike(fromTransform);
  game.burn=fireDuration;
  if(!flameArt)loadFlameArt();
 }
}
function togglePirate(){
 if(game.pirateAt===Infinity){
  loadTexture('pirate-art');
  game.pirateAt=game.t;game.piratePoofAt=game.t;
  strikeLightning(true,true);
 }else{
  game.pirateAt=Infinity;game.piratePoofAt=game.t;
  if(fireStrike?.fromTransform)game.burn=0;
  if(boltFromTransform){
   game.flash=game.bolt=0;boltFromTransform=false;
  }
 }
}
function update(dt){
 const s=game;s.t+=dt;
 if(s.t>=s.nextWeather){
  const next=(s.weather+1+Math.floor(trialWeatherRandom()*4))%5;
  s.fromWeather=s.weather;s.weather=s.epoch===2&&!s.stormSeen?4:next;
  if(s.weather===4)s.stormSeen=true;
  s.weatherMix=0;s.nextWeather=s.t+22+trialWeatherRandom()*6;s.epoch++;
  s.thunderAt=s.weather===4?s.t+3+trialWeatherRandom()*5:Infinity;
 }
 s.weatherMix=Math.min(1,s.weatherMix+dt*.38);s.flash=Math.max(0,s.flash-dt*3.2);s.bolt=Math.max(0,s.bolt-dt);s.burn=Math.max(0,s.burn-dt);
 if(s.t>=s.thunderAt){strikeLightning(trialWeatherRandom()<.12);s.thunderAt=s.t+8+trialWeatherRandom()*11;}
 const w=atmosphereState();
 s.rockDrag=Math.max(0,s.rockDrag-dt);
 const speed=(22+w.wind*4)*speedNow*(1-.24*s.rockDrag/.48);
 const oldZ=s.s,oldX=s.x,prevCenter=center(oldZ);s.s+=speed*dt;
 const c=center(s.s),e=banks(s.s),shift=c-prevCenter;
 s.cam=c-startCenter;
 const steer=s.pointer==null?Number(!!s.keys.right)-Number(!!s.keys.left):clamp((s.pointer-(CX+s.x-s.cam))/48,-1,1);
 const accel=steer*540-s.v*4.0+(c-s.x)*.42+Math.sin(s.t*1.63)*w.wind*11;
 s.v+=accel*dt;
 const tangent=(center(s.s+9)-center(s.s-9))/18;
 const want=clamp(Math.atan(tangent*.57+s.v/190),-.79,.79);
 s.heading+=(want-s.heading)*(1-Math.exp(-dt*2.4));
 const steeringYaw=clamp(s.v/208+steer*.145+tangent*.12,-.46,.46);
 s.hullYaw=(s.hullYaw||0)+(steeringYaw-(s.hullYaw||0))*(1-Math.exp(-dt*4.7));
 s.x=constrainBoatX(oldX+shift+s.v*dt,e);
 let contact=null;
 for(const rock of outcropsBetween(oldZ-140,s.s+140)){
  contact=slideOnRock(rock,oldX,oldZ,s.x,s.s,steer);
  if(contact)break;
 }
 if(contact){
  s.s=contact.z;s.cam=center(s.s)-startCenter;
  s.x=constrainBoatX(contact.x,banks(s.s));s.v*=Math.exp(-dt*1.7);
  if(s.rockContact?.id!==contact.id)s.rockDrag=.48;
 }
 s.rockContact=contact;updateWake();
}
const keyName=e=>({arrowleft:'left',a:'left',arrowright:'right',d:'right'})[e.key.toLowerCase()];
document.addEventListener('keydown',e=>{const k=keyName(e);if(k){e.preventDefault();game.keys[k]=true;}});
document.addEventListener('keyup',e=>{const k=keyName(e);if(k)game.keys[k]=false;});
function pointerX(e){const r=canvas.getBoundingClientRect();const fraction=clamp((e.clientX-r.left-view.dx)/Math.max(1,view.drawW),0,1);return view.left+fraction*view.width;}
function onArtwork(e){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;return x>=view.dx&&x<=view.dx+view.drawW&&y>=view.dy&&y<=view.dy+view.drawH;}
function onVisibleHull(e){
 if(!view.ready||!onArtwork(e))return false;
 const rect=canvas.getBoundingClientRect();
 const x=pointerX(e),y=view.top+(e.clientY-rect.top-view.dy)*view.height/view.drawH;
 const pose=hullPose(),box=projectedHull(pose),px=x-pose.p.x,py=y-pose.p.y;
 let inside=false;
 for(let i=0,j=hullRim.length-1;i<hullRim.length;j=i++){
  const a=box.points[hullRim[i]],b=box.points[hullRim[j]];
  if((a[1]>py)!==(b[1]>py)&&px<(b[0]-a[0])*(py-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 if(!inside)return false;
 const left=Math.floor(x),top=Math.floor(y),tap={left,top,width:1,height:1};
 const index=(top-box.top)*box.width+left-box.left;
 let hullDepth;
 for(const item of visibleItems()){
  if(item.layer!=='plant'&&item.layer!=='outcrop')continue;
  const depth=point(item.x,item.z).clipW;
  if(depth>=box.far||!overlapsHull(item,tap))continue;
  if(item.layer==='outcrop'){
   if(depth>=box.keelW)continue;
  }else if(depth>=box.near){
   if(hullDepth===undefined){
    hullDepth=hullDepthRaster(pose,box)[index];
    if(!Number.isFinite(hullDepth))hullDepth=rimDepthAt(pose,box,index);
   }
   if(hullDepth<=depth)continue;
  }
  if(standingInk(item,pose.w,tap)[3]>144)return false;
 }
 return true;
}
const tapSlop=8,tapHoldMs=260,tapGapMs=450;
let pointerID=null,boatPress=null,boatTaps=0,lastBoatTap=-Infinity;
function clearBoatPress(){
 if(boatPress)clearTimeout(boatPress.timer);
 boatPress=null;
}
function startSteering(x){
 clearBoatPress();
 boatTaps=0;
 game.pointer=x;
}
function releaseControls(){
 clearBoatPress();boatTaps=0;game.keys={};game.pointer=null;pointerID=null;
}
function movedPastTap(e){
 return Math.hypot(e.clientX-boatPress.x,e.clientY-boatPress.y)>tapSlop;
}
canvas.addEventListener('pointerdown',e=>{
 if(pointerID!==null){
  // A second finger cancels the sequence and leaves the first pointer steering.
  if(boatPress)startSteering(boatPress.steer);
  boatTaps=0;return;
 }
 if(!onArtwork(e))return;
 pointerID=e.pointerId;canvas.setPointerCapture(pointerID);
 const steer=pointerX(e);
 if(!fixedTrial&&e.isPrimary&&e.button===0&&onVisibleHull(e)){
  e.preventDefault();
  const press={x:e.clientX,y:e.clientY,steer,start:performance.now()};
  press.timer=setTimeout(()=>{if(boatPress===press)startSteering(press.steer);},tapHoldMs);
  boatPress=press;
 }else startSteering(steer);
});
canvas.addEventListener('pointermove',e=>{
 if(e.pointerId!==pointerID)return;
 const steer=pointerX(e);
 if(boatPress&&!movedPastTap(e))boatPress.steer=steer;
 else startSteering(steer);
});
function endPointer(e){
 if(e.pointerId!==pointerID)return;
 const now=performance.now();
 if(boatPress&&e.type==='pointerup'&&now-boatPress.start<tapHoldMs&&!movedPastTap(e)&&onVisibleHull(e)){
  boatTaps=now-lastBoatTap<=tapGapMs?boatTaps+1:1;
  lastBoatTap=now;
  if(boatTaps===2){boatTaps=0;togglePirate();}
 }else boatTaps=0;
 clearBoatPress();game.pointer=null;pointerID=null;
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,endPointer);
window.addEventListener('blur',releaseControls);
if(window.visualViewport){
 const viewport=window.visualViewport;
 const supportsDvh=window.CSS?.supports('height','100dvh');
 function fitViewport(){
  if(viewport.width<=0||viewport.height<=0)return;
  const mobile=viewportPaper(viewport.width,viewport.height).mobile;
  const usePixelHeight=mobile&&(!supportsDvh||viewport.scale!==1);
  Object.assign(canvas.style,{
   position:mobile?'absolute':'',left:mobile?viewport.offsetLeft+'px':'',top:mobile?viewport.offsetTop+'px':'',
   width:mobile?viewport.width+'px':'',height:usePixelHeight?viewport.height+'px':''
  });
 }
 viewport.addEventListener('resize',fitViewport);viewport.addEventListener('scroll',fitViewport);
 window.addEventListener('resize',fitViewport);fitViewport();
}
let last=null;
function frame(now){
 let dt=last===null?0:clamp((now-last)/1000,0,.24);
 last=now;setupProjection();
 if(texturesReady()){
  while(dt>.04){update(.04);dt-=.04;}
  if(dt>0)update(dt);
  if(texturesReady()){paintFrame(now);revealRiver();}
 }
 requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange',()=>{last=null;if(document.hidden)releaseControls();});
// Independent Paper Drift bank debris stamps, owned by the scene, not physics.
// World-space anchors and stable block IDs keep set dressing from swimming with the screen.
const riverPropBlocks=new Map(), propBlockLen=422;
function riverPropBlock(index){
 let out=riverPropBlocks.get(index);
 if(out)return out;
 out=[];
 const key=1733+index*449;
 const location=index*propBlockLen+114+125*rand(key+1);
 const edge=ecologyAt(location);
 const reach=rand(key+2)<edge.mix?edge.to.name:edge.from.name;
 const side=rand(key+3)<.5?0:1;
 const variant=rand(key+5)<.5?'a':'b';
 function add(kind,z,d,w,h,alpha,side,angle=0){
  const dir=side?1:-1;
  out.push({kind,layer:d<0?'water':'shore',z,x:banks(z)[side]+dir*d,w,h,side,alpha,angle,
   orient:rand(key+15+out.length)<.5?-1:1});
 }
 // Corresponding to the woodland bough and roots suggested in the meadow study.
 // Keep actual woody shapes at the bank; there are no solid objects in the play lane.
 if(reach==='meadow'||reach==='grove'){
  if(rand(key+6)<.84)add('root-'+variant,location,10,116+rand(key+7)*75,.64,.77,side);
  if(rand(key+8)<.87)add('litter-'+variant,location+61,39,91+rand(key+9)*55,.84,.80,1-side,.18);
  if(rand(key+11)<.29)add('branch',location-66,27,154+rand(key+13)*41,.90,.87,side,.06);
 }else if(reach==='wetland'){
  // Cut stalks accumulate at the quiet inner edge under the live reeds.
  if(rand(key+6)<.96)add('wrack-'+variant,location,-21,117+rand(key+7)*78,.83,.62,side,.07);
  if(rand(key+8)<.63)add('root-'+variant,location+95,10,121+rand(key+9)*67,.69,.69,1-side);
  if(rand(key+11)<.38)add('branch',location-75,-27,145+rand(key+13)*36,.78,.57,1-side,.06);
 }else if(reach==='shoal'){
  if(rand(key+8)<.62)add('litter-'+variant,location+51,30,79+rand(key+9)*59,.78,.74,side,.15);
  if(rand(key+11)<.56)add('branch',location-39,24,116+rand(key+13)*35,.81,.79,1-side,.12);
 }
 if(index===0){
  // First left margin: an exposed root fan with a few dry leaves above it.
  add('root-a',26,9,145,.71,.87,0);
  add('litter-a',58,34,104,.73,.76,0,.12);
  add('branch',-23,21,150,.87,.89,0,.09);
 }
 riverPropBlocks.set(index,out);
 if(riverPropBlocks.size>72)riverPropBlocks.delete(riverPropBlocks.keys().next().value);
 return out;
}
function riverPropRange(from,to=from){
 return [Math.floor((from+depthAt(H+72)-145)/propBlockLen),Math.floor((to+depthAt(-62)+145)/propBlockLen)];
}
function paintRiverProps(layer,weather){
 const [low,high]=riverPropRange(game.s);
 for(let ix=high;ix>=low;ix--){
  for(const o of riverPropBlock(ix)){
   if(o.layer!==layer)continue;
   const im=images['drift-prop-'+o.kind];if(!im)continue;
   const p=point(o.x,o.z),sw=o.w*p.k;
   if(p.x+sw*.63<view.left||p.x-sw*.63>view.left+view.width||p.y+sw*.49<0||p.y-sw*.51>H)continue;
   // Read the bank tangent in projected space. This preserves the alignment across yaw/camera motion.
   const p0=point(banks(o.z-21)[o.side],o.z-21),p1=point(banks(o.z+21)[o.side],o.z+21);
   let tangent=Math.atan2(p1.y-p0.y,p1.x-p0.x);
   if(tangent<-Math.PI*.5)tangent+=Math.PI;
   if(tangent>Math.PI*.5)tangent-=Math.PI;
   const root=o.kind.startsWith('root'), leaf=o.kind.startsWith('litter');
   const rotation=root?clamp(tangent*.70,-.65,.65)+(o.side?.15:-.15):
    leaf?clamp(tangent*.31,-.46,.46)+o.angle*o.orient:clamp(tangent*.78,-.92,.92)+o.angle*o.orient;
   const sh=sw*im.height/im.width*o.h;
   g.save();g.translate(p.x,p.y);g.rotate(rotation);g.scale(root?(o.side?-1:1):o.orient,1);
   g.globalAlpha=o.alpha*(1-(weather?.cover||0)*.12);
   g.drawImage(im,-sw*.5,-sh*(root?.66:.5),sw,sh);g.restore();
  }
 }
}

// Local art trial. Units and the bank survey come from the prototype.
const trialQuery = new URLSearchParams(location.search);
const trialFrames = {wetland:2360, shoal:3240};
const fixedTrial = Object.hasOwn(trialFrames, trialQuery.get('frame'));
const trialActive = trialQuery.get('variant') !== 'before';
let showTrialStone = trialQuery.get('stone') !== '0';
let showTrialGlaze = trialQuery.get('glaze') !== '0';
const trialStart = 1980, trialEnd = 3370;
const trialFoliage = new Map([
 ['flora-v2-wet-hero-a','b-open-sedge'], ['flora-v2-wet-hero-b','b-low-arch'],
 ['flora-v2-reed','b-reed-sweep'], ['flora-v2-cattail','b-open-sedge']
]);
const trialRoots = {'b-open-sedge':.4751, 'b-low-arch':.7012, 'b-reed-sweep':.1201};
const trialBedStones = new Set([528,579,732]);
const trialShallows = new Set(['bank-rock-15']);
let trialGround = null;

function trialWeight(z) {
 return smooth((z-trialStart)/110) * smooth((trialEnd-z)/105);
}
function createTrialCanvas(width,height) {
 const c=document.createElement('canvas');
 c.width=width;c.height=height;
 return c;
}
async function prepareTrialGround(source,resolution) {
 if (!trialActive) return null;
 const worldHeight=trialEnd-trialStart,height=Math.ceil(worldHeight*resolution),ky=height/worldHeight;
 let left=Infinity,right=-Infinity;
 const samples=Array.from({length:height},(_,y)=>{
  const pair=banks(trialEnd-(y+.5)/ky);
  left=Math.min(left,pair[0]);right=Math.max(right,pair[1]);
  return pair;
 });
 const origin=Math.floor(left-200),worldWidth=Math.ceil(right+200-origin);
 const width=Math.ceil(worldWidth*resolution),kx=width/worldWidth;
 const ground=createTrialCanvas(width,height),paint=ground.getContext('2d');
 for (const [name,period] of [['c-underwater-silt',565],['c-wet-bank',490]]) {
  const layer=createTrialCanvas(width,height),lg=layer.getContext('2d');
  const pattern=lg.createPattern(source[name],'repeat');
  // Absolute world origin makes the grain continuous around bends and while steering.
  const matrix=new DOMMatrix().scale(kx,ky).translate(-origin,trialEnd).scale(period/(source[name].naturalWidth||source[name].width));
  pattern.setTransform(matrix);
  lg.fillStyle=pattern;lg.fillRect(0,0,width,height);
  const mask=createTrialCanvas(width,height),mg=mask.getContext('2d');
  for(let y=0;y<height;y++) {
   const [l,r]=samples[y],z=trialEnd-(y+.5)/ky,w=r-l;
   const weight=trialWeight(z);
   const stops=name==='c-wet-bank'?
    [[l-190,0],[l-87,.44],[l-17,.76],[l-2,.65],[l+3,0],
     [r-3,0],[r+2,.65],[r+17,.76],[r+87,.44],[r+190,0]]:
    [[l-1,0],[l+8,.61],[l+w*.18,.55],[l+w*.46,.33],
     [l+w*.68,.39],[r-w*.12,.57],[r-7,.60],[r+1,0]];
   const grad=mg.createLinearGradient(0,0,width,0);
   for(const [x,v] of stops)grad.addColorStop(clamp((x-origin)/worldWidth,0,1),'rgba(0,0,0,'+(v*weight)+')');
   mg.fillStyle=grad;mg.fillRect(0,y,width,1);
   if(game.ready&&y%64===63)await new Promise(requestAnimationFrame);
  }
  lg.globalCompositeOperation='destination-in';lg.drawImage(mask,0,0);
  paint.drawImage(layer,0,0);
 }
 let canvas=ground;
 if(game.ready&&typeof createImageBitmap==='function'){
  try{canvas=await createImageBitmap(ground);}
  catch{/* Keep the already painted material. */}
 }
 return {canvas,origin,end:origin+worldWidth,kx,ky};
}
function paintTrialGround() {
 if(!trialGround||game.s+depthAt(0)<=trialStart||game.s+depthAt(H)>=trialEnd)return;
 const top=clamp(Math.floor(screenY(trialEnd-game.s)),0,H);
 const bottom=clamp(Math.ceil(screenY(trialStart-game.s)),0,H);
 // Project only this soft ground wash in four-row bands. Evaluate both
 // depth endpoints exactly, including the short final band at the bank.
 const stripHeight=4;
 for(let y=top;y<bottom;y+=stripHeight) {
  const h=Math.min(stripHeight,bottom-y),zFar=game.s+depthAt(y),zNear=game.s+depthAt(y+h);
  const k=scaleAt(y+h*.5);
  const l=Math.max(trialGround.origin,game.cam-CX/k);
  const r=Math.min(trialGround.end,game.cam+(W-CX)/k);
  if(r<=l)continue;
  g.drawImage(trialGround.canvas,(l-trialGround.origin)*trialGround.kx,(trialEnd-zFar)*trialGround.ky,
              (r-l)*trialGround.kx,(zFar-zNear)*trialGround.ky,
              CX+(l-game.cam)*k,y,(r-l)*k,h);
 }
}
function trialGrassName(o) {
 if(!trialActive||!o.floraV2||trialWeight(o.z)<.17)return null;
 // The transition has a few gold grass sheets sharing the roots of the wetland groups.
 // Replace the overlap locally so the thin B blades and the A shore stones can be seen.
 if(o.hero && o.name.startsWith('flora-v2-shoal-hero')) {
  if(o.z>2160 && o.z<2550)return 'b-reed-sweep';
  if(o.id===40838 || Math.abs(o.z-3033)<2 || Math.abs(o.z-3234)<2)return 'b-low-arch';
 }
 if(!o.side && o.name==='flora-v2-straw' && o.z>3085 && o.z<3110)return 'b-open-sedge';
 if(o.side && o.name==='flora-v2-oat' && o.z>2955 && o.z<2975)return 'b-reed-sweep';
 if(o.name==='flora-v2-wet-hummock' && o.z<2530)return 'b-low-arch';
 if(o.name==='flora-v2-cattail'&&o.id%3===0)return null;
 return trialFoliage.get(o.name);
}
function paintTrialGrass(o,w,reflection,ctx=g){
 const name=trialGrassName(o);
 if(!name)return false;
 const atOutcrop=o.z>2890;
 const bank=banks(o.z)[o.side];
 const x=o.hero && !atOutcrop ? mix(o.x,bank,.69) : o.x;
 const p=point(x,o.z),im=bankFoliage(o,name);
 const width=o.w*p.k*(atOutcrop?.57:o.hero?.71:o.backMass?.78:1.06);
 const height=width*spriteAspect(im)*(reflection?.45:o.aspect);
 const root=trialRoots[name];
 // The long, outward-pointing blade grows back toward land on each bank.
 const flip=name==='b-reed-sweep'?(o.side?1:-1):(o.flip||1);
 const opacity=clamp(o.contrast*(.79+.21*clamp((p.k-.35)/.84,0,1)),0,1);
 ctx.save();ctx.translate(p.x,p.y);
 if(reflection){
  ctx.globalAlpha=.20*opacity*(1-w.rain*.52);
  ctx.transform(flip,0,(o.side?1:-1)*(.28+.035*Math.sin(game.t*2+o.id)),-1,0,0);
 }else{
  ctx.globalAlpha=opacity;
  ctx.rotate(o.angle);
  ctx.transform(flip,0,(.013+.028*w.wind)*Math.sin(game.t*(.83+w.wind*.48)+o.id*.71),1,0,0);
 }
 ctx.drawImage(im,-root*width,-.988*height,width,height);
 ctx.restore();return true;
}
function paintSubmergedTrialStone(o,setBedClip) {
 if(!trialActive||o.layer!=='bed'||!trialBedStones.has(o.id)||!trialWeight(o.z))return false;
 if(!showTrialStone)return true;
 const im=images['a-flat-stone'],p=stonePoint(o.u,o.z),scale=o.w*p.k/384;
 if(p.y<-85||p.y>H+100)return true;
 if(setBedClip)setBedClip(true);
 g.save();g.translate(p.x,p.y);g.rotate(o.angle*.58);g.scale(1,.65);
 g.globalAlpha=.53;
 g.drawImage(im,-262*scale,-120*scale,im.width*scale,im.height*scale);
 g.restore();return true;
}
function trialShallowContact(rock) {
 if(!trialActive||!trialShallows.has(rock.id)||!trialWeight(rock.z))return false;
 const bank=banks(rock.z)[rock.bankSide<0?0:1];
 return Math.abs(rock.x-bank)<rock.rx;
}
function paintTrialOutcrop(rock,w,glaze,ctx=g){
 if(!trialShallowContact(rock))return false;
 if(glaze?!showTrialGlaze:!showTrialStone)return true;
 const {p,near,halfW}=outcropPose(rock);
 let scale=2.04*halfW/384;
 const im=images[glaze?'a-water-glaze':'a-flat-stone'];
 if(glaze)scale*=1+.010*Math.sin(game.t*.87+rock.z*.06);
 const height=im.height*scale;
 if(p.x+270*scale<0||p.x-270*scale>W||near+height<0||near-height>H)return true;
 ctx.save();ctx.translate(p.x,near);
 ctx.globalAlpha=glaze?.98*(1-.21*w.cover):1;
 ctx.drawImage(im,-262*scale,-179*scale,im.width*scale,height);
 ctx.restore();return true;
}
function setTrialStart() {
 const z=fixedTrial?trialFrames[trialQuery.get('frame')]:
  trialFrames[trialQuery.get('start')==='shoal'?'shoal':'wetland'];
 game.s=z;game.x=center(z);game.cam=game.x-startCenter;
 game.heading=0;game.hullYaw=0;
 if(fixedTrial)game.t=7.25;
}
function drawFixedTrial() {
 setupProjection();
 if(!texturesReady()){requestAnimationFrame(drawFixedTrial);return;}
 draw();present();revealRiver();
}
if(fixedTrial)window.addEventListener('resize',()=>{if(game.ready)requestAnimationFrame(drawFixedTrial);});

document.addEventListener('keydown',e=>{
 if(e.repeat || !trialActive || (e.key!=='1'&&e.key!=='2'))return;
 if(e.key==='1')showTrialStone=!showTrialStone;else showTrialGlaze=!showTrialGlaze;
 if(fixedTrial && game.ready)requestAnimationFrame(drawFixedTrial);
});


// Texture batches use the same world-depth span as visibleItems. Steering
// moves the boat inside that span, so either bank is ready at first play.
const sharedTextures = [
 'watercolor-terrain','river-material','wet-grain','paper-tooth','deckle','folded-boat',
 'shore-sienna','shore-chalk','wash-sun','lithic-immersed-slate','lithic-immersed-gold',
 ...stones.flatMap(name=>['stone-'+name,'bed-shadow-'+name]),
];
const textureLoads = new Map();
const depthMargin = 32;
const preloadDistance = 960;
let textureWindow = null;
let firstFrame = true;
let onFirstPlay;
let prefetchedDepth = -Infinity;
let prefetchedHeight = 0;

function loadTexture(name){
 if(originals[name])return Promise.resolve();
 if(textureLoads.has(name))return textureLoads.get(name);
 const promise=new Promise(resolve=>{
  let delay=750;
  function attempt(){
   const image=new Image();
   if(name==='pirate-art')image.fetchPriority='low';
   image.onload=async()=>{
    if(image.decode){try{await image.decode();}catch{/* The loaded image is still drawable. */}}
    const graded=gradeFoliage(name,image);
    const painted=useWetlandShader?await bakeWetlandShader(name,graded):graded;
    if((compactOpening||painted!==image)&&typeof createImageBitmap==='function'){
     try{
      originals[name]=await createImageBitmap(painted);
      const jade=jadeFoliage.get(painted);
      if(jade)jadeFoliage.set(originals[name],jade);
     }
     catch{originals[name]=painted;}
    }else originals[name]=painted;
    if(streamedArt)streamedArt[name]=originals[name];
    resolve();
   };
   image.onerror=()=>{
    setTimeout(attempt,delay);
    delay=Math.min(delay*2,12000);
   };
   image.src=new URL(textures[name],textureRoot).href;
  }
  attempt();
 });
 textureLoads.set(name,promise);
 return promise;
}

function visibleTextureNames(from,to){
 const [near,far]=visibleDepthRange(from,to),names=new Set();
 for(let block=Math.floor(near/blockLength);block<=Math.floor(far/blockLength);block++){
  for(const item of riverBlock(block).items){
   if(item.z<near||item.z>far)continue;
   if(item.layer==='outcrop'&&trialShallowContact(item)){
    names.add('a-flat-stone');names.add('a-water-glaze');
   }else if(item.layer==='bed'&&trialActive&&trialBedStones.has(item.id)&&trialWeight(item.z)){
    // Grouped stones can still use the original bed source.
    names.add('a-flat-stone');names.add(item.name);
   }else{
    const name=item.layer==='plant'?(trialGrassName(item)||item.name):item.name;
    if(Object.hasOwn(textures,name))names.add(name);
   }
  }
 }
 const [firstProp,lastProp]=riverPropRange(from,to);
 for(let block=firstProp;block<=lastProp;block++){
  for(const item of riverPropBlock(block))names.add('drift-prop-'+item.kind);
 }
 return Array.from(names);
}

function texturesReady(){
 if(compactOpening){
  if(openingComplete||!openingSource)return true;
  const needed=visibleTextureNames(game.s-depthMargin,game.s+depthMargin);
  for(const name of needed)if(!openingSource[name])loadOpeningTexture(name);
  return needed.every(name=>openingSource[name]);
 }
 if(!textureWindow||textureWindow.height!==H||game.s<textureWindow.from||game.s>textureWindow.to){
  const from=game.s-depthMargin,to=game.s+blockLength;
  const needed=visibleTextureNames(from,to+depthMargin).filter(name=>!images[name]);
  textureWindow={from,to,height:H,needed};
  for(const name of needed)loadTexture(name);
 }
 return textureWindow.needed.every(name=>images[name]);
}

function prefetchTextures(){
 if(prefetchedHeight===H&&game.s+preloadDistance*.5<prefetchedDepth)return;
 prefetchedHeight=H;
 prefetchedDepth=game.s+preloadDistance;
 // Track the queued horizon. Retries for one texture cannot block farther batches.
 for(const name of visibleTextureNames(game.s-depthMargin,prefetchedDepth+depthMargin))loadTexture(name);
}

function revealRiver(){
 if(!view.ready)return;
 if(firstFrame){
  firstFrame=false;
  document.body.classList.remove('drift-loading');
  if(!fixedTrial){
   flameFallback=new Image();
   flameFallback.src='data:image/webp;base64,UklGRm4DAABXRUJQVlA4WAoAAAAQAAAAFgAAHgAAQUxQSJEBAAABkLNtmyHZ2t+q2mPbPie1ESmyT2Tbtm0zs2PbkW3brK7v6/doEBETgJQN0mhQtgxMGmDybShuTBoysGw5MtJhp7zLBJOawxbWgEvKAbCmyNu4OzKScXAZyMBmckxSDk2HZsvACP7kYGRK5ND3WnFgOKMQNzRI6NCMDYB5DBEf5kDlHDAArM3z/jjMWnrxXIhu/a0FgEyYyZEYwl8S4o+FK13KBQPAofaPuFGuDyoS4h7YvwsGgEXJh2TZzvQa8TLy+fkmD2BsxlH+YoXFsZeIZ9CcO9C2CDIwkD7imosMIvyadwvvoG8LmKx346BKqqrwy9wffIelk4A6FFGNRERUf1F51TyZBwykF/2vqKh4LpjA4cDE2AdRFVVVEdXoUsxGQAd6EdF/5R9lfC+7MQXealBVjTXhL7aGc+jJIKqx/l9+8AAsYDFWvGjC4Hm1tLEAMrCL31VVVKNArs4DAwDOVX7HEIloIG/2ACz+a1BxK0mNeKhFVliDhBZodualcgwAh2StBfLU6wTjDFJ0AGCRJABWUDggtgEAAJAJAJ0BKhcAHwA+lUKZSKWkIiEwGAgAsBKJbACdMt6+N47whm95jR1bTgNuBuGN4A9ADpGHx2YBGYNibqAbbMHRunPBlGbALhQA4S58JyB7agUtoAAA/ucgYDgF/sQ0tflK+CQjCWPYZNsVwscj1TNt8bwbOMp5xjnqt52zDnGzXR02BPEY7xWk0QmRkilZsKw8iasfJacqe1IZi0GsBfIFQNxmyxgUb9PkbBf4BFm9AJIBwfpR+XJX1zGr2QW8p0ecKDgd5/uHwzeo0oi2v5dU/XaG0z6y6GtOI7yZ6H5tiFT46amAZl33Us9eY8Lft/bzWHmIVnzBHwKiXRJrHbr/Ofn/iJxi/PAxclaWSaqh25oZQylHxWVNu+BFUUvklmtqKweirT+MkzRZcCRDpwz9aBgX1xIzvkbKQ5AJWeEChQL9Ez7RrRo5ArIP23lzNLkzecCU1j3YeGt+c1iUnlSg20d/ziQJzidUQp7E4uYTyEl9rK8e50JAoGTOiSVB+xI7sslJyr/mUcP0/5/5/6YD26cJ/h3+CK3/uFeW7+tRIVtGB/Gi/47PnqdNeHruYqbKSOgAAA==';
   setTimeout(()=>{loadFlameArt();loadTexture('pirate-art');},1200);
  }
  if(onFirstPlay)requestAnimationFrame(onFirstPlay);
  return;
 }
 // The opening frame has presented before these requests enter the queue.
 if(!fixedTrial&&(!compactOpening||game.artQuality==='full'))prefetchTextures();
}


let compactOpening=false;
let currentArt,artPromotion;
const artBatchMs=32;

function loadOpeningGround(){
 return new Promise(resolve=>{
  const {origin,end,scaleX:kx,scaleY:ky,dataURL}=openingGround;
  const canvas=new Image();
  canvas.onload=()=>resolve({canvas,origin,end,kx,ky});
  canvas.onerror=()=>resolve(null);
  canvas.src=dataURL;
 });
}
const compactLoads=new Map();
let openingSource,openingComplete=false,streamedArt;
function loadOpeningTexture(name){
 if(compactLoads.has(name))return compactLoads.get(name);
 const [width,height,url]=openingTextures[name];
 const job=new Promise((resolve,reject)=>{
  const image=new Image(width,height);
  image.onload=()=>{openingSource[name]=gradeFoliage(name,image);resolve();};
  image.onerror=()=>loadTexture(name).then(()=>{
   openingSource[name]=originals[name];
   resolve();
  },reject);
  image.src=url;
 });
 compactLoads.set(name,job);
 return job;
}
function loadOpeningArt(ground){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=new URL('opening.js',textureRoot).href;
  script.onerror=reject;
  script.onload=async()=>{
   try{
    openingSource={};
    setupProjection();
    const needed=visibleTextureNames(game.s-depthMargin,game.s+blockLength+depthMargin);
    const startup=[...new Set([...sharedTextures,...ground,...needed])];
    await Promise.all(startup.map(loadOpeningTexture));
    resolve(openingSource);
   }catch(error){reject(error);}
  };
  document.head.append(script);
 });
}
function paintFrame(now){
 const promotion=artPromotion;
 if(promotion&&now>=promotion.next){
  const {names,material}=promotion.batches[promotion.index++];
  for(const name of names)currentArt.source[name]=promotion.art.source[name];
  if(material)currentArt[material]=promotion.art[material];
  if(material==='pattern'){surroundPattern=null;paperFrame=null;}
  if(names.some(name=>name.startsWith('stone-')||name.startsWith('bed-shadow-'))){
   for(const [group,stamp] of currentArt.triplets){
    if(!group.members.some(item=>names.includes(item.name)||names.includes('bed-shadow-'+item.name.slice(6))))continue;
    stamp.source.close?.();currentArt.triplets.delete(group);
   }
  }
  useArt(currentArt);
  promotion.next=now+artBatchMs;
 }
 draw();present();
 if(promotion&&promotion.index===promotion.batches.length){
  artPromotion=null;
  game.artQuality=promotion.quality;
  performance.mark('drift-'+promotion.quality+'-quality');
  promotion.complete();
 }
}
function promoteArt(art,quality){
 const changed=new Set(Object.keys(art.source).filter(name=>art.source[name]!==currentArt.source[name]));
 const batches=[];
 function batch(names,material){
  names=names.filter(name=>changed.delete(name));
  if(names.length||material&&art[material]!==currentArt[material])batches.push({names,material});
 }
 // All passes in a frame sample one consistent set of world-space materials.
 batch(['watercolor-terrain']);
 batch(['river-material'],'water');
 batch(['c-wet-bank','c-underwater-silt'],'trial');
 batch(['shore-sienna','shore-chalk'],'ink');
 batch(['wet-grain'],'wet');
 batch(['paper-tooth'],'pattern');
 batch(['wash-sun','lithic-immersed-slate','lithic-immersed-gold',
  ...stones.flatMap(name=>['stone-'+name,'bed-shadow-'+name])],'bank');
 batch(['a-flat-stone','a-water-glaze']);
 // Budget visible sprite uploads by decoded area. Distant textures first cost a draw
 // when the boat reaches them, so they can share one publication step.
 const visible=new Set([...sharedTextures,...visibleTextureNames(game.s-96,game.s+96)]);
 const visibleBatch=[],offscreen=[];
 let area=0;
 for(const name of changed){
  if(!visible.has(name)){offscreen.push(name);continue;}
  const image=art.source[name];
  const pixels=(image.naturalWidth||image.width)*(image.naturalHeight||image.height);
  if(area+pixels>360000&&visibleBatch.length){batch(visibleBatch.splice(0));area=0;}
  visibleBatch.push(name);area+=pixels;
 }
 batch(visibleBatch);
 batch(offscreen);
 if(!batches.length)batches.push({names:[]});
 return new Promise(complete=>{artPromotion={art,quality,complete,batches,index:0,next:0};});
}
function foregroundTextures(){
 const footprints=new Map();
 for(const item of visibleItems()){
  if(item.layer!=='plant'&&item.layer!=='outcrop')continue;
  const p=point(item.x,item.z),width=(item.w||item.rx*2)*p.k;
  if(p.x+width<0||p.x-width>W||p.y-width*1.6>H||p.y+width*.2<0)continue;
  const name=item.layer==='plant'?(trialGrassName(item)||item.name):
   trialShallowContact(item)?'a-flat-stone':item.name;
  footprints.set(name,Math.max(width,footprints.get(name)||0));
 }
 return [...footprints].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name])=>name);
}
async function upgradeOpening(source,ground){
 const foreground=['watercolor-terrain','river-material',...ground,...foregroundTextures()];
 if(foreground.includes('a-flat-stone'))foreground.push('a-water-glaze');
 await Promise.all(foreground.map(loadTexture));
 const near=await prepareArt({...source,...originals},false,currentArt);
 // Fetch the current and upcoming banks while the foreground batches arrive.
 const height=H,end=game.s+preloadDistance;
 await Promise.all([
  promoteArt(near,'near'),
  ...[...sharedTextures,...visibleTextureNames(game.s-depthMargin,end)].map(loadTexture),
 ]);
 // The boat can advance or rotate while originals are in flight.
 while(true){
  const missing=visibleTextureNames(game.s-depthMargin,game.s+depthMargin).filter(name=>!originals[name]);
  if(!missing.length)break;
  await Promise.all(missing.map(loadTexture));
 }
 const sharp={...source,...originals};
 const full=await prepareArt(sharp,false,currentArt);
 prefetchedDepth=end;prefetchedHeight=height;
 await promoteArt(full,'full');
 streamedArt=currentArt.source;
}
async function startRiver(){
 setTrialStart();setupProjection();
 const ground=trialActive?['c-wet-bank','c-underwater-silt']:[];
 let opening;
 if(viewportPaper(canvas.clientWidth,canvas.clientHeight).mobile&&!fixedTrial){
  try{opening=await loadOpeningArt(ground);performance.mark('drift-opening-images');}
  catch{/* The regular texture path remains available. */}
 }
 if(opening){
  compactOpening=true;
  // The compact pack already carries these original files byte-for-byte.
  if(typeof openingOriginals!=='undefined')for(const name of openingOriginals)originals[name]=opening[name];
  currentArt=await prepareArt(Object.create(opening),true);
  performance.mark('drift-opening-materials');
  game.artQuality='compact';
 }else{
  const from=game.s-depthMargin,to=game.s+blockLength;
  const needed=visibleTextureNames(from,to+depthMargin);
  textureWindow={from,to,height:H,needed};
  await Promise.all([...new Set([...sharedTextures,...ground,...needed])].map(loadTexture));
  currentArt=await prepareArt(originals);
  game.artQuality='full';
 }
 makeShore();useArt(currentArt);
 game.ready=true;
 requestAnimationFrame(fixedTrial?drawFixedTrial:frame);
 if(opening)onFirstPlay=async()=>{
  await Promise.all(Object.keys(openingTextures).map(loadOpeningTexture));
  openingComplete=true;
  await upgradeOpening(opening,ground);
 };
}
startRiver();
