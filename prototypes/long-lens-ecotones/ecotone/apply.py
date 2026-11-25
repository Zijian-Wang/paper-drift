from pathlib import Path
import sys
src=Path(sys.argv[1])
s=src.read_text()
def replace_once(old,new):
 global s
 if s.count(old)!=1: raise ValueError(('Unexpected anchor count',s.count(old),old[:90]))
 s=s.replace(old,new,1)
replace_once('function ecologyAt(z){', '''const ecotoneStart=.10,ecotoneSpan=.80;
function ecotoneMix(phase){return smooth((phase-ecotoneStart)/ecotoneSpan);}
function ecologyAt(z){''')
replace_once('mix:smooth((phase-.26)/.48)', 'mix:ecotoneMix(phase)')
replace_once('const raw=smooth((phase-.26)/.48)*dryAtlasSteps;','const raw=ecotoneMix(phase)*dryAtlasSteps;')
replace_once("grove:{lip:['fern','daisy','reed']", "grove:{lip:['fern','daisy','umbel']")
replace_once('function addBankGrowth(all,index){', '''function biomeWeight(e,name){return (e.from.name===name?1-e.mix:0)+(e.to.name===name?e.mix:0);}
function reedGrowth(wet){
 return Math.pow(clamp((wet-.14)/.86,0,1),.74);
}
function addBankGrowth(all,index){''')
replace_once("""  const add=(z,inset,w,pool,key,tall,contrast,reflect=false)=>{
   const name=pool[Math.floor(rand(key+11)*pool.length)];
   all.push({layer:'plant',floraV2:true,name:'flora-v2-'+name,side,x:banks(z)[side]+sign*inset,
     z,w,id:key,aspect:tall,contrast,reflect:reflect&&name!=='fern',
     flip:rand(key+14)<.5?-1:1,angle:(rand(key+15)-.5)*.115});
  };""", """  const add=(z,inset,w,pool,key,tall,contrast,reflect=false)=>{
   const name=pool[Math.floor(rand(key+11)*pool.length)];
   const isReed=name==='reed'||name==='cattail'||name.startsWith('wet-hero');
   const isMass=name==='wet-hummock';
   const e=(isReed||isMass)?ecologyAt(z):null;
   const wet=e?biomeWeight(e,'wetland'):1;
   const height=isReed?reedGrowth(wet):isMass?Math.pow(clamp((wet-.095)/.905,0,1),.63):1;
   if(height<=0||contrast<.035)return null;
   // Keep the world-space root fixed; scale blades from their own base.
   // Their last low silhouettes lose contrast before the neighboring reach.
   const wide=.49+.51*height;
   const o={layer:'plant',floraV2:true,name:'flora-v2-'+name,side,x:banks(z)[side]+sign*inset,
     z,w:w*wide,id:key,aspect:tall*height/wide,contrast:contrast*smooth(height/(isReed?.28:.21)),
     reflect:reflect&&name!=='fern',ecoHeight:height,
     flip:rand(key+14)<.5?-1:1,angle:(rand(key+15)-.5)*.115};
   all.push(o);return o;
  };""")
replace_once("""   const e=ecologyAt(z),zone=(rand(key+2)<e.mix?e.to:e.from).name;
   const wet=zone==='wetland',dry=zone==='shoal';
   const w=(wet?375:dry?337:286)*(1+rand(key+5)*(wet?.20:.21));
   const species=wet?(rand(key+12)<.5?'wet-hero-a':'wet-hero-b'):dry?(rand(key+12)<.5?'shoal-hero-a':'shoal-hero-b'):'meadow-hero';
   const tall=wet?1.20:dry?1.13:.94;
   add(z,w*(wet?.303:dry?.345:.366)+rand(key+16)*7,w,[species],key,tall,.99,wet);
   const hero=all[all.length-1];hero.hero=true;hero.flip=side?-1:1;
   if(wet){
    const mound=z+13+22*rand(key+21),mw=251+59*rand(key+23);
    add(mound,219+42*rand(key+25),mw,['wet-hummock'],key+20,.94,.99);
    all[all.length-1].backMass=true;
   }""", """   const e=ecologyAt(z),wet=biomeWeight(e,'wetland');
   const next=e.from.name==='wetland'?e.to.name:e.from.name;
   function placeHero(zone,at,k,weight=1){
    const damp=zone==='wetland',dry=zone==='shoal';
    const w=(damp?375:dry?337:286)*(1+rand(k+5)*(damp?.20:.21))*(damp?1:(.73+.27*weight));
    const species=damp?(rand(k+12)<.5?'wet-hero-a':'wet-hero-b'):dry?(rand(k+12)<.5?'shoal-hero-a':'shoal-hero-b'):'meadow-hero';
    const tall=damp?1.20:dry?1.13:.94;
    const o=add(at,w*(damp?.303:dry?.345:.366)+rand(k+16)*7,w,[species],k,tall,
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
   }else placeHero((rand(key+2)<e.mix?e.to:e.from).name,z,key);""")
replace_once("""   add(z,inset+(mass?42:0),w,mass?['wet-hummock']:j<3?p.mid:p.outer,key,p.tall*(.75+.21*rand(key+8)),mass?.99:.87+.07*rand(key+9));
   if(mass)all[all.length-1].backMass=true;""","""   const o=add(z,inset+(mass?42:0),w,mass?['wet-hummock']:j<3?p.mid:p.outer,key,p.tall*(.75+.21*rand(key+8)),mass?.99:.87+.07*rand(key+9));
   if(o&&mass)o.backMass=true;""")
replace_once("""   add(z,375+j*170+rand(key+6)*128,w,wet?['wet-hummock']:p.outer,key,.70+.20*rand(key+7),wet?.96:.83);
   all[all.length-1].backMass=true;""","""   const o=add(z,375+j*170+rand(key+6)*128,w,wet?['wet-hummock']:p.outer,key,.70+.20*rand(key+7),wet?.96:.83);
   if(o)o.backMass=true;""")
Path(sys.argv[2]).write_text(s)
