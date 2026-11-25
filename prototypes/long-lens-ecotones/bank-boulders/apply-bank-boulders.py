"""Apply follow-up bank-boulder layer to the integrated Canvas candidate."""
from pathlib import Path
import sys
here=Path(__file__).resolve().parent
src=Path(sys.argv[1]);dest=Path(sys.argv[2]);s=src.read_text()
def one(a,b):
    global s
    if s.count(a)!=1: raise SystemExit(f'Unexpected anchor count {s.count(a)}: {a}')
    s=s.replace(a,b,1)
def replace_between(a,b,p):
    global s
    start=s.index(a);finish=s.index(b,start)
    s=s[:start]+p.read_text()+s[finish:]
replace_between('const landmarkRocks=','const rockPalette=',here/'placement.js')
replace_between('function drawOutcrop(rock,w){','const seasons=',here/'paint.js')
one("boatShadow();wake();hullWater(flow,w);for(const a of all)if(a.layer==='outcrop')drawOutcrop(a,w);",
    "boatShadow();wake();hullWater(flow,w);for(const a of all)if(a.layer==='outcrop')drawBankRockWater(a,w);")
one(" for(const a of all)if(a.layer==='plant')bankSprite(a,w);"," for(const a of all)if(a.layer==='outcrop')drawBankRockBody(a,w);\n for(const a of all)if(a.layer==='plant')bankSprite(a,w);")
one(" const side=previous?.id===rock.id?previous.side:Math.abs(nx)>.025?Math.sign(nx):",
    " const side=rock.bankSide?-rock.bankSide:previous?.id===rock.id?previous.side:Math.abs(nx)>.025?Math.sign(nx):")
one("outcropsBetween(oldZ-90,s.s+90)","outcropsBetween(oldZ-140,s.s+140)")
# Near shore can still show big softened forms. Make those farther out in
# the water smaller, particularly in the shallows, so they read as gravel.
one("""   const x=mix(b[side],b[1-side],f),w=(n==='shoal'?38:42)+rand(key+4)**1.85*(n==='shoal'?112:46);""",
"""   const x=mix(b[side],b[1-side],f);
   const w=((n==='shoal'?31:43)+rand(key+4)**1.85*(n==='shoal'?90:48))*(1-.56*smooth((f-.17)/.24));""")
one("w:25+rand(key+12)**2*58,angle:", "w:(21+rand(key+12)**2*50)*(1-.40*smooth((f-.17)/.24)),angle:")
dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(s)
