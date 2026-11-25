function outcropPose(rock){
 const p=point(rock.x,rock.z),near=screenY(rock.z-rock.rz-game.s);
 return {p,near,halfW:rock.rx*p.k,halfD:Math.max(.7,(near-screenY(rock.z+rock.rz-game.s))*.5)};
}
function drawBankRockWater(rock,w){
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
 const sign=-rock.bankSide;
 for(let j=0;j<3;j++){
  const spread=(5+j*10+t*4)*p.k,rw=halfW+spread,rh=halfD+spread*.50;
  g.lineWidth=Math.max(.58,(j?1.08:1.90)*p.k);
  g.strokeStyle='rgba(248,246,215,'+((j===0?.83:j===1?.56:.27)*(1-w.cover*.35))+')';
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
function drawBankRockBody(rock,w){
 const {p,near,halfW,halfD}=outcropPose(rock),im=images[rock.name];
 // Body optical width is tied to the solver's world footprint, not a
 // separate decorative multiplier. Only the visible height differs.
 const width=2.09*halfW,height=width*im.height/im.width*(rock.name.endsWith('-1')?.95:1.15);
 if(p.x+width<0||p.x-width>W||near<0||p.y-height>H)return;
 g.save();g.translate(p.x,p.y);
 g.globalAlpha=.48*(1-w.cover*.48);
 g.drawImage(images['bed-shadow-flat'],-halfW*.97,-halfD*.44,2.30*halfW,2.16*halfD);
 g.globalAlpha=1;
 g.drawImage(im,-width*.5,near-p.y-height*.96,width,height);
 g.restore();
}
