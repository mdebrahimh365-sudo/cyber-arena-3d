'use strict';
const T=THREE,V=T.Vector3,$=i=>document.getElementById(i),R2=Math.random,lp=(a,b,k)=>a+(b-a)*k;
let seed=1,run=0,over=0,now=0,ads=0,fireH=0,jx=0,jy=0,fc=0,sendT=0,near=null,cd=3.6,mt,me='solo',host=0,peer,cn=[];
const rnd=()=>(seed=seed*16807%2147483647)/2147483647,K={};
const rd=new T.WebGLRenderer({canvas:$('c'),antialias:false,powerPreference:'high-performance'});
rd.setPixelRatio(Math.min(devicePixelRatio,1.25));rd.shadowMap.enabled=true;rd.shadowMap.type=T.PCFSoftShadowMap;
const sc=new T.Scene(),cam=new T.PerspectiveCamera(70,1,.1,600);sc.fog=new T.Fog(0xcfe8ff,110,360);
function rs(){rd.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}addEventListener('resize',rs);rs();

const W=[{n:'PISTOL',d:15,r:.35,m:12,s:.012,p:1,v:70,c:0x999999,l:.6},{n:'AK-47',d:22,r:.1,m:30,s:.03,p:1,v:140,c:0xcc7a22,l:1},{n:'SHOTGUN',d:11,r:.85,m:6,s:.1,p:8,v:40,c:0xbb2222,l:.9},{n:'SNIPER',d:90,r:1.3,m:5,s:.003,p:1,v:300,c:0x7a3fa0,l:1.4}];
const IT=[['AK-47',0xff9a1f,1],['SHOTGUN',0xff3b3b,2],['SNIPER',0xb06cff,3],['AMMO',0xffe14a,'a'],['ARMOR',0x4aa8ff,'r'],['MEDKIT',0x4aff7a,'m']];
const B=[[-90,-60],[-20,-95],[60,-70],[95,10],[50,80],[-30,70],[-95,30],[10,-5]];
const cols=[],blds=B.map(([x,z])=>({x,z})),items=[],bots=[],rem={},trs=[];
const RAD=[130,90,58,32,14,3],Z={x:0,z:0,r:130,i:0,t:0,shr:0,ox:0,oz:0,or:130,nx:0,nz:0,nr:90,done:0};
let P,pl,model,chute,zoneM,planeM,dl,dome,mc;

// ---------- audio ----------
let AC,NB,WG;
function ac(){if(!AC){AC=new(window.AudioContext||window.webkitAudioContext)();NB=AC.createBuffer(1,AC.sampleRate,AC.sampleRate);const d=NB.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=R2()*2-1;
 const s=AC.createBufferSource();s.buffer=NB;s.loop=true;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=500;WG=AC.createGain();WG.gain.value=0;s.connect(f);f.connect(WG);WG.connect(AC.destination);s.start()}return AC}
function nz(d,f,g){const a=ac(),t=a.currentTime,s=a.createBufferSource(),fl=a.createBiquadFilter(),v=a.createGain();s.buffer=NB;fl.type='lowpass';fl.frequency.value=f;v.gain.setValueAtTime(g,t);v.gain.exponentialRampToValueAtTime(.001,t+d);s.connect(fl);fl.connect(v);v.connect(a.destination);s.start(t);s.stop(t+d)}
function tn(f,f2,d,g,ty){const a=ac(),t=a.currentTime,o=a.createOscillator(),v=a.createGain();o.type=ty||'sine';o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f2,t+d);v.gain.setValueAtTime(g,t);v.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(v);v.connect(a.destination);o.start(t);o.stop(t+d)}
function snd(k,v=1){if(!AC||v<.04)return;if(k==='r'){tn(900,400,.05,.15,'square');setTimeout(()=>tn(500,900,.05,.15,'square'),700)}else if(k==='h')tn(1800,1200,.08,.25);else if(k==='f')nz(.06,350,.3);else{const q=[[.1,2500,.5,300],[.12,1800,.9,160],[.35,900,1.1,80],[.55,700,1.3,60]][k];nz(q[0],q[1],q[2]*v);tn(q[3],30,q[0]*1.2,.6*v)}}

// ---------- helpers ----------
const M=(c,o)=>new T.MeshStandardMaterial(Object.assign({color:c,roughness:.9},o||{}));
function H(x,z){let m=1;for(const b of blds)m=Math.min(m,Math.max(0,(Math.hypot(x-b.x,z-b.z)-14)/12));
 return(Math.sin(x*.035)*Math.cos(z*.03)*2.2+Math.sin(x*.09+z*.07)*.6)*m-Math.max(0,Math.hypot(x,z)-125)*.25}
function sd(px,pz,ax,az,bx,bz){const dx=bx-ax,dz=bz-az,k=Math.max(0,Math.min(1,((px-ax)*dx+(pz-az)*dz)/(dx*dx+dz*dz)));return Math.hypot(px-ax-dx*k,pz-az-dz*k)}
const addCol=(a,b,c,d)=>cols.push([a,b,c,d]);
function box(x,y,z,w,h,d,m,cast){const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=cast!==0;o.receiveShadow=true;sc.add(o);return o}
const wm=M(0xd8c9a8),rm=M(0x8a3b2e),fm=M(0x6b5b45),gm=M(0x9fd8ff,{transparent:true,opacity:.35,roughness:.1});
function wall(x,z,len,hz,ops){let p=0;
 const S=(a,b,y0,y1,c)=>{const l=b-a;if(l<.02)return;const cx=hz?x+a+l/2:x,cz=hz?z:z+a+l/2,w=hz?l:.3,d=hz?.3:l;box(cx,(y0+y1)/2,cz,w,y1-y0,d,wm);if(c)addCol(cx-w/2,cz-d/2,cx+w/2,cz+d/2)};
 for(const[s,w,y0,y1]of ops){S(p,s,0,3,1);if(y0>0){S(s,s+w,0,y0,0);box(hz?x+s+w/2:x,(y0+y1)/2,hz?z:z+s+w/2,hz?w:.1,y1-y0,hz?.1:w,gm,0);hz?addCol(x+s,z-.15,x+s+w,z+.15):addCol(x-.15,z+s,x+.15,z+s+w)}S(s,s+w,y1,3,0);p=s+w}
 S(p,len,0,3,1)}
function house(cx,cz){const w=12,d=9,x0=cx-6,z0=cz-4.5;box(cx,.03,cz,w,.06,d,fm,0);
 wall(x0,z0,w,1,[[1.5,2,1,2.2],[5,2,0,2.4],[8.5,2,1,2.2]]);wall(x0,z0+d,w,1,[[2,2,1,2.2],[8,2,1,2.2]]);
 wall(x0,z0,d,0,[[3.5,2,1,2.2]]);wall(x0+w,z0,d,0,[[2,1.6,0,2.4],[6,2,1,2.2]]);wall(x0+6,z0,d,0,[[3.2,1.8,0,2.4]]);
 box(cx,3.15,cz,w+1,.3,d+1,rm)}
const D=new T.Object3D();
function inst(m,i,x,y,z,sx,sy,sz){D.position.set(x,y,z);D.scale.set(sx,sy,sz);D.updateMatrix();m.setMatrixAt(i,D.matrix)}
function rayWall(ox,oz,dx,dz,max){let best=max;for(const c of cols){let t0=0,t1=best,ok=1;
 for(let k=0;k<2;k++){const o=k?oz:ox,d=k?dz:dx,lo=k?c[1]:c[0],hi=k?c[3]:c[2];
  if(Math.abs(d)<1e-6){if(o<lo||o>hi){ok=0;break}}else{let a=(lo-o)/d,b=(hi-o)/d;if(a>b){const q=a;a=b;b=q}t0=Math.max(t0,a);t1=Math.min(t1,b)}}
 if(ok&&t1>=t0&&t0<best)best=t0}return best}
function col(o,r){for(const c of cols){const cx=Math.max(c[0],Math.min(o.x,c[2])),cz=Math.max(c[1],Math.min(o.z,c[3])),dx=o.x-cx,dz=o.z-cz,d=dx*dx+dz*dz;
 if(d<r*r){if(d>1e-8){const l=Math.sqrt(d),k=(r-l)/l;o.x+=dx*k;o.z+=dz*k}else o.x+=r}}}
function hitc(o,r){return cols.some(c=>o.x>c[0]-r&&o.x<c[2]+r&&o.z>c[1]-r&&o.z<c[3]+r)}
function clampI(o){const r=Math.hypot(o.x,o.z);if(r>132){o.x*=132/r;o.z*=132/r}}
function los(a,e){const ox=a.x,oy=a.y+1.4,oz=a.z,v=new V(e.x-ox,e.y+1.2-oy,e.z-oz),l=v.length();v.divideScalar(l);return rayWall(ox,oz,v.x,v.z,l)>=l}

function soldier(c){const g=new T.Group(),cm=M(c),dk=M(0x2e3326),sk=M(0xe0b08c),vs=M(0x4a5a3a);
 const pt=(w,h,d,mt,x,y,z,p)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),mt);o.position.set(x,y,z);o.castShadow=true;(p||g).add(o);return o};
 pt(.5,.6,.3,cm,0,1.2,0);pt(.56,.42,.36,vs,0,1.27,0);pt(.26,.26,.26,sk,0,1.68,0);pt(.36,.16,.36,dk,0,1.84,0);
 const mk=(x,y)=>{const p=new T.Group();p.position.set(x,y,0);g.add(p);return p};
 g.l1=mk(-.14,.9);g.l2=mk(.14,.9);const a1=mk(-.34,1.45),a2=mk(.34,1.45);
 pt(.2,.9,.22,dk,0,-.45,0,g.l1);pt(.2,.9,.22,dk,0,-.45,0,g.l2);pt(.14,.6,.14,cm,0,-.3,0,a1);pt(.14,.6,.14,cm,0,-.3,0,a2);
 a1.rotation.x=a2.rotation.x=-1.3;
 g.gun=new T.Group();g.gun.position.set(.12,1.25,.45);g.gm=M(0x333333);const gb=new T.Mesh(new T.BoxGeometry(.1,.14,.8),g.gm);gb.castShadow=true;g.gun.add(gb);g.add(g.gun);
 g.rotation.order='YXZ';return g}
const setW=(g,w)=>{g.gun.scale.z=W[w].l;g.gm.color.set(W[w].c)};
const wlk=(g,mv,t)=>{const a=mv?Math.sin(t*10)*.8:0;g.l1.rotation.x=a;g.l2.rotation.x=-a};

function mkItem(x,z,k){const[n,c,v]=IT[k],g=new T.Group(),b=new T.Mesh(new T.BoxGeometry(k<3?.9:.5,.3,.3),new T.MeshBasicMaterial({color:c})),
 bm=new T.Mesh(new T.CylinderGeometry(.15,.15,3.4,6),new T.MeshBasicMaterial({color:c,transparent:true,opacity:.35,depthWrite:false}));
 bm.position.y=1.4;g.add(b,bm);g.position.set(x,H(x,z)+.8,z);sc.add(g);items.push({g,x,z,n,v,i:items.length})}

// ---------- world ----------
function build(){
 sc.add(new T.HemisphereLight(0xbfe0ff,0x5a7a3a,.85));
 dl=new T.DirectionalLight(0xfff0d0,1.1);dl.castShadow=true;dl.shadow.mapSize.set(1024,1024);const sh=dl.shadow.camera;sh.left=sh.bottom=-45;sh.right=sh.top=45;sh.near=10;sh.far=260;dl.shadow.bias=-.0006;sc.add(dl,dl.target);
 const sk=document.createElement('canvas');sk.width=2;sk.height=256;const sg=sk.getContext('2d'),gr=sg.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#2f7fe0');gr.addColorStop(.5,'#8cc4f5');gr.addColorStop(1,'#d9eeff');sg.fillStyle=gr;sg.fillRect(0,0,2,256);
 dome=new T.Mesh(new T.SphereGeometry(500,16,10),new T.MeshBasicMaterial({map:new T.CanvasTexture(sk),side:T.BackSide,fog:false,depthWrite:false}));
 const sun=new T.Mesh(new T.SphereGeometry(18,12,8),new T.MeshBasicMaterial({color:0xfff2b0,fog:false}));sun.position.set(250,330,150);dome.add(sun);sc.add(dome);
 blds.forEach(b=>house(b.x,b.z));
 const tc=document.createElement('canvas');tc.width=tc.height=64;const tx2=tc.getContext('2d');tx2.fillStyle='#e8e8e8';tx2.fillRect(0,0,64,64);
 for(let i=0;i<400;i++){tx2.fillStyle='rgba(60,'+(90+R2()*70|0)+',20,.25)';tx2.fillRect(R2()*64,R2()*64,2,2)}
 const tex=new T.CanvasTexture(tc);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(60,60);
 const g=new T.PlaneGeometry(300,300,100,100);g.rotateX(-Math.PI/2);const pa=g.attributes.position,cl=new Float32Array(pa.count*3);
 for(let i=0;i<pa.count;i++){const x=pa.getX(i),z=pa.getZ(i);pa.setY(i,H(x,z));let dm=99;
  for(let j=0;j<B.length;j++){const a=B[j],b=B[(j+1)%B.length];dm=Math.min(dm,sd(x,z,a[0],a[1],b[0],b[1]))}
  const t=Math.max(0,Math.min(1,(4-dm)/2)),n=R2()*.08;cl[i*3]=lp(.3+n,.58,t);cl[i*3+1]=lp(.55+n,.45,t);cl[i*3+2]=lp(.2,.3,t)}
 g.setAttribute('color',new T.BufferAttribute(cl,3));g.computeVertexNormals();
 const terr=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,map:tex,roughness:1}));terr.receiveShadow=true;sc.add(terr);
 const wt=new T.Mesh(new T.PlaneGeometry(900,900).rotateX(-Math.PI/2),M(0x2a7fd0,{roughness:.3}));wt.position.y=-2.5;sc.add(wt);
 const trunk=new T.InstancedMesh(new T.CylinderGeometry(.22,.3,2.5,5),M(0x6b4a2a),120),pine=new T.InstancedMesh(new T.ConeGeometry(1.8,5.5,6),M(0x2f6b2f),120),ball=new T.InstancedMesh(new T.IcosahedronGeometry(2.1,0),M(0x4a8f3a),120);
 let nt=0,np=0,nb=0;
 for(let i=0;i<120;i++){const a=rnd()*6.283,r=Math.sqrt(rnd())*122,x=Math.cos(a)*r,z=Math.sin(a)*r,tp=rnd()<.55,s=.8+rnd()*.6;
  if(blds.some(b=>Math.hypot(x-b.x,z-b.z)<15))continue;const y=H(x,z);inst(trunk,nt++,x,y+1.25*s,z,s,s,s);
  if(tp)inst(pine,np++,x,y+4.2*s,z,s,s,s);else inst(ball,nb++,x,y+3.8*s,z,s,s,s);addCol(x-.4,z-.4,x+.4,z+.4)}
 trunk.count=nt;pine.count=np;ball.count=nb;
 const rocks=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),M(0x8a8a86),28);
 for(let i=0;i<28;i++){const a=rnd()*6.283,r=Math.sqrt(rnd())*120,x=Math.cos(a)*r,z=Math.sin(a)*r,sx=1+rnd()*1.2,sy=.6+rnd()*.6;inst(rocks,i,x,H(x,z)+.2,z,sx,sy,sx);addCol(x-sx*.8,z-sx*.8,x+sx*.8,z+sx*.8)}
 for(const m of[trunk,pine,ball,rocks]){m.frustumCulled=false;m.castShadow=true;m.receiveShadow=true;sc.add(m)}
 for(const b of blds)for(let j=0;j<5;j++){let x,z;if(j<3){x=b.x-5+rnd()*10;z=b.z-3.5+rnd()*7;if(Math.abs(x-b.x)<.9)x+=1.4}else{const a=rnd()*6.283;x=b.x+Math.cos(a)*11;z=b.z+Math.sin(a)*9}
  mkItem(x,z,rnd()<.45?(rnd()*3|0):3+(rnd()*3|0))}
 zoneM=new T.Mesh(new T.CylinderGeometry(1,1,150,48,1,true),new T.MeshBasicMaterial({color:0x3399ff,transparent:true,opacity:.22,side:T.DoubleSide,depthWrite:false,fog:false}));sc.add(zoneM);
 planeM=new T.Group();const pm=M(0xe8e8e8);[[14,2,2,0,0,0],[2,.3,18,0,0,0],[1.5,3,.3,-6,1.5,0],[4,.3,6,-6.5,1,0]].forEach(a=>{const o=new T.Mesh(new T.BoxGeometry(a[0],a[1],a[2]),pm);o.position.set(a[3],a[4],a[5]);planeM.add(o)});sc.add(planeM);
 chute=new T.Mesh(new T.SphereGeometry(2.4,10,6,0,6.283,0,1.57),new T.MeshStandardMaterial({color:0xff7a1a,side:T.DoubleSide}));chute.visible=false;sc.add(chute);
 pl={x:-190,y:110,z:(rnd()-.5)*120};model=soldier(0x2a8f4a);sc.add(model);setW(model,0);
 P={x:pl.x,y:pl.y,z:pl.z,vy:0,yaw:Math.PI/2,pit:.15,hp:100,ar:0,st:'p',al:1,cr:0,og:0,t:0,rl:0,cw:0,own:[0],mg:[12,0,0,0],res:48,med:0,k:0,ft:0,fired:-1,by:null,mv:0};
 for(let i=0;i<11;i++){let o;do{o={x:(R2()-.5)*230,z:(R2()-.5)*230}}while(Math.hypot(o.x,o.z)>120||hitc(o,2));
  const m=soldier(0x8a2a2a+((R2()*60|0)<<8)),w=R2()<.5?1:R2()<.5?2:3;setW(m,w);sc.add(m);
  bots.push({b:1,m,x:o.x,z:o.z,y:H(o.x,o.z),yaw:R2()*6,hp:100,al:1,w,t:0,cd:1+R2()*2,wp:null,tg:null,ls:-9,sd:R2()<.5?1:-1,fl:R2()*9})}
 mc=$('map').getContext('2d')}

// ---------- combat ----------
const trM=new T.LineBasicMaterial({color:0xffee88});
function tracer(a,b){const l=new T.Line(new T.BufferGeometry().setFromPoints([a,b]),trM);sc.add(l);trs.push([l,.07])}
function msg(t){const e=$('msg');e.textContent=t;e.style.opacity=1;clearTimeout(mt);mt=setTimeout(()=>e.style.opacity=0,2200)}
function hitm(){const e=$('hm');e.style.opacity=1;setTimeout(()=>e.style.opacity=0,120);snd('h')}
const alive=()=>(P.al?1:0)+bots.filter(b=>b.al).length+Object.values(rem).filter(r=>r.al).length;
function end(w){if(over)return;over=1;$('et').textContent=w?'WINNER WINNER! BOOYAH!':'You were eliminated';$('ek').textContent='Kills: '+P.k+'  |  Rank: #'+(w?1:alive()+1);$('end').hidden=false}
function hurt(d,by,q){if(!P.al||P.st!='g')return;if(!q){if(P.ar>0){const a=Math.min(P.ar,d*.5);P.ar-=a;d-=a}$('dm').style.opacity=.9;setTimeout(()=>$('dm').style.opacity=0,160)}
 P.hp-=d;P.by=by;if(P.hp<=0){P.hp=0;P.al=0;net({t:'d',i:me,by:P.by});setTimeout(()=>end(0),1000)}}
function bhurt(b,d,by){if(!b.al)return;b.hp-=d;if(b.hp<=0){b.al=0;b.m.visible=false;if(by===P){P.k++;msg('ELIMINATED +1')}}else if(by&&by!==b)b.tg=by}
const targets=()=>bots.filter(b=>b.al).concat(Object.values(rem).filter(r=>r.al));
function shoot(){const w=W[P.cw];if(P.t>0||P.rl>0||!P.al||P.st!='g')return;if(P.mg[P.cw]<=0){reload();return}
 P.t=w.r;P.mg[P.cw]--;snd(P.cw);P.fired=P.cw;P.pit+=.012;
 const dv=new V();cam.getWorldDirection(dv);const o=cam.position.clone().addScaledVector(dv,cd),mz=new V(P.x+Math.sin(P.yaw)*.9,P.y+1.3,P.z+Math.cos(P.yaw)*.9),tg=targets();
 for(let i=0;i<w.p;i++){const s=w.s*(ads?.4:1)*(P.cr?.7:1),d=dv.clone();d.x+=(R2()-.5)*s;d.y+=(R2()-.5)*s;d.z+=(R2()-.5)*s;d.normalize();
  let bt=rayWall(o.x,o.z,d.x,d.z,w.v),best=null;
  for(const e of tg){const v=new V(e.x-o.x,e.y+1.1-o.y,e.z-o.z),t=v.dot(d);if(t>0&&t<bt&&v.lengthSq()-t*t<.4){bt=t;best=e}}
  tracer(mz,o.clone().addScaledVector(d,Math.min(bt,w.v)));
  if(best){const dm=Math.round(w.d*(1-.6*bt/w.v));hitm();if(best.b)bhurt(best,dm,P);else net({t:'h',to:best.id,d:dm,from:me})}}}
function reload(){const w=W[P.cw];if(P.rl>0||P.mg[P.cw]>=w.m||P.res<=0||P.st!='g')return;P.rl=1.4;snd('r')}
function med(){if(P.med>0&&P.hp<100&&P.st=='g'){P.med--;P.hp=Math.min(100,P.hp+50);msg('+50 HP')}}
function openChute(){P.st='c';chute.visible=true;msg('PARACHUTE OPEN')}
function land(){P.st='g';P.vy=0;chute.visible=false;msg('LANDED - FIND LOOT!')}
function jump(){if(P.st=='p'){P.st='f';P.vy=0;msg('FREE FALL - CHUTE OPENS AT 75m')}else if(P.st=='f')openChute();else if(P.st=='g'&&P.og)P.vy=6.5}
function loot(){if(near)pickIt(near.i)}
function pickIt(i,r){const it=items[i];if(!it||it.tk)return;it.tk=1;sc.remove(it.g);if(r)return;net({t:'pk',i});const v=it.v;
 if(v>0){if(P.own.includes(v))P.res+=20;else{P.own.push(v);P.cw=v;P.rl=0;P.mg[v]=W[v].m;setW(model,v)}}else if(v=='a')P.res+=30;else if(v=='r')P.ar=Math.min(100,P.ar+50);else P.med++;msg('+ '+it.n)}
function bshoot(b,e,d){const w=W[b.w];b.cd=w.r*1.5+.3+R2()*.4;b.ls=now;snd(b.w,1-Math.hypot(b.x-P.x,b.z-P.z)/90);
 const h=R2()<Math.max(.1,.55-d/120)*(e===P&&P.cr?.7:1),j=h?0:(R2()-.5)*2;tracer(new V(b.x,b.y+1.3,b.z),new V(e.x+j,e.y+1.1,e.z+j));
 if(h){const dm=w.d*(b.w==3?.6:.45)*(b.w==2?1.2:1);e===P?hurt(dm,'bot'):bhurt(e,dm,b)}}
function bAI(b,dt){if(!b.al)return;b.t-=dt;b.cd-=dt;b.y=H(b.x,b.z);const out=Math.hypot(b.x-Z.x,b.z-Z.z)>Z.r;if(out)bhurt(b,(1+Z.i*1.8)*dt,null);
 if(b.t<=0){b.t=.4+R2()*.3;b.tg=null;let bd=55;const cs=bots.filter(o=>o!==b&&o.al);if(P.al&&P.st=='g')cs.push(P);
  for(const e of cs){const d=Math.hypot(e.x-b.x,e.z-b.z);if(d<bd&&los(b,e)){bd=d;b.tg=e}}
  if(!b.tg&&(!b.wp||out||Math.hypot(b.wp.x-b.x,b.wp.z-b.z)<3)){const a=R2()*6.283,r=R2()*Z.r*.8;b.wp={x:Z.x+Math.cos(a)*r,z:Z.z+Math.sin(a)*r}}}
 let vx=0,vz=0;
 if(b.tg&&b.tg.al&&(b.tg!==P||P.st=='g')){const e=b.tg,dx=e.x-b.x,dz=e.z-b.z,d=Math.hypot(dx,dz);b.yaw=Math.atan2(dx,dz);const pf=b.w==2?10:b.w==3?40:22,k=d>pf+5?1:d<pf-6?-1:0;
  vx=Math.sin(b.yaw)*k+Math.cos(b.yaw)*b.sd*.6;vz=Math.cos(b.yaw)*k-Math.sin(b.yaw)*b.sd*.6;if(b.cd<=0&&d<W[b.w].v*.8)bshoot(b,e,d)}
 else if(b.wp){const dx=b.wp.x-b.x,dz=b.wp.z-b.z,d=Math.hypot(dx,dz)||1;vx=dx/d;vz=dz/d;b.yaw=Math.atan2(vx,vz)}
 b.x+=vx*2.8*dt;b.z+=vz*2.8*dt;col(b,.4);clampI(b);b.m.position.set(b.x,b.y,b.z);b.m.rotation.y=b.yaw;wlk(b.m,vx||vz,now+b.fl)}

// ---------- zone / player / camera ----------
function zoneU(dt){if(!Z.done){Z.t+=dt;
  if(!Z.shr){if(Z.t>=(Z.i?30:70)){Z.shr=1;Z.t=0;Z.or=Z.r;Z.ox=Z.x;Z.oz=Z.z;Z.nr=RAD[Z.i+1];const a=rnd()*6.283,d=rnd()*(Z.r-Z.nr)*.8;Z.nx=Z.x+Math.cos(a)*d;Z.nz=Z.z+Math.sin(a)*d;msg('ZONE IS CLOSING!')}}
  else{const k=Math.min(1,Z.t/25);Z.r=lp(Z.or,Z.nr,k);Z.x=lp(Z.ox,Z.nx,k);Z.z=lp(Z.oz,Z.nz,k);if(k>=1){Z.shr=0;Z.t=0;Z.i++;if(Z.i>=RAD.length-1)Z.done=1}}}
 zoneM.position.set(Z.x,30,Z.z);zoneM.scale.set(Z.r,1,Z.r)}
function pUp(dt){const sy=Math.sin(P.yaw),cy=Math.cos(P.yaw);P.t-=dt;
 if(P.rl>0){P.rl-=dt;if(P.rl<=0){const w=W[P.cw],n=Math.min(w.m-P.mg[P.cw],P.res);P.mg[P.cw]+=n;P.res-=n}}
 if(P.st=='p'){P.x=pl.x;P.y=pl.y;P.z=pl.z;if(pl.x>185)jump();return}
 let ax=jx+(K.d?1:0)-(K.a?1:0),ay=jy+(K.w?1:0)-(K.s?1:0);const l=Math.hypot(ax,ay);if(l>1){ax/=l;ay/=l}
 const g=H(P.x,P.z),air=P.st!='g',sp=P.st=='f'?16:air?11:P.cr?2.6:ads?3.4:6.3;
 P.x+=(sy*ay-cy*ax)*sp*dt+(air?sy*5*dt:0);P.z+=(cy*ay+sy*ax)*sp*dt+(air?cy*5*dt:0);
 if(!air){P.vy-=18*dt;P.y+=P.vy*dt;P.og=P.y<=g+.02;if(P.y<=g){P.y=g;P.vy=0}col(P,.4);
  if(l>.2&&P.og){P.ft-=dt;if(P.ft<=0){P.ft=P.cr?.65:.36;snd('f')}}if(fireH||K.x)shoot()}
 else{if(P.st=='f'){P.vy=Math.max(-42,P.vy-25*dt);if(P.y<75)openChute()}else P.vy+=(-6-P.vy)*Math.min(1,dt*3);P.y+=P.vy*dt;if(P.y<=g)land()}
 clampI(P);P.mv=l>.2&&!air}
function camU(dt){
 if(P.st=='p'){cam.position.set(pl.x-22,pl.y+8,pl.z-12);cam.lookAt(pl.x,pl.y,pl.z);cd=0}
 else{const sy=Math.sin(P.yaw),cy=Math.cos(P.yaw),sp=Math.sin(P.pit),cp=Math.cos(P.pit),f=new V(sy*cp,sp,cy*cp),sh=ads?.5:.7,
  tg=new V(P.x,P.y+(P.cr?1.2:1.55),P.z),want=ads?1.7:P.st=='g'?3.6:6,o=tg.clone().addScaledVector(f,-want);o.x+=-cy*sh;o.z+=sy*sh;
  const dv=o.sub(tg),len=dv.length();dv.divideScalar(len);cd=Math.max(.5,Math.min(len,rayWall(tg.x,tg.z,dv.x,dv.z,len)-.3));
  cam.position.copy(tg).addScaledVector(dv,cd);const gy=H(cam.position.x,cam.position.z)+.4;if(cam.position.y<gy)cam.position.y=gy;
  cam.lookAt(tg.x+f.x*25,tg.y+f.y*25,tg.z+f.z*25)}
 const tf=ads?(P.cw==3?24:46):70;if(Math.abs(cam.fov-tf)>.1){cam.fov=lp(cam.fov,tf,Math.min(1,dt*10));cam.updateProjectionMatrix()}}

function upd(dt){now+=dt;zoneU(dt);const dps=1+Z.i*1.8;
 pl.x+=22*dt;planeM.position.set(pl.x,pl.y,pl.z);planeM.visible=pl.x<200;
 if(P.al){pUp(dt);if(P.st=='g'&&Math.hypot(P.x-Z.x,P.z-Z.z)>Z.r)hurt(dps*dt,'zone',1)}
 for(const b of bots)bAI(b,dt);
 for(const k in rem){const r=rem[k];if(!r.al)continue;r.x=lp(r.x,r.tx,.25);r.y=lp(r.y,r.ty,.25);r.z=lp(r.z,r.tz,.25);r.m.position.set(r.x,r.y,r.z);r.m.rotation.set(r.s=='f'?1.4:0,r.ry||0,0);wlk(r.m,r.mv,now);if(r.cw!==r.w){r.cw=r.w;setW(r.m,r.w||0)}}
 near=null;let nd=2.8;for(const it of items){if(it.tk)continue;it.g.rotation.y+=dt*2;it.g.children[0].position.y=Math.sin(now*3+it.i)*.15;
  if(P.st=='g'&&P.al){const d=Math.hypot(it.x-P.x,it.z-P.z);if(d<nd){nd=d;near=it}}}
 for(let i=trs.length-1;i>=0;i--){trs[i][1]-=dt;if(trs[i][1]<=0){sc.remove(trs[i][0]);trs[i][0].geometry.dispose();trs.splice(i,1)}}
 model.visible=!!P.al&&P.st!='p';model.position.set(P.x,P.y,P.z);model.rotation.set(P.st=='f'?1.4:0,P.yaw,0);model.scale.y=P.cr?.8:1;wlk(model,P.mv,now);chute.position.set(P.x,P.y+3.2,P.z);
 camU(dt);dome.position.copy(cam.position);dl.position.set(P.x+50,P.y+80,P.z+30);dl.target.position.set(P.x,P.y,P.z);
 if(WG)WG.gain.value=P.st=='f'?.5:P.st=='c'?.2:0;
 sendT-=dt;if(me!='solo'&&sendT<=0){sendT=.1;net({t:'p',i:me,x:P.x,y:P.y,z:P.z,r:P.yaw,m:P.mv?1:0,w:P.cw,s:P.st,f:P.fired});P.fired=-1}
 if(++fc%4==0){hud();drawMap();if(P.al&&!over&&alive()==1)end(1)}}
function hud(){$('hp').style.width=P.hp+'%';$('ar').style.width=P.ar+'%';$('wp').textContent=W[P.cw].n+'  '+P.mg[P.cw]+' / '+P.res+'   MED x'+P.med;
 $('alive').textContent='Alive '+alive();$('kills').textContent='Kills '+P.k;const l=$('loot');l.textContent=near?'PICK '+near.n:'LOOT';l.classList.toggle('on',!!near);$('jump').textContent=P.st=='f'?'CHUTE':'JUMP';
 const out=P.st=='g'&&Math.hypot(P.x-Z.x,P.z-Z.z)>Z.r,s=Math.max(0,Math.ceil((Z.i?30:70)-Z.t)),z=$('zt');
 z.textContent=out?'OUTSIDE ZONE - RUN!':Z.done?'FINAL ZONE':Z.shr?'Zone closing':'Zone shrinks in '+s+'s';z.style.color=out?'#ff6b6b':'#fff'}
function drawMap(){const s=.4,X=x=>60-x*s,Y=z=>60-z*s;mc.fillStyle='#4f8a3f';mc.fillRect(0,0,120,120);
 mc.fillStyle='#8a5a3a';for(const b of blds)mc.fillRect(X(b.x)-2.4,Y(b.z)-1.8,4.8,3.6);
 mc.lineWidth=2;mc.strokeStyle='#fff';mc.beginPath();mc.arc(X(Z.x),Y(Z.z),Z.r*s,0,6.283);mc.stroke();
 if(Z.shr){mc.strokeStyle='#4af';mc.beginPath();mc.arc(X(Z.nx),Y(Z.nz),Z.nr*s,0,6.283);mc.stroke()}
 mc.fillStyle='#f33';for(const b of bots)if(b.al&&now-b.ls<2){mc.beginPath();mc.arc(X(b.x),Y(b.z),2.5,0,6.283);mc.fill()}
 mc.fillStyle='#4f4';for(const k in rem)if(rem[k].al){mc.beginPath();mc.arc(X(rem[k].x),Y(rem[k].z),3,0,6.283);mc.fill()}
 mc.save();mc.translate(X(P.x),Y(P.z));mc.rotate(-P.yaw);mc.fillStyle='#ff0';mc.beginPath();mc.moveTo(0,-6);mc.lineTo(4,4);mc.lineTo(-4,4);mc.fill();mc.restore()}

// ---------- input ----------
const st=$('stick'),kn=$('knob'),lk=$('look');let sid=null,lid=null,lx=0,ly=0;
function jm(e){const r=st.getBoundingClientRect(),R=r.width/2;let dx=e.clientX-r.left-R,dy=e.clientY-r.top-R;const l=Math.hypot(dx,dy),k=l>R?R/l:1;dx*=k;dy*=k;kn.style.transform='translate('+dx+'px,'+dy+'px)';jx=dx/R;jy=-dy/R}
st.onpointerdown=e=>{sid=e.pointerId;st.setPointerCapture(sid);jm(e)};st.onpointermove=e=>{if(e.pointerId===sid)jm(e)};
st.onpointerup=st.onpointercancel=()=>{sid=null;jx=jy=0;kn.style.transform=''};
lk.onpointerdown=e=>{lid=e.pointerId;lx=e.clientX;ly=e.clientY;lk.setPointerCapture(lid)};
lk.onpointermove=e=>{if(e.pointerId!==lid||!run||over)return;const s=ads?.0028:.0055;P.yaw-=(e.clientX-lx)*s;P.pit=Math.max(-1,Math.min(1.2,P.pit-(e.clientY-ly)*s));lx=e.clientX;ly=e.clientY};
lk.onpointerup=lk.onpointercancel=()=>{lid=null};
function bd(id,dn,up){const e=$(id);e.onpointerdown=ev=>{ev.preventDefault();if(run&&!over)dn()};if(up)e.onpointerup=e.onpointercancel=e.onpointerleave=up}
bd('fire',()=>fireH=1,()=>fireH=0);bd('ads',()=>{ads=!ads});bd('jump',jump);bd('crch',()=>{P.cr=!P.cr});bd('rld',reload);bd('med',med);bd('loot',loot);
$('wp').onpointerdown=()=>{if(P&&P.own.length>1){P.cw=P.own[(P.own.indexOf(P.cw)+1)%P.own.length];P.rl=0;setW(model,P.cw)}};
addEventListener('keydown',e=>{const k=e.key.toLowerCase();K[k]=1;if(!run||over)return;if(k==' ')jump();if(k=='r')reload();if(k=='f')loot();if(k=='h')med();if(k=='c')P.cr=!P.cr;if(k=='e')ads=!ads});
addEventListener('keyup',e=>{K[e.key.toLowerCase()]=0});

// ---------- multiplayer ----------
const lm=t=>$('lmsg').textContent=t;
function net(m){cn.forEach(c=>c.open&&c.send(m))}
function link(c){cn.push(c);c.on('data',m=>{if(host)cn.forEach(o=>o!==c&&o.open&&o.send(m));rx(m)});c.on('close',()=>{cn=cn.filter(o=>o!==c)})}
function rx(m){if(m.t=='start'){if(!run)begin(m.s);return}if(!run)return;
 if(m.t=='p'){let r=rem[m.i];if(!r){r=rem[m.i]={m:soldier(0x2a62d6),id:m.i,al:1,x:m.x,y:m.y,z:m.z};sc.add(r.m)}
  Object.assign(r,{tx:m.x,ty:m.y,tz:m.z,ry:m.r,s:m.s,mv:m.m,w:m.w});if(m.f>=0)snd(m.f,1-Math.hypot(m.x-P.x,m.z-P.z)/90)}
 else if(m.t=='h'){if(m.to==me)hurt(m.d,m.from)}
 else if(m.t=='d'){const r=rem[m.i];if(r){r.al=0;r.m.visible=false}if(m.by==me){P.k++;msg('ELIMINATED +1')}}
 else if(m.t=='pk')pickIt(m.i,1)}
$('host').onclick=()=>{if(!window.Peer)return lm('PeerJS failed to load');host=1;const code=1000+(R2()*9000|0);peer=new Peer('bi3d-'+code);
 peer.on('open',id=>{me=id;lm('ROOM CODE: '+code+' - waiting for your friend...')});peer.on('connection',c=>c.on('open',()=>{link(c);lm('Friend connected!');$('go').hidden=false}));peer.on('error',e=>lm('Network error: '+e.type))};
$('join').onclick=()=>{if(!window.Peer)return lm('PeerJS failed to load');const code=$('code').value.trim();peer=new Peer();
 peer.on('open',id=>{me=id;const c=peer.connect('bi3d-'+code,{reliable:true});c.on('open',()=>{link(c);lm('Joined! Waiting for the host to start...')})});peer.on('error',e=>lm('Network error: '+e.type))};
$('go').onclick=()=>{const s=1+(R2()*1e6|0);net({t:'start',s});begin(s)};
$('solo').onclick=()=>begin(1+(R2()*1e6|0));

const clk=new T.Clock();
function begin(s){seed=s;$('lobby').hidden=true;$('hud').hidden=false;ac().resume();build();run=1;
 try{document.documentElement.requestFullscreen();screen.orientation.lock('landscape').catch(()=>{})}catch(e){}clk.start();loop()}
function loop(){requestAnimationFrame(loop);const dt=Math.min(.05,clk.getDelta());if(!over)upd(dt);rd.render(sc,cam)}
