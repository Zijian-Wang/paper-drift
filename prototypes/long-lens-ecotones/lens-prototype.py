"""Optional fallback, not released. Read/write standalone HTML."""
from pathlib import Path
import re, sys
p=Path(__file__).resolve().parent
src,dst=map(Path,sys.argv[1:3])
s=src.read_text()
mult=float(sys.argv[3]) if len(sys.argv)>3 else 2.35
assert 1.35<=mult<=4.5
old='const W=765, BASE_H=510, CX=398, BOAT_Y=350, horizon=-285, lens=550,CAMERA_HEIGHT=BOAT_Y-horizon;'
new=f'''const W=765, BASE_H=510, CX=398, BOAT_Y=350;
// Keep size and scale derivative at the boat, lengthen the lens and stand
// off proportionally. River survey and original set dressing stay in world space.
const oldHorizon=-285,oldLens=550,oldCameraHeight=BOAT_Y-oldHorizon;
const focalMultiplier={mult:g},lens=oldLens*focalMultiplier,CAMERA_HEIGHT=oldCameraHeight*focalMultiplier,horizon=BOAT_Y-CAMERA_HEIGHT;'''
assert s.count(old)==1
s=s.replace(old,new)
lower=s.index('// Keep the existing calibrated view exactly.')
upper=s.index('// Artist\'s layout',lower)
s=s[:lower]+'''// Screen projection is the inverse of a single pinhole camera in the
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
function screenY(z){
 return UP+(z>projectionFar?projectionTop+(projectionFar-z)/farSlope:
        z<projectionNear?projectionBottom+(projectionNear-z)/nearSlope:horizon+CAMERA_HEIGHT*lens/(lens+z));
}
function scaleAt(y){return clamp((y-UP-horizon)/CAMERA_HEIGHT,.42,1.70);}
''' +s[upper:]
s=s.replace('z:depthAt(y),l:(l-CX)/scaleAt(y),r:(r-CX)/scaleAt(y)','z:legacyDepthAt(y),l:(l-CX)/legacyScale(y),r:(r-CX)/legacyScale(y)')
s=s.replace('const z=depthAt(y);return {x:(x-CX)/scaleAt(y),z};','const z=legacyDepthAt(y);return {x:(x-CX)/legacyScale(y),z};')
s=s.replace('const p=fromScreen(x,y),k=scaleAt(y),b=banks(p.z);','const p=fromScreen(x,y),k=legacyScale(y),b=banks(p.z);')
s=s.replace('if(z<depthAt(UP-16)&&z>depthAt(UP+BASE_H+9))continue;', 'if(z<legacyDepthAt(-16)&&z>legacyDepthAt(BASE_H+9))continue;')
dst.parent.mkdir(parents=True,exist_ok=True)
dst.write_text(s)
