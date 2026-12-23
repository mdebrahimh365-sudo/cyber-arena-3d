const $=s=>document.querySelector(s),V=THREE.Vector3,R=(a,b)=>a+Math.random()*(b-a);
const renderer=new THREE.WebGLRenderer({canvas:$('#game'),antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio,1),2));
const scene=new THREE.Scene();scene.background=new THREE.Color(0x8fd3ff);scene.fog=new THREE.Fog(0x8fd3ff,90,240);
const cam=new THREE.PerspectiveCamera(65,1,.1,400);
function resize(){renderer.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}
addEventListener('resize',resize);resize();
scene.add(new THREE.HemisphereLight(0xffffff,0x557744,.9));
const sun=new THREE.DirectionalLight(0xfff2cc,.6);sun.position.set(40,80,20);scene.add(sun);

const mats={},mat=c=>mats[c]||(mats[c]=new THREE.MeshLambertMaterial({color:c}));
const cube=new THREE.BoxGeometry(1,1,1),solids=[];
function box(x,y,z,w,h,d,c,p=scene){const m=new THREE.Mesh(cube,mat(c));m.scale.set(w,h,d);m.position.set(x,y,z);p.add(m);return m}
// solid: y is its base
function block(x,z,w,d,h,c,y=0){const m=box(x,y+h/2,z,w,h,d,c);const s={x,z,w,d,y0:y,y1:y+h,m};solids.push(s);return s}
function cyl(x,y,z,r,h,c,p=scene,n=10){const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,n),mat(c));m.position.set(x,y,z);p.add(m);return m}

// ---------- map ----------
box(0,-.5,0,220,1,220,0x5fae45);
box(0,.02,0,220,.05,22,0x2f8fd0); // Padma river
block(0,0,14,30,1.2,0xbdbdbd);
for(const s of [-1,1]){
  [[16.2,.8],[17.6,.4]].forEach(([z,h])=>block(0,s*z,14,1.4,h,0xaaaaaa));
  for(let z=-14;z<=14;z+=4){box(s*6.8,2,z,.2,1.6,.2,0xdddddd);box(s*6.8,2.8,z,.3,.3,.3,0xffee55).material=new THREE.MeshBasicMaterial({color:0xffee55})}
  box(s*6.8,2.6,0,.12,.12,30,0xffee55);
  for(const z of [-9,9]){block(s*7.8,z,1.4,1.4,11,0xd8d8d8);const c=box(s*7.8,8,z/2,.12,.12,11.5,0xf42a41);c.rotation.x=z>0?.55:-.55}
}
// enterable tin house with rooftop stairs
function house(x,z,wall,roof){
  const W=9,D=8,H=3.2;
  block(x,z-D/2,W,.4,H,wall);block(x-W/2,z,.4,D,H,wall);block(x+W/2,z,.4,D,H,wall);
  block(x-3,z+D/2,3,.4,H,wall);block(x+3,z+D/2,3,.4,H,wall);
  block(x,z,W+.6,D+.6,.3,roof,H);
  for(let i=0;i<7;i++)block(x+W/2+1.2,z+4-i*1.2,1.6,1.2,(i+1)*.5,0x999999);
}
house(-55,-55,0xb5533c,0x9c3d2e);house(-38,-60,0xe0c9a0,0x2b62b5); // brick kiln
block(-64,-40,4,4,14,0xa0452f);block(-46,-45,.6,12,2.6,0xb5533c);block(-42,-45,.6,12,2.6,0xb5533c); // chimney + goli
house(50,-50,0xf0d9a8,0xc0392b);house(62,-36,0xd8e8f0,0x2b62b5); // bazar
house(50,55,0xcfe3b0,0x2b62b5);house(-50,50,0xf3b6a0,0xc0392b); // rickshaw stand, village
const teas=[];
function stall(x,z,roof){
  for(const a of [-2,2])for(const b of [-1.5,1.5])cyl(x+a,1.2,z+b,.1,2.4,0x7a5230);
  box(x,2.5,z,5,.2,4,roof);block(x,z-1,3,.8,1,0x8b5a2b);block(x,z+2.6,3,.5,.5,0x6b4423);
  box(x+1.5,2.1,z+1,.25,.25,.25,0).material=new THREE.MeshBasicMaterial({color:0xfff3a0});
  const cup=new THREE.Group();cyl(0,0,0,.22,.35,0xffffff,cup);cyl(0,.19,0,.2,.04,0x9b5a1a,cup);
  cup.position.set(x,1.3,z-1);cup.scale.setScalar(1.4);scene.add(cup);teas.push({m:cup,t:0});
}
stall(36,-38,0xc0392b);stall(44,-30,0x2b62b5);stall(-36,42,0xc0392b);stall(38,44,0x2b62b5);stall(-12,-32,0xc0392b);
for(const [x,z] of [[-20,30],[24,-60],[-70,5],[68,22]]){cyl(x,2,z,.12,4,0x777777);box(x+1,3.6,z,2,1.2,.08,0x006a4e);box(x+1,3.6,z+.06,.6,.6,.05,0xf42a41)}
function scatter(geo,color,n,fn){const m=new THREE.InstancedMesh(geo,mat(color),n),o=new THREE.Object3D();for(let i=0;i<n;i++){fn(o,i);o.updateMatrix();m.setMatrixAt(i,o.matrix)}scene.add(m)}
scatter(new THREE.ConeGeometry(.25,.8,4),0xa8d93a,900,o=>o.position.set(R(12,45),.4,R(16,32))); // paddy
const palms=Array.from({length:60},()=>{let x,z;do{x=R(-90,90);z=R(-90,90)}while(Math.abs(z)<20||Math.abs(x)>25);return[x,z]});
scatter(new THREE.CylinderGeometry(.2,.35,6,6),0x8a6a45,60,(o,i)=>o.position.set(palms[i][0],3,palms[i][1]));
const leaf=new THREE.ConeGeometry(.6,3.4,4);leaf.translate(0,1.7,0);
scatter(leaf,0x1f8a3b,360,(o,i)=>{const p=palms[i/6|0];o.position.set(p[0],6,p[1]);o.rotation.set(0,i%6*1.05,1.35,'YXZ')});
scatter(leaf,0x6cc24a,100,(o,i)=>{const g=i/5|0;o.position.set(-80+g%10*4,.3,g<10?68:76);o.rotation.set(0,i%5*1.26,.6,'YXZ')}); // banana

// ---------- actors ----------
function person(shirt){
  const g=new THREE.Group();
  box(0,1.15,0,.8,.9,.45,shirt,g);box(0,1.85,0,.45,.45,.45,0xc68642,g);
  for(const s of [-.22,.22])box(s,.35,0,.3,.7,.3,0x223344,g);
  box(.5,1.25,.35,.15,.18,1,0x222222,g);scene.add(g);return g;
}
function vehicle(x,z,cng){
  const g=new THREE.Group(),green=0x0a8f3c;
  if(cng){
    box(0,.9,-.2,1.7,.8,2.2,green,g);box(0,1.05,-.2,1.74,.14,2.24,0x111111,g);box(0,.85,1.25,1,.7,.8,green,g);
    const top=cyl(0,1.95,-.3,.85,2.1,green,g,14);top.rotation.x=Math.PI/2;top.scale.z=.6;
    for(const s of [-.75,.75])for(const b of [-1.2,.6])box(s,1.6,b,.1,.8,.1,0x111111,g);
  }else{box(0,.9,0,2,.7,3.6,0x7a6a3a,g);box(0,1.6,-.2,1.9,.8,1.6,0x5c5030,g)}
  box(0,1,cng?1.68:1.83,.35,.25,.1,0xffffcc,g);
  for(const [a,b] of cng?[[0,1.3],[-.85,-.9],[.85,-.9]]:[[-1,1.2],[1,1.2],[-1,-1.2],[1,-1.2]]){const w=cyl(a,.4,b,.4,.25,0x111111,g);w.rotation.z=Math.PI/2}
  g.position.set(x,0,z);scene.add(g);return{g,cng,h:0,v:0,vy:0};
}
const cars=[vehicle(6,40,true),vehicle(-30,-40,true),vehicle(42,-42,true),vehicle(30,50,false),vehicle(-45,30,false)];

let skin=0x006a4e,mode,me,bots=[],yaw=0,pitch=-.1,car=null,over=false,zone=130,kills=0,streak=0,lastKill=0,cool=0,time=0;
const keys={},stick={x:0,y:0},cd={hook:0,gloo:0};
let jetting=false,firing=false,hookTo=null;

// ---------- sound ----------
let ac,hum,humGain;
function beep(f,d=.1,type='square',vol=.08,when=0){if(!ac)return;const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+when;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d)}
function banner(t){$('#banner').textContent=t;clearTimeout(banner.id);banner.id=setTimeout(()=>$('#banner').textContent='',2000)}

// ---------- physics ----------
const hits=(s,x,z,r)=>Math.abs(x-s.x)<s.w/2+r&&Math.abs(z-s.z)<s.d/2+r;
const blocked=(x,z,y,r)=>Math.abs(x)>100||Math.abs(z)>100||solids.some(s=>hits(s,x,z,r)&&s.y1>y+.6&&s.y0<y+1.9);
function move(a,dx,dz,r=.4){const p=a.g.position;if(!blocked(p.x+dx,p.z,p.y,r))p.x+=dx;if(!blocked(p.x,p.z+dz,p.y,r))p.z+=dz}
function gravity(a,dt){const p=a.g.position;let floor=0;for(const s of solids)if(hits(s,p.x,p.z,.3)&&s.y1<=p.y+.6)floor=Math.max(floor,s.y1);a.vy-=22*dt;p.y+=a.vy*dt;if(p.y<=floor){p.y=floor;a.vy=0}}
// distance along ray to first wall
function wall(o,d){let best=200;for(const s of solids){let a=0,b=best;for(const [p,v,lo,hi] of [[o.x,d.x,s.x-s.w/2,s.x+s.w/2],[o.y,d.y,s.y0,s.y1],[o.z,d.z,s.z-s.d/2,s.z+s.d/2]]){let t=(lo-p)/(v||1e-6),u=(hi-p)/(v||1e-6);a=Math.max(a,Math.min(t,u));b=Math.min(b,Math.max(t,u))}if(a<=b)best=a}return best}

// ---------- combat ----------
function popup(pos,text){const p=pos.clone().project(cam);if(p.z>1)return;const e=document.createElement('div');e.className='dmg';e.textContent=text;e.style.left=(p.x+1)*innerWidth/2+'px';e.style.top=(1-p.y)*innerHeight/2+'px';document.body.append(e);setTimeout(()=>e.remove(),800)}
function hurtBot(b,dmg){
  if(b.hp<=0)return;b.hp-=dmg;popup(b.g.position.clone().add(new V(0,2.2,0)),dmg);
  if(b.hp>0)return;
  scene.remove(b.g);kills++;streak=time-lastKill<10?streak+1:1;lastKill=time;
  banner(kills===1?'ফার্স্ট ব্লাড!':['এনিমি খতম!','ডাবল কিল! মামা সেরা!','হ্যাটট্রিক! থামবি নাকি?','পুরাই আগুন! (ACE)'][Math.min(streak,4)-1]);
  beep(500+streak*150,.3,'triangle',.15);
  if(mode==='train')setTimeout(()=>spawnBot(b.g.position.x,b.g.position.z),2000);
  else if(bots.every(x=>x.hp<=0))finish(true);
}
function damage(n){me.hp-=n;$('#hurt').style.opacity=1;setTimeout(()=>$('#hurt').style.opacity=0,150);if(me.hp<=0)finish(false)}
function shoot(){
  if(cool>0||car)return;cool=.16;beep(140,.07,'sawtooth');
  const o=cam.position,d=cam.getWorldDirection(new V()),ray=new THREE.Ray(o,d);
  let best=wall(o,d),target,head;
  for(const b of bots){if(b.hp<=0)continue;for(const [y,r,h] of [[1.85,.38,true],[1.1,.55,false]]){const c=b.g.position.clone();c.y+=y;const t=c.clone().sub(o).dot(d);if(t>0&&t<best&&ray.distanceSqToPoint(c)<r*r){best=t;target=b;head=h}}}
  if(target)hurtBot(target,head?90:24);
}
function spawnBot(x,z){const g=person(mode==='train'?0x888888:0x8e1b2f);g.position.set(x,0,z);bots.push({g,hp:100,vy:0,dir:R(0,6.3),next:R(1,2)})}
function finish(win){
  if(over)return;over=true;firing=false;if(humGain)humGain.gain.value=0;
  const rp=(win?50:5)+kills*5,gold=(win?500:50)+kills*40;let total=gold;
  try{total+=+localStorage.getItem('dcGold')||0;localStorage.setItem('dcGold',total)}catch(e){}
  $('#end').hidden=false;$('#endTitle').textContent=win?'বিজয়!':'আউট হয়ে গেলা মামা!';
  $('#endText').textContent=(win?'BOOYAH MAMA! ':'')+`কিল ${kills} | +${rp} RP | +${gold} গোল্ড (মোট ${total})`;
  if(!win)return;
  [523,659,784,1047].forEach((f,i)=>beep(f,.3,'triangle',.15,i*.15));
  const c=$('#fx'),x=c.getContext('2d');c.width=innerWidth;c.height=innerHeight;
  const bits=[];let n=0;
  (function party(){
    if(n++%35===0){const px=R(0,c.width),py=R(30,c.height/2),h=R(0,360);for(let i=0;i<40;i++){const a=i/40*6.28,s=R(1,4);bits.push({x:px,y:py,vx:Math.cos(a)*s,vy:Math.sin(a)*s,h,l:80})}}
    bits.push({x:R(0,c.width),y:-5,vx:R(-1,1),vy:2,h:R(0,360),l:200});
    x.clearRect(0,0,c.width,c.height);
    for(let i=bits.length-1;i>=0;i--){const b=bits[i];b.x+=b.vx;b.y+=b.vy;b.vy+=.03;x.fillStyle=`hsl(${b.h},100%,60%)`;x.fillRect(b.x,b.y,5,5);if(--b.l<0)bits.splice(i,1)}
    requestAnimationFrame(party);
  })();
}

// ---------- input ----------
const touches={};
function down(e){
  const el=e.currentTarget;el.setPointerCapture(e.pointerId);
  touches[e.pointerId]={el,x:e.clientX,y:e.clientY};
  if(el.id==='fire')firing=true;if(el.id==='stick')drag(e);
}
function drag(e){
  const t=touches[e.pointerId];if(!t)return;
  if(t.el.id==='stick'){const r=t.el.getBoundingClientRect();let x=(e.clientX-r.left-60)/50,y=(e.clientY-r.top-60)/50;const l=Math.max(1,Math.hypot(x,y));stick.x=x/l;stick.y=y/l}
  else{yaw-=(e.clientX-t.x)*.005;pitch=Math.max(-1,Math.min(.8,pitch-(e.clientY-t.y)*.004));t.x=e.clientX;t.y=e.clientY}
  if(t.el.id==='stick')t.el.firstElementChild.style.transform=`translate(${stick.x*35}px,${stick.y*35}px)`;
}
function up(e){const t=touches[e.pointerId];if(!t)return;delete touches[e.pointerId];if(t.el.id==='fire')firing=false;if(t.el.id==='jet')jetting=false;if(t.el.id==='stick'){stick.x=stick.y=0;t.el.firstElementChild.style.transform=''}}
for(const id of ['#game','#stick','#fire','#jet']){const el=$(id);el.addEventListener('pointerdown',down);el.addEventListener('pointermove',drag);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up)}
$('#jet').addEventListener('pointerdown',()=>jetting=true);
const tap=(id,f)=>$(id).addEventListener('pointerdown',f);
const jump=()=>{if(!car&&me.vy===0)me.vy=8};
function drive(){
  if(car){const p=car.g.position,side=[2,-2].find(s=>!blocked(p.x+s,p.z,p.y,.4));me.g.position.set(p.x+(side||0),p.y,p.z);me.g.visible=true;car.v=0;car=null}
  else{car=cars.find(c=>c.g.position.distanceTo(me.g.position)<4)||null;if(car){me.g.visible=false;yaw=car.h+Math.PI}}
}
function horn(){beep(880,.12);beep(880,.18,'square',.08,.18);banner('পিপ পিপ!')}
function gloo(){if(car||time<cd.gloo)return;cd.gloo=time+6;const x=-Math.sin(yaw),z=-Math.cos(yaw),p=me.g.position,flat=Math.abs(z)>Math.abs(x);const s=block(p.x+x*2,p.z+z*2,flat?3.4:.6,flat?.6:3.4,2.2,0x9fe8ff,p.y);setTimeout(()=>{scene.remove(s.m);solids.splice(solids.indexOf(s),1)},12000)}
function hook(){if(car||time<cd.hook)return;const o=cam.position,d=cam.getWorldDirection(new V()),t=wall(o,d);if(t>45)return banner('হুক লাগানোর কিছু নাই!');cd.hook=time+5;hookTo=o.clone().addScaledVector(d,t);hookTo.y+=1}
tap('#jump',jump);tap('#drive',drive);tap('#horn',horn);tap('#gloo',gloo);tap('#hook',hook);
document.querySelectorAll('#radio button').forEach(b=>b.addEventListener('pointerdown',()=>{banner(b.textContent);beep(700,.08,'sine')}));
addEventListener('keydown',e=>{keys[e.code]=true;if(!me)return;({Space:jump,KeyE:drive,KeyH:horn,KeyG:gloo,KeyQ:hook})[e.code]?.()});
addEventListener('keyup',e=>keys[e.code]=false);

// ---------- loop ----------
function update(dt){
  time+=dt;cool-=dt;
  const p=me.g.position,kx=(keys.KeyD?1:0)-(keys.KeyA?1:0),ky=(keys.KeyS?1:0)-(keys.KeyW?1:0),jx=stick.x+kx,jy=stick.y+ky;
  if(car){
    car.v+=(-jy*22-car.v)*dt*1.5;car.h-=jx*dt*2*Math.max(-1,Math.min(1,car.v/6));
    const before=car.g.position.clone();move(car,Math.sin(car.h)*car.v*dt,Math.cos(car.h)*car.v*dt,1.3);
    if(before.distanceTo(car.g.position)<Math.abs(car.v*dt)*.5)car.v*=.5;
    car.g.rotation.y=car.h;gravity(car,dt);p.copy(car.g.position);
    if(Math.abs(car.v)>6)bots.forEach(b=>{if(b.hp>0&&b.g.position.distanceTo(p)<2)hurtBot(b,100)});
    let turn=car.h+Math.PI-yaw;turn=Math.atan2(Math.sin(turn),Math.cos(turn));if(Math.abs(car.v)>2)yaw+=turn*dt*2;
  }else{
    const s=Math.sin(yaw),c=Math.cos(yaw),speed=9*dt;
    move(me,(s*jy+c*jx)*speed,(c*jy-s*jx)*speed);
    if(jetting&&me.fuel>0){me.fuel-=dt*35;me.vy=Math.min(me.vy+50*dt,7)}else me.fuel=Math.min(100,me.fuel+dt*8);
    if(hookTo){const d=hookTo.clone().sub(p);if(d.length()<1.5){hookTo=null;me.vy=4}else{d.normalize().multiplyScalar(30*dt);p.add(d);me.vy=0;if(time>cd.hook-3.5)hookTo=null}}else gravity(me,dt);
    me.g.rotation.y=yaw+Math.PI;
  }
  if(firing||keys.KeyF)shoot();
  teas.forEach(t=>{t.m.rotation.y+=dt*2;t.m.visible=time>t.t;if(t.m.visible&&Math.hypot(p.x-t.m.position.x,p.z-t.m.position.z)<2.2){t.t=time+25;me.hp=Math.min(100,me.hp+25);me.ep=Math.min(100,me.ep+40);banner('+ চা-সিঙ্গারা পাওয়ার!');beep(990,.2,'sine',.12)}});
  if(me.ep>0&&me.hp<100){me.ep-=dt*3;me.hp=Math.min(100,me.hp+dt*2)}
  if(mode==='br'){zone=Math.max(20,140-time*.5);ring.scale.set(zone,1,zone);if(Math.hypot(p.x,p.z)>zone){me.hp-=dt*4;if(me.hp<=0)finish(false)}}
  for(const b of bots){
    if(b.hp<=0||mode==='train')continue;
    const q=b.g.position,to=p.clone().sub(q),dist=to.length();
    if(dist<45||Math.hypot(q.x,q.z)>zone-5)b.dir=Math.hypot(q.x,q.z)>zone-5?Math.atan2(-q.x,-q.z):Math.atan2(to.x,to.z);
    b.next-=dt;if(b.next<0&&dist>=45)b.dir=R(0,6.3);
    if(dist>10)move(b,Math.sin(b.dir)*3.5*dt,Math.cos(b.dir)*3.5*dt);
    gravity(b,dt);b.g.rotation.y=b.dir;
    if(b.next<0){b.next=R(.8,1.8);const eye=q.clone().add(new V(0,1.6,0)),aim=p.clone().add(new V(0,1.2,0)).sub(eye),len=aim.length();if(time>5&&len<30&&wall(eye,aim.normalize())>len){beep(110,.05,'sawtooth',.03);if(Math.random()<.45)damage(car?3:7)}}
  }
  const near=car||cars.find(c=>c.g.position.distanceTo(p)<4);
  $('#drive').hidden=!near;$('#horn').hidden=!car;
  if(near)$('#drive').textContent=car?'EXIT':near.cng?'DRIVE CNG':'DRIVE JEEP';
  if(humGain){humGain.gain.value=car?.04:0;if(car)hum.frequency.value=45+Math.abs(car.v)*6}
}
function camera(){
  const p=me.g.position,d=new V(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  const head=new V(p.x+Math.cos(yaw)*.8,p.y+2.4,p.z-Math.sin(yaw)*.8),back=d.clone().negate();
  const dist=Math.max(.5,Math.min(car?9:5.5,wall(head,back)-.3));
  cam.position.copy(head).addScaledVector(back,dist);cam.position.y=Math.max(.4,cam.position.y);
  cam.lookAt(cam.position.clone().add(d));cam.updateMatrixWorld();
}
const mc=$('#map').getContext('2d');
function minimap(){
  const m=v=>75+v*.72,dot=(x,z,c,r=3)=>{mc.fillStyle=c;mc.beginPath();mc.arc(m(x),m(z),r,0,7);mc.fill()};
  mc.fillStyle='#4f9a3a';mc.fillRect(0,0,150,150);mc.fillStyle='#2f8fd0';mc.fillRect(0,m(-11),150,16);
  mc.fillStyle='#ccc';mc.fillRect(m(-7),m(-15),10,22);
  mc.fillStyle='#fff';mc.font='10px sans-serif';mc.textAlign='center';
  [['পদ্মা সেতু',0,0],['ইটভাটা',-50,-62],['বাজার',52,-58],['রিকশা স্ট্যান্ড',45,70],['গ্রাম',-50,38]].forEach(([t,x,z])=>mc.fillText(t,m(x),m(z)));
  cars.forEach(c=>dot(c.g.position.x,c.g.position.z,'#0f6',2));
  bots.forEach(b=>{if(b.hp>0&&b.g.position.distanceTo(me.g.position)<35)dot(b.g.position.x,b.g.position.z,'#f22')});
  dot(me.g.position.x,me.g.position.z,'#ffd23f',4);
  if(mode==='br'){mc.strokeStyle='#fff';mc.beginPath();mc.arc(75,75,zone*.72,0,7);mc.stroke()}
}
const ring=new THREE.Mesh(new THREE.CylinderGeometry(1,1,20,64,1,true),new THREE.MeshBasicMaterial({color:0xf42a41,transparent:true,opacity:.2,side:THREE.DoubleSide}));
ring.position.y=10;ring.visible=false;scene.add(ring);

let last=0,hudT=0;
function frame(t){
  const dt=Math.min(.05,(t-last)/1000);last=t;
  if(me){
    if(!over)update(dt);camera();
    if((hudT+=dt)>.1){hudT=0;minimap();$('#stats').innerHTML=`❤️ ${Math.max(0,me.hp|0)} &nbsp;⚡ ${me.ep|0} &nbsp;JET ${me.fuel|0}<br>জীবিত ${bots.filter(b=>b.hp>0).length+1} &nbsp;কিল ${kills}`}
  }
  renderer.render(me?scene:lobbyFrame(t),cam);requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

try{$('#wallet').textContent='💰 গোল্ড: '+(localStorage.getItem('dcGold')||0)}catch(e){}
document.querySelectorAll('#skins button').forEach(b=>b.onclick=()=>{skin=+b.dataset.c;document.querySelectorAll('#skins button').forEach(x=>x.classList.toggle('on',x===b))});
document.querySelectorAll('.play').forEach(b=>b.onclick=()=>{
  mode=b.dataset.m;$('#lobby').hidden=true;time=0;
  ac=new(window.AudioContext||window.webkitAudioContext)();
  hum=ac.createOscillator();humGain=ac.createGain();hum.type='sawtooth';humGain.gain.value=0;hum.connect(humGain).connect(ac.destination);hum.start();
  const g=person(skin);g.position.set(0,0,62);me={g,hp:100,ep:0,vy:0,fuel:100};
  if(mode==='br'){ring.visible=true;const spots=[[-55,-30],[-30,-50],[-70,-65],[50,-32],[70,-55],[30,-60],[55,40],[30,65],[-50,32],[-70,55],[-20,-25],[25,-22]];spots.forEach(s=>spawnBot(...s))}
  else for(let i=-2;i<=2;i++)spawnBot(i*5,40);
  banner(mode==='br'?'নামো মামা, খেলা শুরু!':'প্র্যাকটিস করো মামা!');
});

// ================= LOBBY STAGE =================
const lob=new THREE.Scene();lob.background=new THREE.Color(0x0b1026);
lob.add(new THREE.HemisphereLight(0x9fbfff,0x201008,.6));
for(const [c,x,z,i] of [[0xffb347,-5,-2,1],[0x22e0ff,5,-2,1],[0xffffff,0,6,.45]]){const l=new THREE.DirectionalLight(c,i);l.position.set(x,4,z);lob.add(l)}
cyl(0,-.25,0,4.4,.5,0x172040,lob,48);
function torus(r,tube,color){const m=new THREE.Mesh(new THREE.TorusGeometry(r,tube,8,64),new THREE.MeshBasicMaterial({color}));m.rotation.x=Math.PI/2;return m}
for(const [r,c] of [[4.4,0x22e0ff],[3.2,0xffb347],[.9,0x22e0ff]]){const m=torus(r,.04,c);m.position.y=.02;lob.add(m)}
const dust=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(Array.from({length:750},(_,i)=>i%3===1?R(0,7):R(-8,8)),3)),new THREE.PointsMaterial({color:0xffd98a,size:.05}));
lob.add(dust);

// ================= PROFILE & FRIENDS =================
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const uid=String(load('dcUid',0)||Math.floor(R(1e7,1e8)));save('dcUid',uid);
let myName=load('dcName','Player'+uid.slice(4)),friends=load('dcFriends',{}),requests=load('dcReq',{}),host=null,tab=0;
const sent=new Set(load('dcSent',[])),online=new Set(),conns={},squad=new Map();
const persist=()=>{save('dcFriends',friends);save('dcReq',requests);save('dcSent',[...sent])};
const isUid=id=>/^\d{8}$/.test(id);
const clean=p=>({name:String(p?.name||'Player').slice(0,16),lv:Math.min(999,p?.lv|0||1),c:[0x006a4e,0x151515,0xd99a00].includes(p?.c)?p.c:0x006a4e});
const profile=()=>({name:myName,lv:1+(load('dcGold',0)/1000|0),c:skin});

// ================= NETWORK =================
const peer=window.Peer?new Peer('dclash-'+uid):null;
function link(id,msg){
  if(!isUid(id))return;
  if(!peer||peer.disconnected||peer.destroyed)return banner('সার্ভারে কানেক্ট নাই, রিলোড দাও');
  const c=conns[id]||wire(peer.connect('dclash-'+id,{reliable:true}));
  if(!msg)return;c.want=true;
  const send=()=>c.send({...msg,p:profile()});
  c.open?send():c.once('open',send);
}
function wire(c){
  const id=c.peer.slice(7);conns[id]=c;
  c.on('open',()=>c.send({t:'hello',p:profile()}));
  c.on('data',m=>receive(id,m));
  c.on('close',()=>{if(conns[id]===c)drop(id)});
  return c;
}
function receive(id,m){
  if(!m||!isUid(id))return;
  const p=clean(m.p);
  if(m.t==='hello'){online.add(id);if(friends[id])friends[id]=p;if(squad.has(id)){squad.set(id,p);stage()}}
  else if(m.t==='req'&&!friends[id]){requests[id]=p;banner(p.name+' ফ্রেন্ড রিকোয়েস্ট পাঠাইছে!');beep(880,.2,'sine')}
  else if(m.t==='ok'&&sent.has(id)){friends[id]=p;sent.delete(id);banner(p.name+' এখন তোমার বন্ধু!')}
  else if(m.t==='invite'&&friends[id]&&!me){
    $('#invite p').textContent=p.name+' তোমাকে লবিতে ডাকছে!';$('#invite').hidden=false;
    $('#yes').onclick=()=>{$('#invite').hidden=true;join(id)};
  }
  else if(m.t==='join'){
    if(me||host||(squad.size>=3&&!squad.has(id)))return link(id,{t:'bye'});
    squad.set(id,p);roster();
  }
  else if(m.t==='roster'&&id===host&&Array.isArray(m.list)){
    squad.clear();for(const [u,q] of m.list.slice(0,4))if(u!==uid&&isUid(u))squad.set(u,clean(q));sync();
  }
  else if(m.t==='bye')return drop(id);
  persist();draw();
}
function drop(id){
  delete conns[id];online.delete(id);
  if(id===host){host=null;squad.clear();sync()}else if(!host&&squad.delete(id))roster();
  draw();
}
function roster(){const list=[[uid,profile()],...squad];for(const id of squad.keys())link(id,{t:'roster',list});sync()}
function leave(){for(const id of host?[host]:squad.keys())link(id,{t:'bye'});host=null;squad.clear();sync();draw()}
function join(id){if(!isUid(id)||id===uid)return banner('৮ ডিজিটের কোড দাও');leave();host=id;link(id,{t:'join'})}
function invite(id){
  if(host)return banner('আগে squad ছাড়ো');
  if(id==='demo'){squad.set(id,clean({name:'রাকিব (ডেমো)',lv:7,c:0x151515}));roster();return draw()}
  link(id,{t:'invite'});banner('ইনভাইট পাঠানো হলো');
}
if(peer){
  peer.on('connection',wire);
  peer.on('open',()=>Object.keys(friends).forEach(id=>link(id)));
  peer.on('error',e=>{
    if(e.type!=='peer-unavailable')return banner('কানেকশন সমস্যা: '+e.type);
    const id=e.message.split('dclash-')[1];if(conns[id]?.want)banner('বন্ধু অফলাইন');
    if(id===host)host=null;delete conns[id];
  });
  peer.on('call',call=>{
    const id=call.peer.slice(7);if(!isUid(id))return;
    call.answer();
    call.on('stream',s=>{const a=ears[id]||(ears[id]=new Audio());a.muted=!spk||!squad.has(id);a.srcObject=s;a.play().catch(()=>{});meter(id,s)});
  });
}

// ================= VOICE =================
let mic=null,spk=true,actx;
const calls={},ears={},meters={},buf=new Uint8Array(256);
function meter(id,stream){actx=actx||new AudioContext();actx.resume();const a=actx.createAnalyser();a.fftSize=256;actx.createMediaStreamSource(stream).connect(a);meters[id]=a}
function talking(id){const a=meters[id];if(!a)return false;a.getByteTimeDomainData(buf);return buf.some(v=>Math.abs(v-128)>8)}
function sync(){
  for(const id in calls)if(!squad.has(id)){calls[id].close();delete calls[id]}
  if(mic&&peer)for(const id of squad.keys())if(isUid(id)&&!calls[id])calls[id]=peer.call('dclash-'+id,mic);
  stage();
}
$('#mic').onclick=async()=>{
  if(!mic){
    try{mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});meter(uid,mic)}
    catch(e){return banner('মাইক পাওয়া যায় নাই, শুধু শুনতে পারবে')}
  }else{const t=mic.getAudioTracks()[0];t.enabled=!t.enabled}
  $('#mic').classList.toggle('off',!mic.getAudioTracks()[0].enabled);sync();
};
$('#spk').onclick=()=>{spk=!spk;$('#spk').classList.toggle('off',!spk)};
addEventListener('pointerdown',()=>{actx?.resume();Object.values(ears).forEach(a=>a.play().catch(()=>{}))});

// ================= ACTORS =================
let actors=[];
function stage(){
  actors.forEach(a=>lob.remove(a.g));
  actors=[[uid,profile()],...squad].map(([id,p],i)=>{
    const g=person(p.c);lob.add(g);g.position.x=[0,-1.8,1.8,-3.4][i];
    const cv=document.createElement('canvas');cv.width=256;cv.height=96;
    const x=cv.getContext('2d');x.textAlign='center';x.font='bold 28px sans-serif';
    x.fillStyle='#fff';x.fillText(`${p.name} Lv.${p.lv}`,128,36);x.fillStyle='#4dff88';x.fillText('✔ READY',128,78);
    const tag=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv)}));tag.scale.set(1.7,.64,1);tag.position.y=2.75;g.add(tag);
    const halo=torus(.42,.05,0x4dff88);halo.position.y=2.28;halo.visible=false;g.add(halo);
    return{id,p,g,halo};
  });
}
function lobbyFrame(t){
  actors.forEach((a,i)=>{a.g.scale.y=1+Math.sin(t/600+i)*.012;a.halo.scale.setScalar(1+Math.sin(t/90)*.15)});
  dust.rotation.y=t/20000;
  cam.position.set(Math.sin(t/4000)*.35,2.5+Math.sin(t/2500)*.08,5.6);cam.lookAt(0,.7,0);
  return lob;
}
setInterval(()=>{
  for(const id in ears)ears[id].muted=!spk||!squad.has(id);
  const names=[];$('#mic').classList.toggle('talk',talking(uid));
  actors.forEach(a=>{a.halo.visible=talking(a.id);if(a.halo.visible)names.push(a.p.name)});
  $('#talk').textContent=names.length?'🎙 '+names.join(', '):'';
},150);

// ================= DRAWER =================
const el=(tag,text,fn,cls)=>{const e=document.createElement(tag);e.textContent=text;if(fn)e.onclick=fn;if(cls)e.className=cls;return e};
const row=(text,...buttons)=>{const d=el('div','',null,'row');d.append(el('span',text),...buttons);$('#list').append(d)};
function draw(){
  const f=Object.entries(friends),r=Object.entries(requests),on=id=>id==='demo'||online.has(id);
  $('#fbtn').textContent=`👥 ${f.filter(([id])=>on(id)).length}/${f.length}`+(r.length?` 🔴${r.length}`:'');
  document.querySelectorAll('#tabs button').forEach((b,i)=>b.classList.toggle('on',i===tab));
  const L=$('#list');if(tab===1&&L.contains(document.activeElement)&&document.activeElement.tagName==='INPUT')return;
  L.innerHTML='';
  if(tab===0){
    if(!f.length)L.append(el('p','এখনো কোনো বন্ধু নাই। Add Friend থেকে যোগ করো।'));
    for(const [id,p] of f)row(`${p.name} · Lv.${p.lv}\nUID ${id} · ${squad.has(id)?'In lobby':on(id)?'🟢 Online':'⚪ Offline'}`,el('button','+ INVITE',()=>invite(id),'glow'));
    if(squad.size)L.append(el('button','Squad ছাড়ো',leave));
  }else if(tab===1){
    row('তোমার UID / Lobby code: '+uid,el('button','Copy',()=>navigator.clipboard?.writeText(uid)));
    const name=el('input',''),code=el('input','');
    name.value=myName;name.maxLength=16;name.onchange=()=>{myName=name.value.trim()||myName;save('dcName',myName);roster()};
    code.placeholder='বন্ধুর ৮ ডিজিট UID';code.inputMode='numeric';code.maxLength=8;
    L.append(name,code,
      el('button','রিকোয়েস্ট পাঠাও',()=>{const id=code.value.trim();if(!isUid(id)||id===uid)return banner('সঠিক UID দাও');sent.add(id);persist();link(id,{t:'req'})}),
      el('button','এই কোডের লবিতে ঢোকো',()=>join(code.value.trim())),
      el('button','ডেমো বন্ধু যোগ করো',()=>{friends.demo=clean({name:'রাকিব (ডেমো)',lv:7,c:0x151515});persist();tab=0;draw()}));
  }else{
    if(!r.length)L.append(el('p','কোনো রিকোয়েস্ট নাই।'));
    for(const [id,p] of r)row(`${p.name} · Lv.${p.lv}\nUID ${id}`,
      el('button','Accept',()=>{friends[id]=p;delete requests[id];persist();link(id,{t:'ok'});draw()},'glow'),
      el('button','Decline',()=>{delete requests[id];persist();draw()}));
  }
}
document.querySelectorAll('#tabs button').forEach((b,i)=>b.onclick=()=>{if(i>2){$('#drawer').hidden=true;return}tab=i;document.activeElement?.blur();draw()});
$('#fbtn').onclick=()=>{$('#drawer').hidden=false;Object.keys(friends).forEach(id=>link(id));draw()};
$('#no').onclick=()=>$('#invite').hidden=true;
document.querySelectorAll('#skins button').forEach(b=>b.addEventListener('click',()=>host?(stage(),link(host,{t:'join'})):roster()));
document.querySelectorAll('.play').forEach(b=>b.addEventListener('click',()=>{document.body.classList.remove('lobby');$('#drawer').hidden=$('#invite').hidden=true}));
stage();draw();
