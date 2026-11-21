import Phaser from 'phaser';
export type GameCommand='READY'|'CORRECT'|'WRONG'|'ATTACK'|'CHEST'|'RESET';
export const GAME_COMMAND='monster-math:command';
export function dispatchGameCommand(command:GameCommand){window.dispatchEvent(new CustomEvent(GAME_COMMAND,{detail:command}))}
class MonsterScene extends Phaser.Scene{
 private hero!:Phaser.GameObjects.Container;
 private monster!:Phaser.GameObjects.Container;
 private chest!:Phaser.GameObjects.Container;
 private monsterLife!:Phaser.GameObjects.Rectangle;
 private effects!:Phaser.GameObjects.Container;
 private ambient:Phaser.GameObjects.GameObject[]=[];
 private stars:Phaser.GameObjects.Arc[]=[];
 private monsterHP=5;
 private bgStars:Phaser.GameObjects.Arc[]=[];
 private handler=(e:Event)=>this.command((e as CustomEvent<GameCommand>).detail);
 constructor(){super('MonsterScene')}
 create(){
   const w=1280,h=720;
   const sky=this.add.graphics();
   sky.fillGradientStyle(0x14245c,0x14245c,0x3e2b80,0x3e2b80,1);
   sky.fillRect(0,0,w,h);
   const moon=this.add.circle(1060,120,95,0xffd79b,.16);
   this.add.circle(1060,120,65,0xffdfaa,.16);
   this.tweens.add({targets:moon,alpha:.35,scale:1.2,duration:2600,yoyo:true,repeat:-1});
   for(let i=0;i<45;i++){
    const x=(i*171+62)%1280,y=(i*113+32)%440;
    const star=this.add.circle(x,y,i%4===0?3:1.5,0xcbd9ff,.5+(i%4)*.1);
    this.bgStars.push(star);this.tweens.add({targets:star,alpha:.12,duration:800+i*27,yoyo:true,repeat:-1});
   }
   for(let i=0;i<7;i++){
    const cx=i*230-30;
    this.add.ellipse(cx,660,460,250,0x392b7b,.9);
    this.add.ellipse(cx+90,720,440,200,0x202252,1);
   }
   const ground=this.add.rectangle(640,661,1280,118,0x20244e);
   this.add.rectangle(640,607,1280,7,0x49c9bd,.7);
   for(let i=0;i<13;i++){
     this.add.ellipse(i*113,663+(i%3)*12,120,16,0x434181,.5);
   }
   this.add.ellipse(328,593,190,35,0x000000,.35);
   this.add.ellipse(907,581,240,35,0x000000,.35);
   this.hero=this.makeHero(332,486);
   this.monster=this.makeMonster(904,451);
   this.chest=this.makeChest(1040,486);
   this.chest.setVisible(false);
   this.effects=this.add.container(0,0);
   this.monsterLife=this.add.rectangle(904,299,212,15,0xff757f).setOrigin(.5);
   this.add.rectangle(904,299,220,20,0xffffff,.14).setDepth(-1);
   this.add.text(904,268,'BOSS · BỌNG BÓNG TÍM',{fontFamily:'Arial,sans-serif',fontSize:'19px',color:'#e4e7ff',fontStyle:'bold'}).setOrigin(.5);
   this.tweens.add({targets:this.monster,y:'-=12',duration:1600,yoyo:true,repeat:-1,ease:'Sine.InOut'});
   this.tweens.add({targets:this.hero,y:'-=7',duration:1450,yoyo:true,repeat:-1,ease:'Sine.InOut'});
   window.addEventListener(GAME_COMMAND,this.handler);
   this.events.once('shutdown',()=>window.removeEventListener(GAME_COMMAND,this.handler));
 }
 private makeHero(x:number,y:number){
   const obj=this.add.container(x,y);
   const cape=this.add.ellipse(-24,25,90,164,0xff7367,.95).setAngle(-12);
   const body=this.add.ellipse(0,30,108,148,0x506cff);
   const belt=this.add.rectangle(0,90,91,17,0xffc86f);
   const face=this.add.circle(0,-91,70,0xffd8b4);
   const hair=this.add.ellipse(1,-142,108,52,0x262d62);
   const left=this.add.circle(-24,-98,6,0x262d62);
   const right=this.add.circle(24,-98,6,0x262d62);
   const smile=this.add.arc(0,-79,21,15,165,false,0x885e5e).setStrokeStyle(3,0x885e5e);
   const hand=this.add.circle(73,8,28,0xffd8b4);
   const boot1=this.add.ellipse(-35,125,44,28,0x1b235b),boot2=this.add.ellipse(36,125,44,28,0x1b235b);
   const badge=this.add.circle(0,35,25,0xffd96b);
   const shine=this.add.text(0,33,'★',{fontFamily:'Arial',fontSize:'31px',color:'#443474'}).setOrigin(.5);
   obj.add([cape,body,belt,boot1,boot2,face,hair,left,right,smile,hand,badge,shine]);
   return obj;
 }
 private makeMonster(x:number,y:number){
   const obj=this.add.container(x,y);
   const spikes=[-90,-45,0,45,90].map((a,i)=>this.add.triangle(a,5,-25,-55,25,-55,0,65,0xba7ffb));
   const body=this.add.ellipse(0,28,230,245,0x9a62f2);
   const belly=this.add.ellipse(0,80,150,115,0xbb95ff);
   const eye1=this.add.ellipse(-49,-20,56,70,0xffffff),eye2=this.add.ellipse(49,-20,56,70,0xffffff);
   const pupil1=this.add.circle(-37,-11,17,0x34204d),pupil2=this.add.circle(36,-11,17,0x34204d);
   const mouth=this.add.ellipse(0,51,70,40,0x4c2c75);
   const tooth=this.add.triangle(12,45,-12,-14,12,-14,0,13,0xffffff);
   const leg1=this.add.ellipse(-65,134,100,44,0x7b4aca),leg2=this.add.ellipse(65,134,100,44,0x7b4aca);
   obj.add([...spikes,leg1,leg2,body,belly,eye1,eye2,pupil1,pupil2,mouth,tooth]);
   return obj;
 }
 private makeChest(x:number,y:number){
   const obj=this.add.container(x,y);
   const aura=this.add.circle(0,0,130,0xffd067,.13);
   const base=this.add.rectangle(0,35,175,115,0x99632f).setStrokeStyle(8,0xeac078);
   const lid=this.add.rectangle(0,-35,185,75,0xc47d37).setStrokeStyle(8,0xffd584);
   const lock=this.add.circle(0,28,20,0xffdb6b);
   obj.add([aura,base,lid,lock]);return obj;
 }
 private burst(x:number,y:number,color:number,count=18){
   for(let i=0;i<count;i++){
     const a=(i/count)*Math.PI*2,r=70+(i%4)*28;
     const dot=this.add.circle(x,y,3+(i%3)*2,color,.9);
     this.tweens.add({targets:dot,x:x+Math.cos(a)*r,y:y+Math.sin(a)*r,alpha:0,scale:0,duration:550+(i%5)*90,ease:'Cubic.Out',onComplete:()=>dot.destroy()});
   }
 }
 private command(action:GameCommand){
   if(action==='READY'||action==='RESET'){
     this.monsterHP=5;this.monster.setVisible(true);this.chest.setVisible(false);this.monsterLife.setVisible(true).setScale(1);
     this.monster.setAlpha(1);this.hero.setX(332);return;
   }
   if(action==='WRONG'){this.cameras.main.shake(170,.003);this.burst(906,355,0xe98bb5,8);return;}
   if(action==='CORRECT'){this.burst(334,400,0x95fff3,16);return;}
   if(action==='ATTACK'){
     this.tweens.add({targets:this.hero,x:460,duration:130,yoyo:true,ease:'Quad.Out'});
     const orb=this.add.circle(448,437,32,0x7cece1,.85);
     this.tweens.add({targets:orb,x:872,y:420,scale:1.7,duration:310,ease:'Quad.In',onComplete:()=>{
       orb.destroy();this.cameras.main.shake(180,.004);this.burst(900,411,0xffd66d,28);this.monsterHP=Math.max(0,this.monsterHP-1);
       this.monsterLife.setScale(Math.max(.001,this.monsterHP/5),1);
       if(this.monsterHP===0){
         this.tweens.add({targets:this.monster,alpha:0,scale:.3,duration:490,onComplete:()=>{this.monster.setVisible(false);this.chest.setVisible(true);this.burst(1040,470,0xffd66d,18)}});
       } else {
         this.tweens.add({targets:this.monster,x:925,angle:8,duration:80,yoyo:true,repeat:2});
       }
     }});
   }
   if(action==='CHEST'){
     this.burst(1040,420,0xffefac,45);
     this.tweens.add({targets:this.chest,scale:1.2,y:'-=35',duration:260,yoyo:true});
     const text=this.add.text(1030,328,'+ ✨ KHO BÁU ✨',{fontFamily:'Arial',fontStyle:'bold',fontSize:'28px',color:'#ffe8a8'}).setOrigin(.5);
     this.tweens.add({targets:text,y:270,alpha:0,duration:1400,onComplete:()=>text.destroy()});
   }
 }
}
export function mountGame(parent:HTMLElement){
 const game=new Phaser.Game({type:Phaser.AUTO,parent,width:1280,height:720,backgroundColor:'#141735',scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH},scene:[MonsterScene],render:{antialias:true,roundPixels:false},audio:{disableWebAudio:false}});
 return ()=>game.destroy(true);
}
