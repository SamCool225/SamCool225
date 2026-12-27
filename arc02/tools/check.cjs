const assert=require('node:assert/strict'),fs=require('node:fs')
Object.assign(globalThis,{window:globalThis,innerWidth:412,innerHeight:875,addEventListener(){}})
const src=fs.readFileSync(process.argv[2],'utf8').split('<script>')[1].split('</script>')[0];new Function(src)
eval(src.split('// ---- input.js')[0]);eval(src.split('// ---- input.js ----')[1].split('  DR.Input = Input;')[0]+'  DR.Input = Input;})(globalThis)')
const el={events:{},addEventListener(t,f){this.events[t]=f},setPointerCapture(){},releasePointerCapture(){}}
const ev=(type,id,x=35,y=270)=>el.events[type]({clientX:x,clientY:y,pointerId:id,preventDefault(){}})
const c=DR.loadSettings();DR.chooseEngine(c,'camaro');DR.setGears(c,10);c.controls='zones'
const input=new DR.Input(el,c)
function state(g,t){let a=input.sample();assert.equal(a.throttle,g);assert.equal(a.turn,t);assert(!a.neutral);}
state(0,0)
ev('pointerdown',22);state(1,-1);ev('pointerdown',8,370);state(1,0)
ev('pointerup',22);state(1,1);ev('pointerdown',17,321);state(1,1);ev('pointermove',17,51);state(1,0)
ev('pointercancel',8);state(1,-1);ev('lostpointercapture',17);state(0,0)
ev('pointerdown',3,125);ev('pointerdown',5,347);state(1,0);input.reset();state(0,0)
for(const engine of ['v8','v12','race13','camaro','skyline','hellcat']){
 DR.chooseEngine(c,engine)
 for(const mode of ['arcade','classic'])for(const side of [-1,1]){
  c.handling=mode; input.reset();const world=new DR.World(c),car=world.car
  const run=(count,turn)=>{for(let i=0;i<count;i++){
   state(1,turn);world.step(1/120,input.sample());world.events.length=0
  }}
  ev('pointerdown',1,side===-1?30:375);run(96,side)
  assert(car.speed>0.5);assert(car.r*side>0)
  ev('pointerdown',2,side===-1?375:30);run(60,0)
  ev('pointerup',1);run(35,-side)
  ev('pointerup',2);state(0,0)
 }
}
console.log('24 standing starts left/right + transitions passed')
DR.chooseEngine(c,'camaro');DR.setGears(c,10)
for(let h of ['arcade','classic'])for(let side of [-1,1]){
 input.reset();c.handling=h;const w=new DR.World(c),car=w.car
 const go=n=>{for(let j=0;j<n;j++){w.step(1/120,input.sample());w.events.length=0;assert(Number.isFinite(car.h))}}
 ev('pointerdown',1);ev('pointerdown',2,377);go(236)
 const prev=car.speed,angle=car.h
 ev('pointerup',side===-1?2:1);go(62);assert(DR.util.wrap(car.h-angle)*side>0)
 console.log(h,side,'initial',prev.toFixed(1),'speed',car.speed.toFixed(1),'turn',Math.round(DR.util.wrap(car.h-angle)*180/Math.PI),'beta',Math.round(car.beta*180/Math.PI))
 ev('pointerdown',side===-1?2:1,side===-1?387:60);go(100)
 console.log('2 fingers',car.speed.toFixed(1),'h',Math.round(car.h*180/Math.PI),'beta',Math.round(car.beta*180/Math.PI))
}
c.handling='arcade';input.reset();c.controls='joy'
ev('pointerdown',7);ev('pointermove',7,35,138);assert.equal(input.sample().throttle,1);assert(input.joyActive)
ev('pointerdown',22,371);ev('pointerup',22);assert.equal(input.sample().throttle,1);ev('pointerup',7);assert.equal(input.sample().throttle,0)
console.log('multi touch and joystick passed')
const pre=src.split('function start() {').pop().split('    const canvas = document.getElementById')[0]
const boot=new Function('G','DR',pre+';return cfg')
let cfg=boot({location:new URL('https://localhost/?motor=camaro&gears=10&controls=zones'),history:{replaceState(){}}},DR)
assert.equal(cfg.gears.length,10);assert.equal(cfg.controls,'zones');assert.equal(cfg.engine,'camaro')
const w=new DR.World(cfg)
const app={world:w,audio:{ready:false,applyVolumes(){}},stats:{}}
const body=src.split('app.settingsChanged = (key) => {')[1].split('app.resetCar = ')[0]
const change=new Function('app','cfg','DR','let saveTimer; app.settingsChanged = (key) => {'+body+';app.settingsChanged("gearCount");clearTimeout(saveTimer)')
let saved;DR.store.save=(k,v)=>saved=v;DR.store.load=()=>saved
let tests=0
for(let key of ['v8','v12','race13','camaro','skyline','hellcat']){
 DR.chooseEngine(cfg,key)
 for(let n=4;n<=10;n++){
  cfg.gearCount=n;change(app,cfg,DR)
  assert.equal(cfg.gears.length,n);assert(cfg.gears.every((r,i)=>r>0 && (!i||r<cfg.gears[i-1])))
  DR.saveSettings(cfg);assert.deepEqual(DR.loadSettings(),cfg)
  w.resetCar()
  let max=0
  for(let i=0;i<1530;i++){
   const throttle=+(i<1320)
   w.step(1/120,{hasDir:!!throttle,turn:0,throttle,neutral:false});w.events.length=0
   const pt=w.car.pt
   assert(Number.isFinite(pt.rpm)&&Number.isFinite(w.car.speed)&&pt.gear>=1&&pt.gear<=n)
   max=Math.max(max,pt.gear)
  }
  if(n!==6)assert.equal(max,n)
  if(n===10){w.car.pt.gear=10;w.car.pt.mode='shift';const v=w.car.speed;cfg.gearCount=4;change(app,cfg,DR);assert(w.car.pt.gear<=4);assert.equal(w.car.speed,v);assert.equal(w.car.pt.mode,'engaged')}
  tests++
 }
}
console.log(tests,'engine/gearbox runs passed')
